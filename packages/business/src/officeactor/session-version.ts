import { distributedStore } from "@chatbotx.io/redis"
import { createId } from "@chatbotx.io/utils"
import { logger } from "../logger"

// better-auth keeps a signed copy of the session in a cookie for five minutes
// (`session.cookieCache` in packages/auth/src/server.ts) and only asks the
// database again when that copy's version differs from the current one.
// Deactivating an OfficeActor user sets a new version for that user, so the
// copy is refused on the next request and the deleted session ends at once.
// The marker only has to outlive the cookie cache.
const MARKER_TTL_SECONDS = 15 * 60
const DEFAULT_VERSION = "1"

const markerKey = (userId: string) => `officeactor:session-version:${userId}`

export const readOfficeActorSessionVersion = async (
  userId: string,
): Promise<string> => {
  try {
    return (
      (await distributedStore.get<string>(markerKey(userId))) ?? DEFAULT_VERSION
    )
  } catch (err) {
    // A version that never matches: better-auth then asks the database.
    logger.warn({ err, userId }, "OfficeActor session version unavailable")
    return `unavailable:${createId()}`
  }
}

// Throws when Redis is unreachable, so the bridge call fails and OfficeActor
// retries it.
export const renewOfficeActorSessionVersion = async (
  userId: string,
): Promise<void> => {
  await distributedStore.put(markerKey(userId), createId(), MARKER_TTL_SECONDS)
}
