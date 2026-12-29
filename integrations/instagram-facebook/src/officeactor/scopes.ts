const REFUSED_SCOPE = "instagram_manage_engagement"

/**
 * OfficeActor: Meta refused `instagram_manage_engagement` for OfficeActor's app
 * on 2026-12-29, because the app does not need it: it only covers likes, and
 * `likeComment` skips them on Instagram. Once upstream sends likes there, it has
 * to be requested again. The connect dialog must not ask businesses for a
 * refused permission. Both authorization URLs read this one array, so it is
 * changed in place. Without OfficeActor's address the scopes stay upstream's.
 */
export const officeActorInstagramScopes = (
  scopes: string[],
  webUrl = process.env.OFFICEACTOR_WEB_URL,
): void => {
  const position = scopes.indexOf(REFUSED_SCOPE)
  if (webUrl?.trim() && position !== -1) {
    scopes.splice(position, 1)
  }
}
