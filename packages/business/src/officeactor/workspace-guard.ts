import { officeActorRepository } from "@chatbotx.io/database/repositories"
import { workspaceLimitReachedException } from "../errors"
import { isOfficeActorLoginEnabled } from "./blocked-features"
import { officeActorWorkspaceIdSchema } from "./schema"

/**
 * OfficeActor decides which workspaces its users have: only the bridge creates
 * them, always with OfficeActor's 18-digit id. Any other creation for an
 * OfficeActor user (the home page's first workspace, a channel connect, the
 * API) is refused with the error every caller already handles as "no more
 * workspaces". Called by `workspaceService.create`; imports neither of the
 * services, so no import cycle arises. Without the login via OfficeActor its
 * users cannot sign in, so the guard asks the database only while it is on.
 */
export const assertOfficeActorWorkspaceCreation = async (props: {
  createdBy: string
  data: { id?: string; ownerId?: string }
}): Promise<void> => {
  if (
    !isOfficeActorLoginEnabled() ||
    officeActorWorkspaceIdSchema.safeParse(props.data.id).success
  ) {
    return
  }
  const userIds = [...new Set([props.createdBy, props.data.ownerId])].filter(
    (userId): userId is string => Boolean(userId),
  )
  if (await officeActorRepository.hasOfficeActorAccount(userIds)) {
    throw workspaceLimitReachedException()
  }
}
