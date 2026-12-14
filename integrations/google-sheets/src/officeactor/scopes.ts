const SPREADSHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets"
const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file"

/**
 * OfficeActor: Google refused the `spreadsheets` scope for OfficeActor's app on
 * 2026-12-12, because it opens every spreadsheet of the user. `drive.file` opens
 * only the spreadsheets the user chose in Google's picker (the builder's
 * lib/officeactor/google-sheet-picker.tsx). Both authorization URLs read this
 * one array, so it is changed in place. Without OfficeActor's address the
 * scopes stay upstream's.
 */
export const officeActorSheetsScopes = (
  scopes: string[],
  webUrl = process.env.OFFICEACTOR_WEB_URL,
): void => {
  const position = scopes.indexOf(SPREADSHEETS_SCOPE)
  if (webUrl?.trim() && position !== -1) {
    scopes[position] = DRIVE_FILE_SCOPE
  }
}
