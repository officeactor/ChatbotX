import { genericOAuth } from "better-auth/plugins"

// "Login via OfficeActor": OfficeActor (officeactor.de) is the only way into
// ChatbotX once these four variables are set. OfficeActor's OAuth provider is a
// plain authorization-code provider (no OIDC, no PKCE), the same one Postiz
// uses; its token and userinfo endpoints live on its API origin, the sign-in
// page on its web origin (the same origin in production).
const MIN_SECRET_LENGTH = 32
const USERINFO_TIMEOUT_MS = 5000

// The bridge stores every OfficeActor user as an Account with this providerId
// and OfficeActor's `sub` as accountId (packages/database/src/repositories/officeactor).
export const OFFICEACTOR_LOGIN_PROVIDER_ID = "officeactor"

export type OfficeActorLoginConfig = {
  webOrigin: string
  apiOrigin: string
  clientId: string
  clientSecret: string
}

const toOrigin = (value: string | undefined): string | null => {
  try {
    const url = new URL(value?.trim() ?? "")
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.origin
      : null
  } catch {
    return null
  }
}

export const readOfficeActorLoginConfig = (): OfficeActorLoginConfig | null => {
  const webOrigin = toOrigin(process.env.OFFICEACTOR_WEB_URL)
  const apiOrigin = toOrigin(process.env.OFFICEACTOR_API_URL)
  const clientId = process.env.OFFICEACTOR_OAUTH_CLIENT_ID?.trim()
  const clientSecret = process.env.OFFICEACTOR_OAUTH_CLIENT_SECRET?.trim()
  if (
    !(webOrigin && apiOrigin && clientId && clientSecret) ||
    clientSecret.length < MIN_SECRET_LENGTH
  ) {
    return null
  }
  return { webOrigin, apiOrigin, clientId, clientSecret }
}

// OfficeActor's pages for the Chatbot: the sign-in page, which also explains a
// refused sign-in (`fehler`), and the logout that ends OfficeActor's session.
export const officeActorSignInPage = (config: OfficeActorLoginConfig) =>
  `${config.webOrigin}/chatbot-anmelden`

export const officeActorFailurePage = (
  config: OfficeActorLoginConfig,
  reason: "anmeldung" | "schleife",
) => `${officeActorSignInPage(config)}?fehler=${reason}`

export const officeActorLogoutPage = (config: OfficeActorLoginConfig) =>
  `${config.webOrigin}/abmelden`

type OfficeActorProfile = { sub?: unknown; email?: unknown; name?: unknown }

// OfficeActor's userinfo: { sub, email, name }. The email never counts as
// verified here, so better-auth never links an account by email: a user is
// found only through the Account row the bridge created.
const readUserInfo = async (
  config: OfficeActorLoginConfig,
  accessToken: string | undefined,
) => {
  if (!accessToken) {
    return null
  }
  const response = await fetch(`${config.apiOrigin}/oauth/userinfo`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(USERINFO_TIMEOUT_MS),
  })
  if (!response.ok) {
    return null
  }
  const profile = (await response.json()) as OfficeActorProfile
  if (typeof profile.sub !== "string" || typeof profile.email !== "string") {
    return null
  }
  return {
    id: profile.sub,
    sub: profile.sub,
    email: profile.email,
    name: typeof profile.name === "string" ? profile.name : profile.email,
    emailVerified: false,
  }
}

// better-auth's generic OAuth registers the provider as a social provider:
// sign-in starts at the fork's GET /officeactor/sign-in, OfficeActor returns to
// /api/auth/callback/officeactor. It never creates a user (disableSignUp).
export const buildOfficeActorProvider = (config: OfficeActorLoginConfig) =>
  genericOAuth({
    config: [
      {
        providerId: OFFICEACTOR_LOGIN_PROVIDER_ID,
        name: "OfficeActor",
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        authorizationUrl: officeActorSignInPage(config),
        tokenUrl: `${config.apiOrigin}/oauth/token`,
        userInfoUrl: `${config.apiOrigin}/oauth/userinfo`,
        scopes: [],
        pkce: false,
        disableSignUp: true,
        accountSubject: ({ profile }) =>
          typeof profile.sub === "string" ? profile.sub : "",
        getUserInfo: async (tokens) =>
          await readUserInfo(config, tokens.accessToken),
      },
    ],
  })
