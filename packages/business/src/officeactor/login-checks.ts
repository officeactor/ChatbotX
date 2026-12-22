import { officeActorRepository } from "@chatbotx.io/database/repositories"
import { readOfficeActorSessionVersion } from "./session-version"

// What OfficeActor's login plugin (packages/auth/src/officeactor/plugin.ts)
// asks for every session. It reaches them through `@chatbotx.io/business/user`,
// the way upstream's auth code reaches the business layer: importing the whole
// business package would load every module, which upstream's auth tests cannot
// do with their partial mocks of the database schema and utils.
export const officeActorLoginChecks = {
  // Whether the plugin must refuse new sessions for this user.
  isDeactivatedUser: async (userId: string): Promise<boolean> =>
    await officeActorRepository.isDeactivated(userId),
  readSessionVersion: readOfficeActorSessionVersion,
}
