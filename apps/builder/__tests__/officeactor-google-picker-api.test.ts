// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { chooseGoogleSheet } from "../src/lib/officeactor/google-picker-api"

type TokenConfig = {
  callback: (response: { access_token?: string; error?: string }) => void
  error_callback: (error: { type?: string }) => void
}

const settings = {
  apiKey: "picker-key",
  appId: "578221955409",
  clientId: "client-1",
  email: "owner@example.test",
}

const initTokenClient = vi.fn()
// What the code told Google's picker.
let told: Record<string, unknown> = {}
let views: FakeDocsView[] = []
let pick: unknown

class FakeDocsView {
  enableDrives?: boolean
  fileIds?: string
  setEnableDrives(enabled: boolean) {
    this.enableDrives = enabled
    return this
  }
  setFileIds(fileIds: string) {
    this.fileIds = fileIds
    return this
  }
  setMimeTypes() {
    return this
  }
}

class FakePickerBuilder {
  private callback?: (data: unknown) => void
  addView(view: FakeDocsView) {
    views.push(view)
    return this
  }
  build() {
    return { setVisible: () => this.callback?.(pick) }
  }
  setAppId(appId: string) {
    told.appId = appId
    return this
  }
  setCallback(callback: (data: unknown) => void) {
    this.callback = callback
    return this
  }
  setDeveloperKey(apiKey: string) {
    told.apiKey = apiKey
    return this
  }
  setLocale(locale: string) {
    told.locale = locale
    return this
  }
  setOAuthToken(token: string) {
    told.token = token
    return this
  }
}

// `answer` is what Google's sign-in pop-up returns.
const installGoogle = (answer: (config: TokenConfig) => void) => {
  initTokenClient.mockImplementation((config: TokenConfig) => ({
    requestAccessToken: () => answer(config),
  }))
  vi.stubGlobal("google", {
    accounts: { oauth2: { initTokenClient } },
    picker: {
      DocsView: FakeDocsView,
      PickerBuilder: FakePickerBuilder,
      ViewId: { SPREADSHEETS: "spreadsheets" },
    },
  })
}

const giveToken = ({ callback }: TokenConfig) =>
  callback({ access_token: "browser-token" })

beforeEach(() => {
  vi.clearAllMocks()
  views = []
  told = {}
  pick = { action: "cancel" }
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("chooseGoogleSheet", () => {
  test("asks only for drive.file and returns the chosen spreadsheet", async () => {
    installGoogle(giveToken)
    pick = { action: "picked", docs: [{ id: "sheet-1", name: "Kontakte" }] }

    expect(await chooseGoogleSheet(settings, { locale: "de" })).toEqual({
      name: "Kontakte",
      url: "https://docs.google.com/spreadsheets/d/sheet-1/edit",
    })
    expect(initTokenClient).toHaveBeenCalledWith(
      expect.objectContaining({
        include_granted_scopes: false,
        login_hint: "owner@example.test",
        scope: "https://www.googleapis.com/auth/drive.file",
      }),
    )
    expect(told).toEqual({
      apiKey: "picker-key",
      appId: "578221955409",
      locale: "de",
      token: "browser-token",
    })
    expect(views.some((view) => view.fileIds)).toBe(false)
  })

  test("shows the spreadsheet of the URL first, apart from shared drives", async () => {
    installGoogle(giveToken)

    await chooseGoogleSheet(settings, {
      currentUrl: "https://docs.google.com/spreadsheets/d/sheet-9/edit#gid=0",
      locale: "de",
    })

    expect(views[0]?.fileIds).toBe("sheet-9")
    expect(views[0]?.enableDrives).toBeUndefined()
  })

  test("returns nothing when the picker or the sign-in is cancelled", async () => {
    installGoogle(giveToken)
    expect(await chooseGoogleSheet(settings, { locale: "de" })).toBeNull()

    installGoogle(({ error_callback }) =>
      error_callback({ type: "popup_closed" }),
    )
    expect(await chooseGoogleSheet(settings, { locale: "de" })).toBeNull()
  })

  test("fails when the browser blocks the pop-up", async () => {
    installGoogle(({ error_callback }) =>
      error_callback({ type: "popup_failed_to_open" }),
    )
    await expect(chooseGoogleSheet(settings, { locale: "de" })).rejects.toThrow(
      "popup_failed_to_open",
    )
  })
})
