import { createHash, timingSafeEqual } from "node:crypto"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { isLockAcquisitionError } from "@chatbotx.io/redis"
import { type NextRequest, NextResponse } from "next/server"
import { logger } from "@/lib/log"

// Server-to-server only: OfficeActor's backend sends the shared secret as a
// bearer token. Without a configured secret every bridge route answers 404 and
// does nothing. The length check cannot judge entropy: use a random secret.
// Read per request, so setting the variable only needs a restart.
const MINIMUM_SECRET_LENGTH = 32

const NO_STORE = { "Cache-Control": "no-store" }

const digest = (value: string) => createHash("sha256").update(value).digest()

const respond = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE })

const checkSecret = (request: NextRequest): NextResponse | null => {
  const secret = process.env.OFFICEACTOR_BRIDGE_SECRET ?? ""
  if (secret.length < MINIMUM_SECRET_LENGTH) {
    return respond({ error: "Not found" }, 404)
  }
  const header = request.headers.get("authorization") ?? ""
  const token = header.startsWith("Bearer ") ? header.slice(7) : ""
  // Comparing fixed-length digests keeps the comparison constant-time and
  // does not reveal the secret's length.
  if (!(token && timingSafeEqual(digest(token), digest(secret)))) {
    return respond({ error: "Unauthorized" }, 401)
  }
  return null
}

// Next.js passes path segments decoded; a caller that encodes the ":" of a
// sub gets the same result.
export const decodePathSegment = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

// The service validates the body; an unreadable one is invalid like a wrong one.
export const readJsonBody = async (request: NextRequest): Promise<unknown> =>
  await request.json().catch(() => null)

/**
 * Runs one bridge call for OfficeActor's backend: checks the secret, then
 * answers with the service's result as JSON. Service errors keep their status
 * (400 invalid input, 404 unknown, 409 conflict); anything else is logged and
 * answers 500 without details, so OfficeActor retries.
 */
export const handleOfficeActorBridge = async (
  request: NextRequest,
  call: () => Promise<unknown>,
): Promise<NextResponse> => {
  const refused = checkSecret(request)
  if (refused) {
    return refused
  }

  try {
    return respond(await call())
  } catch (err) {
    if (err instanceof ChatbotXException) {
      return respond(
        { error: err.message, code: err.code },
        err.httpStatusCode >= 400 && err.httpStatusCode < 500
          ? err.httpStatusCode
          : 400,
      )
    }
    if (isLockAcquisitionError(err)) {
      return respond({ error: "Busy, try again", code: "busy" }, 503)
    }
    logger.error(
      { err, method: request.method, path: request.nextUrl.pathname },
      "OfficeActor bridge call failed",
    )
    return respond({ error: "Internal error", code: "internalError" }, 500)
  }
}
