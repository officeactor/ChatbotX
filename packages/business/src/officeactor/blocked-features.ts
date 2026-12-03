import { ChatbotXException } from "../errors"

// The same four variables and checks as packages/auth/src/officeactor/login.ts,
// which turn on the login via OfficeActor (OFFICEACTOR-CHANGES.md). The
// business package cannot import the auth package, which depends on it.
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

export type OfficeActorManagedFeature = "accountDeletion" | "invitations"

const REFUSALS: Record<OfficeActorManagedFeature, string> = {
  accountDeletion:
    "This account is managed by OfficeActor and cannot be deleted here.",
  invitations:
    "Members of this workspace are managed by OfficeActor; invitations are not available.",
}

/**
 * With the login via OfficeActor, OfficeActor decides who has an account and
 * who belongs to which workspace. ChatbotX's own account deletion would cut a
 * user off its OfficeActor `sub`, and its invitations would add members
 * OfficeActor does not know about, so both are refused while the login is on.
 * The pages hide them as well (apps/builder/src/lib/officeactor/proxy.ts).
 */
export const isOfficeActorManaged = (_feature: OfficeActorManagedFeature) =>
  isOfficeActorLoginEnabled()

export const assertOfficeActorAllows = (
  feature: OfficeActorManagedFeature,
): void => {
  if (isOfficeActorManaged(feature)) {
    throw new ChatbotXException(REFUSALS[feature], "officeActorManaged", 403)
  }
}
