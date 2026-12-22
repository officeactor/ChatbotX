// Only this subpath, like upstream's auth code: the whole business package
// would break upstream's auth tests (packages/business/src/officeactor/login-checks.ts).
import { officeActorLoginChecks } from "@chatbotx.io/business/user"
import type { BetterAuthPlugin } from "better-auth"
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  isAPIError,
  originCheck,
} from "better-auth/api"
import {
  generateIdTokenNonce,
  generateState,
  getOAuthCallbackPath,
} from "better-auth/oauth2"
import { z } from "zod"
import { logger } from "../logger"
import {
  buildOfficeActorProvider,
  OFFICEACTOR_LOGIN_PROVIDER_ID,
  officeActorFailurePage,
  officeActorLogoutPage,
  readOfficeActorLoginConfig,
} from "./login"

// While OfficeActor's login is on, these ways into an account do not exist:
// OfficeActor decides who may use ChatbotX. Anonymous sign-in stays, the
// webchat gives its visitors anonymous users.
const PATHS_WITHOUT_OFFICEACTOR = new Set([
  "/sign-in/email",
  "/sign-up/email",
  "/sign-in/magic-link",
  "/magic-link/verify",
  "/request-password-reset",
  "/reset-password",
  "/reset-password/:token",
  "/verify-email",
  "/send-verification-email",
  "/change-email",
  "/sign-in/social",
  "/link-social",
  "/mobile/token",
  "/mobile/callback",
  "/account/handoff",
])

// A sign-in OfficeActor or ChatbotX refuses would otherwise start again at
// once; like the Postiz fork, the fourth attempt within a minute stops.
const ATTEMPTS_COOKIE = "officeactor_sign_in"
const MAX_ATTEMPTS = 3
const ATTEMPT_WINDOW_SECONDS = 60

const readAttempts = (value: string | null, now: number) => {
  const [count, since] = (value ?? "").split(".").map(Number)
  return count && since && now - since < ATTEMPT_WINDOW_SECONDS * 1000
    ? { count, since }
    : { count: 0, since: now }
}

const hasErrorParameter = (url: string, base: string) => {
  try {
    return new URL(url, base).searchParams.has("error")
  } catch {
    return true
  }
}

const isOfficeActorCallback = (params: unknown) =>
  (params as { id?: unknown } | undefined)?.id === OFFICEACTOR_LOGIN_PROVIDER_ID

/**
 * OfficeActor (officeactor.de) owns the accounts of its users in ChatbotX
 * (OFFICEACTOR-CHANGES.md), on every instance `createAuth` builds:
 *
 * - Ends the sessions of users that OfficeActor deactivates through its bridge
 *   (`officeActorBridgeService.deactivateUser`): the session cached in a cookie
 *   for five minutes only counts while its `session.cookieCache.version` matches
 *   the user's current one, which deactivating renews; better-auth then asks the
 *   database, which no longer has the session. Upstream's `cookieCache` settings
 *   stay as they are; the plugin only adds the missing `version` key. No new
 *   session for a deactivated user, whichever way it signs in.
 * - Login via OfficeActor, when its four OFFICEACTOR_* variables are set
 *   (./login.ts): GET /officeactor/sign-in starts it, every other sign-in is
 *   refused, and signing out continues to OfficeActor's logout.
 */
export const officeActorPlugin = () => {
  const config = readOfficeActorLoginConfig()

  return {
    id: "officeactor",
    init: async (ctx) => {
      const options = {
        session: {
          cookieCache: {
            version: async (_session: unknown, user: { id: string }) =>
              await officeActorLoginChecks.readSessionVersion(user.id),
          },
        },
        databaseHooks: {
          session: {
            create: {
              before: async (session: { userId: string }) => {
                if (
                  await officeActorLoginChecks.isDeactivatedUser(session.userId)
                ) {
                  throw new APIError("FORBIDDEN", {
                    code: "OFFICEACTOR_ACCOUNT_DEACTIVATED",
                    message: "This account was deactivated by OfficeActor",
                  })
                }
              },
            },
          },
          account: {
            create: {
              // Only the bridge links accounts to OfficeActor.
              before: async (account: { providerId: string }) =>
                account.providerId === OFFICEACTOR_LOGIN_PROVIDER_ID
                  ? false
                  : undefined,
            },
          },
        },
      }
      if (!config) {
        return { options }
      }
      // The provider of better-auth's generic OAuth; its discovery state is
      // left out, so ChatbotX's own OIDC sign-in keeps its own.
      const provider = await buildOfficeActorProvider(config).init?.(ctx)
      return {
        options,
        context: { socialProviders: provider?.context?.socialProviders },
      }
    },
    endpoints: {
      officeActorSignIn: createAuthEndpoint(
        "/officeactor/sign-in",
        {
          method: "GET",
          query: z.object({
            callbackURL: z.string().optional(),
            error: z.string().optional(),
          }),
          use: [originCheck((ctx) => ctx.query.callbackURL || "/")],
        },
        async (ctx) => {
          const provider = ctx.context.socialProviders.find(
            (candidate) => candidate.id === OFFICEACTOR_LOGIN_PROVIDER_ID,
          )
          if (!(config && provider)) {
            throw new APIError("NOT_FOUND")
          }
          const target = new URL(
            ctx.query.callbackURL || "/",
            ctx.context.baseURL,
          )
          if (
            ctx.query.error ||
            hasErrorParameter(target.toString(), ctx.context.baseURL)
          ) {
            throw ctx.redirect(officeActorFailurePage(config, "anmeldung"))
          }
          // A page on ChatbotX's own origin travels as a path, as with
          // ChatbotX's own sign-in: an absolute URL whose host differs from
          // the request's (localhost and 127.0.0.1, a proxy) would make the
          // auth route relay the callback to that host again and again.
          const callbackURL =
            target.origin === new URL(ctx.context.baseURL).origin
              ? `${target.pathname}${target.search}${target.hash}`
              : target.toString()
          if (await getSessionFromCtx(ctx).catch(() => null)) {
            throw ctx.redirect(callbackURL)
          }

          const now = Date.now()
          const attempts = readAttempts(ctx.getCookie(ATTEMPTS_COOKIE), now)
          const cookie = {
            path: "/",
            httpOnly: true,
            sameSite: "lax" as const,
            secure: ctx.context.baseURL.startsWith("https://"),
          }
          if (attempts.count >= MAX_ATTEMPTS) {
            ctx.setCookie(ATTEMPTS_COOKIE, "", { ...cookie, maxAge: 0 })
            throw ctx.redirect(officeActorFailurePage(config, "schleife"))
          }
          ctx.setCookie(
            ATTEMPTS_COOKIE,
            `${attempts.count + 1}.${attempts.since}`,
            { ...cookie, maxAge: ATTEMPT_WINDOW_SECONDS },
          )

          const idTokenNonce = generateIdTokenNonce(provider)
          const { state, codeVerifier } = await generateState(
            {
              ...ctx,
              body: {
                callbackURL,
                errorCallbackURL: `${ctx.context.baseURL}/officeactor/failed`,
              },
            },
            { idTokenNonce },
          )
          const url = await provider.createAuthorizationURL({
            state,
            codeVerifier,
            idTokenNonce,
            redirectURI: `${ctx.context.baseURL}${getOAuthCallbackPath(provider)}`,
          })
          throw ctx.redirect(url.toString())
        },
      ),
      // better-auth's callback sends refused sign-ins here: unknown or
      // deactivated users, used codes. OfficeActor explains it to the user.
      officeActorSignInFailed: createAuthEndpoint(
        "/officeactor/failed",
        { method: "GET", query: z.object({ error: z.string().optional() }) },
        (ctx) => {
          if (!config) {
            throw new APIError("NOT_FOUND")
          }
          logger.warn(
            { error: ctx.query.error },
            "Sign-in through OfficeActor refused",
          )
          throw ctx.redirect(officeActorFailurePage(config, "anmeldung"))
        },
      ),
    },
    hooks: {
      before: [
        {
          matcher: (context) =>
            Boolean(config) &&
            (PATHS_WITHOUT_OFFICEACTOR.has(context.path ?? "") ||
              (context.path === "/callback/:id" &&
                !isOfficeActorCallback(context.params))),
          handler: createAuthMiddleware(() => {
            throw new APIError("FORBIDDEN", {
              code: "OFFICEACTOR_LOGIN_ONLY",
              message: "Sign in through OfficeActor",
            })
          }),
        },
      ],
      after: [
        {
          // A completed sign-in ends the count of attempts.
          matcher: (context) =>
            Boolean(config) &&
            context.path === "/callback/:id" &&
            isOfficeActorCallback(context.params),
          handler: createAuthMiddleware((ctx) => {
            if (ctx.context.newSession) {
              ctx.setCookie(ATTEMPTS_COOKIE, "", { path: "/", maxAge: 0 })
            }
            return Promise.resolve()
          }),
        },
        {
          // ChatbotX's client follows `url` when `redirect` is true: signing
          // out continues to OfficeActor's logout, otherwise the next visit
          // would sign straight back in.
          matcher: (context) => Boolean(config) && context.path === "/sign-out",
          handler: createAuthMiddleware((ctx) =>
            Promise.resolve(
              !config || isAPIError(ctx.context.returned)
                ? undefined
                : ctx.json({
                    success: true,
                    url: officeActorLogoutPage(config),
                    redirect: true,
                  }),
            ),
          ),
        },
      ],
    },
  } satisfies BetterAuthPlugin
}
