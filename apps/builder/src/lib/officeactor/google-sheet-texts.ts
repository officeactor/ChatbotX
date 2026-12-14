const de = {
  choose: "Aus Google Drive auswählen",
  hint: "Der Chatbot kann nur Tabellen öffnen, die du hier mit dem verbundenen Google-Konto auswählst.",
  failed:
    "Das Auswahlfenster von Google ließ sich nicht öffnen. Erlaube Pop-ups für diese Seite und versuche es erneut.",
  noAccess:
    "Der Chatbot hat keinen Zugriff auf diese Tabelle. Wähle sie im Chatbot unter Google Sheets mit „Aus Google Drive auswählen“ und dem verbundenen Google-Konto aus.",
  missingConsent:
    "Beim Verbinden fehlte die Zustimmung für Google Drive. Trenne Google Sheets in den Einstellungen, verbinde es neu und setze dabei den Haken bei Google Drive.",
}

const en: typeof de = {
  choose: "Choose from Google Drive",
  hint: "The Chatbot can only open spreadsheets you choose here with the connected Google account.",
  failed:
    "Google's file picker could not be opened. Allow pop-ups for this page and try again.",
  noAccess:
    'The Chatbot has no access to this spreadsheet. Choose it in the Chatbot under Google Sheets with "Choose from Google Drive" and the connected Google account.',
  missingConsent:
    "Google Drive was not allowed when connecting. Disconnect Google Sheets in the settings, connect it again and tick the Google Drive box.",
}

/** OfficeActor's texts around Google's picker: German, otherwise English. */
export const googleSheetTexts = (locale: string): typeof de =>
  locale.toLowerCase().startsWith("de") ? de : en
