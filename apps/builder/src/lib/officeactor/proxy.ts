import { getPublicOriginFromRequest } from "@chatbotx.io/utils"
import { type NextRequest, NextResponse } from "next/server"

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

/**
 * With the login via OfficeActor, ChatbotX's own sign-in, sign-up and
 * password pages do not exist: every /auth page, including the sign-in page
 * the proxy sends signed-out visitors to, continues to the fork's sign-in at
 * OfficeActor with the page the visitor wanted. Undefined lets the request
 * through.
 */
export const officeActorProxy = (
  request: NextRequest,
): NextResponse | undefined => {
  const { pathname, searchParams } = request.nextUrl
  if (!(isAuthPage(pathname) && isOfficeActorLoginEnabled())) {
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
