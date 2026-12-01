import {
  officeActorBridgeService,
  readOfficeActorSessionVersion,
} from "@chatbotx.io/business"
import type { BetterAuthPlugin } from "better-auth"
import { APIError } from "better-auth/api"

/**
 * Ends the sessions of users that OfficeActor deactivates through its bridge
 * (`officeActorBridgeService.deactivateUser`), on every instance `createAuth`
 * builds:
 *
 * - `session.cookieCache.version`: the session cached in a cookie for five
 *   minutes is only accepted while its version matches the user's current one.
 *   Deactivating sets a new one, better-auth then asks the database, which no
 *   longer has the session. Upstream's own `cookieCache` settings stay as they
 *   are; the plugin only adds the missing `version` key.
 * - No new session for a deactivated user, whichever way it signs in (magic
 *   link, password reset, OAuth).
 */
export const officeActorPlugin = () =>
  ({
    id: "officeactor",
    init: () => ({
      options: {
        session: {
          cookieCache: {
            version: async (_session, user) =>
              await readOfficeActorSessionVersion(user.id),
          },
        },
        databaseHooks: {
          session: {
            create: {
              before: async (session) => {
                if (
                  await officeActorBridgeService.isDeactivatedUser(
                    session.userId,
                  )
                ) {
                  throw new APIError("FORBIDDEN", {
                    code: "OFFICEACTOR_ACCOUNT_DEACTIVATED",
                    message: "This account was deactivated by OfficeActor",
                  })
                }
              },
            },
          },
        },
      },
    }),
  }) satisfies BetterAuthPlugin
