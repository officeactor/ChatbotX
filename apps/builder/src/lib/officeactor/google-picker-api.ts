import type { GoogleSheetPickerSettings } from "./google-sheet-picker.action"

// Google's own scripts; Google offers them only from these addresses.
const IDENTITY_SCRIPT = "https://accounts.google.com/gsi/client"
const API_SCRIPT = "https://apis.google.com/js/api.js"
const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file"
const SPREADSHEET_MIME_TYPE = "application/vnd.google-apps.spreadsheet"
const SPREADSHEET_ID_REGEX = /\/spreadsheets\/d\/([\w-]+)/

type TokenResponse = { access_token?: string; error?: string }

type DocsView = {
  setEnableDrives(enabled: boolean): DocsView
  setFileIds(fileIds: string): DocsView
  setMimeTypes(mimeTypes: string): DocsView
}

type PickerBuilder = {
  addView(view: DocsView): PickerBuilder
  build(): { setVisible(visible: boolean): void }
  setAppId(appId: string): PickerBuilder
  setCallback(callback: (data: PickerData) => void): PickerBuilder
  setDeveloperKey(apiKey: string): PickerBuilder
  setLocale(locale: string): PickerBuilder
  setOAuthToken(token: string): PickerBuilder
}

type PickerData = {
  action: string
  docs?: { id: string; name?: string }[]
}

type GoogleWindow = Window & {
  gapi?: {
    load(
      name: "picker",
      options: { callback: () => void; onerror: () => void },
    ): void
  }
  google?: {
    accounts: {
      oauth2: {
        initTokenClient(config: {
          callback: (response: TokenResponse) => void
          client_id: string
          error_callback: (error: { type?: string }) => void
          include_granted_scopes: boolean
          login_hint?: string
          scope: string
        }): { requestAccessToken(options: { prompt: string }): void }
      }
    }
    picker: {
      DocsView: new (viewId: string) => DocsView
      PickerBuilder: new () => PickerBuilder
      ViewId: { SPREADSHEETS: string }
    }
  }
}

export type ChosenSpreadsheet = { name: string; url: string }

const googleWindow = () => window as unknown as GoogleWindow

const scripts = new Map<string, Promise<void>>()

const loadScript = (src: string): Promise<void> => {
  const known = scripts.get(src)
  if (known) {
    return known
  }
  const loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script")
    script.src = src
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      // The next opening of the dialog tries again.
      scripts.delete(src)
      script.remove()
      reject(new Error(`Could not load ${src}`))
    }
    document.head.append(script)
  })
  scripts.set(src, loading)
  return loading
}

/**
 * Loads Google's scripts. Call it before the click: the token's pop-up may only
 * open while the browser still counts the click.
 */
export const loadGooglePicker = async (): Promise<void> => {
  await Promise.all([loadScript(IDENTITY_SCRIPT), loadScript(API_SCRIPT)])
  await new Promise<void>((resolve, reject) => {
    googleWindow().gapi?.load("picker", {
      callback: resolve,
      onerror: () => reject(new Error("Could not load Google's picker")),
    })
  })
}

/** A short-lived token of the person at the screen, or null if they cancel. */
const requestToken = (
  settings: GoogleSheetPickerSettings,
): Promise<string | null> =>
  new Promise((resolve, reject) => {
    const oauth2 = googleWindow().google?.accounts.oauth2
    if (!oauth2) {
      reject(new Error("Google's sign-in script is not loaded"))
      return
    }
    oauth2
      .initTokenClient({
        client_id: settings.clientId,
        scope: DRIVE_FILE_SCOPE,
        // Otherwise the token would also carry the calendar's scopes.
        include_granted_scopes: false,
        login_hint: settings.email,
        callback: ({ access_token, error }) => {
          if (access_token) {
            resolve(access_token)
          } else if (error === "access_denied") {
            resolve(null)
          } else {
            reject(new Error(error ?? "Google returned no token"))
          }
        },
        error_callback: ({ type }) =>
          type === "popup_closed" ? resolve(null) : reject(new Error(type)),
      })
      .requestAccessToken({ prompt: "" })
  })

/**
 * Opens Google's picker with the user's spreadsheets and returns the chosen
 * one, or null if they cancel. Choosing is what gives the app access to the
 * file. `currentUrl` narrows the picker to that spreadsheet.
 */
export const chooseGoogleSheet = async (
  settings: GoogleSheetPickerSettings,
  { currentUrl, locale }: { currentUrl?: string; locale: string },
): Promise<ChosenSpreadsheet | null> => {
  const token = await requestToken(settings)
  if (!token) {
    return null
  }
  const picker = googleWindow().google?.picker
  if (!picker) {
    throw new Error("Google's picker is not loaded")
  }
  const currentId = currentUrl?.match(SPREADSHEET_ID_REGEX)?.[1]
  const spreadsheets = () =>
    new picker.DocsView(picker.ViewId.SPREADSHEETS).setMimeTypes(
      SPREADSHEET_MIME_TYPE,
    )

  return await new Promise((resolve) => {
    const builder = new picker.PickerBuilder()
      .setAppId(settings.appId)
      .setDeveloperKey(settings.apiKey)
      .setOAuthToken(token)
      .setLocale(locale)
      .setCallback(({ action, docs }) => {
        const [chosen] = docs ?? []
        if (action === "picked" && chosen) {
          resolve({
            name: chosen.name ?? "",
            url: `https://docs.google.com/spreadsheets/d/${chosen.id}/edit`,
          })
        } else if (action === "cancel") {
          resolve(null)
        }
      })
    if (currentId) {
      // setFileIds must not be combined with setEnableDrives.
      builder.addView(spreadsheets().setFileIds(currentId))
    }
    builder
      .addView(spreadsheets())
      .addView(spreadsheets().setEnableDrives(true))
      .build()
      .setVisible(true)
  })
}
