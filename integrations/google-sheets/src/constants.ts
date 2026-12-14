// OfficeActor: drive.file instead of the spreadsheets scope (OFFICEACTOR-CHANGES.md → Google Sheets).
import { officeActorSheetsScopes } from "./officeactor/scopes"

export const GOOGLE_SHEETS_SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "openid",
  "email",
]

// OfficeActor: only the spreadsheets chosen in Google's picker.
officeActorSheetsScopes(GOOGLE_SHEETS_SCOPES)
