import { getPublicOriginFromRequest } from "@chatbotx.io/utils"
import { type NextRequest, NextResponse } from "next/server"
import { isOfficeActorBrandingEnabled, OFFICEACTOR_WEBSITE } from "./branding"

// The same four variables and checks as packages/auth/src/officeactor/login.ts,
// which turn on the login via OfficeActor (OFFICEACTOR-CHANGES.md).
const MIN_SECRET_LENGTH = 32

const isHttpUrl = (value: string | undefined) => {
  try {
    const { protocol } = new URL(value?.trim() ?? "")
    return protocol === "http:" || protocol === "https:"
  } catch {
    return false
  }
}

export const isOfficeActorLoginEnabled = () =>
  isHttpUrl(process.env.OFFICEACTOR_WEB_URL) &&
  isHttpUrl(process.env.OFFICEACTOR_API_URL) &&
  Boolean(process.env.OFFICEACTOR_OAUTH_CLIENT_ID?.trim()) &&
  (process.env.OFFICEACTOR_OAUTH_CLIENT_SECRET?.trim().length ?? 0) >=
    MIN_SECRET_LENGTH

const isAuthPage = (pathname: string) =>
  pathname === "/auth" || pathname.startsWith("/auth/")

const matchesPath = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`)

// ChatbotX's account deletion and invitations, which OfficeActor replaces
// (packages/business/src/officeactor/blocked-features.ts refuses them as well).
const BLOCKED_PAGES = ["/account/delete", "/delete-account", "/invitations"]
const BLOCKED_API = ["/api/invitations", "/api/auth/account/handoff"]

// The link of upstream's "Built with" entry, which OfficeActor labels
// "Erstellt mit OfficeActor" (packages/business/src/platform/branding.ts →
// buildBrandingUrl): the builder's address with ?ref and ?channel.
const isBrandingLink = (pathname: string, searchParams: URLSearchParams) =>
  pathname === "/" &&
  searchParams.has("channel") &&
  ["selfhosted", "cloud"].includes(searchParams.get("ref") ?? "")

/**
 * With the login via OfficeActor, ChatbotX's own sign-in, sign-up and
 * password pages do not exist: every /auth page, including the sign-in page
 * the proxy sends signed-out visitors to, continues to the fork's sign-in at
 * OfficeActor with the page the visitor wanted. The pages of the account
 * deletion and the invitations lead to the workspace list, their API routes
 * answer 404. With OfficeActor's branding, the link of the persistent menus'
 * "Erstellt mit OfficeActor" entry leads to OfficeActor's website. Undefined
 * lets the request through.
 */
export const officeActorProxy = (
  request: NextRequest,
): NextResponse | undefined => {
  const { pathname, searchParams } = request.nextUrl
  if (
    isOfficeActorBrandingEnabled() &&
    isBrandingLink(pathname, searchParams)
  ) {
    return NextResponse.redirect(OFFICEACTOR_WEBSITE)
  }
  if (!isOfficeActorLoginEnabled()) {
    return
  }
  if (BLOCKED_API.some((path) => matchesPath(pathname, path))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  if (BLOCKED_PAGES.some((path) => matchesPath(pathname, path))) {
    return NextResponse.redirect(
      new URL("/", getPublicOriginFromRequest(request)),
    )
  }
  if (!isAuthPage(pathname)) {
    return
  }
  const target = new URL(
    "/api/auth/officeactor/sign-in",
    getPublicOriginFromRequest(request),
  )
  for (const name of ["callbackURL", "error"]) {
    const value = searchParams.get(name)
    if (value) {
      target.searchParams.set(name, value)
    }
  }
  return NextResponse.redirect(target)
}
