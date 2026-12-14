// @vitest-environment node
import { SdkException } from "@chatbotx.io/sdk"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findByWorkspaceId: vi.fn(),
  getUserLocale: vi.fn(),
  runAction: vi.fn(),
}))

vi.mock("server-only", () => ({}))
vi.mock("@/lib/safe-action", () => {
  const chain: Record<string, unknown> = {}
  chain.bindArgsSchemas = () => chain
  chain.action = (fn: unknown) => fn
  return { workspaceActionClient: chain }
})
vi.mock("@/lib/log", () => ({ logger: { error: vi.fn() } }))
vi.mock("@/lib/locale", () => ({ getUserLocale: mocks.getUserLocale }))
vi.mock("@/integration", () => ({
  integrations: { googleSheets: { runAction: mocks.runAction } },
}))
vi.mock("@chatbotx.io/integration-google-sheets", () => ({ integration: {} }))
vi.mock("@chatbotx.io/business", () => ({
  buildContext: vi.fn().mockResolvedValue({}),
  integrationGoogleSheetService: {
    findByWorkspaceId: mocks.findByWorkspaceId,
  },
  spreadsheetService: {},
}))

const { getGoogleSheetPickerSettingsAction } = await import(
  "../src/lib/officeactor/google-sheet-picker.action"
)
const { resolveSpreadsheetIdFromUrl } = await import(
  "../src/features/spreadsheets/lib/google-sheets"
)

const googleError = (status: number) =>
  Object.assign(new Error("Requested entity was not found."), {
    response: { status },
  })

const addSheet = () =>
  resolveSpreadsheetIdFromUrl({
    workspaceId: "ws-1",
    url: "https://docs.google.com/spreadsheets/d/sheet-1/edit",
    messages: { integrationMissing: "missing", invalidUrl: "invalid" },
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("OFFICEACTOR_WEB_URL", "https://officeactor.de")
  vi.stubEnv("OFFICEACTOR_GOOGLE_PICKER_API_KEY", "picker-key")
  mocks.getUserLocale.mockResolvedValue("de")
  mocks.findByWorkspaceId.mockResolvedValue({
    auth: {
      clientId: "578221955409-abc.apps.googleusercontent.com",
      clientSecret: "client-secret",
      tokens: { accessToken: "access-token", refreshToken: "refresh-token" },
      metadata: { accountId: "1", email: "owner@example.test" },
    },
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("the settings of Google's picker", () => {
  const load = () =>
    (
      getGoogleSheetPickerSettingsAction as unknown as (
        props: unknown,
      ) => Promise<unknown>
    )({ bindArgsParsedInputs: ["ws-1"] })

  test("name the app and the account, never a stored token or secret", async () => {
    expect(await load()).toEqual({
      apiKey: "picker-key",
      appId: "578221955409",
      clientId: "578221955409-abc.apps.googleusercontent.com",
      email: "owner@example.test",
    })
  })

  test("are missing without an API key or a connected account", async () => {
    vi.stubEnv("OFFICEACTOR_GOOGLE_PICKER_API_KEY", " ")
    expect(await load()).toBeNull()

    vi.stubEnv("OFFICEACTOR_GOOGLE_PICKER_API_KEY", "picker-key")
    mocks.findByWorkspaceId.mockResolvedValue(undefined)
    expect(await load()).toBeNull()
  })
})

describe("adding a spreadsheet Google refuses", () => {
  test.each([
    ["404", googleError(404)],
    ["403", googleError(403)],
    [
      "a wrapped 404",
      new SdkException("failed").setOriginError(googleError(404)),
    ],
  ])("says to choose it in the picker after %s", async (_name, error) => {
    mocks.runAction.mockRejectedValue(error)

    await expect(addSheet()).rejects.toMatchObject({
      field: "url",
      httpStatusCode: 422,
      message: expect.stringContaining("Aus Google Drive auswählen"),
    })
  })

  test("says to connect again when Google Drive was not allowed", async () => {
    mocks.runAction.mockRejectedValue(
      Object.assign(
        new Error("Request had insufficient authentication scopes."),
        { response: { status: 403 } },
      ),
    )

    await expect(addSheet()).rejects.toThrow("Haken bei Google Drive")
  })

  test("says so in English for every other language", async () => {
    mocks.getUserLocale.mockResolvedValue("fr")
    mocks.runAction.mockRejectedValue(googleError(404))

    await expect(addSheet()).rejects.toThrow("Choose from Google Drive")
  })

  test("keeps upstream's message for other errors and without OfficeActor", async () => {
    mocks.runAction.mockRejectedValue(googleError(500))
    await expect(addSheet()).rejects.toThrow("invalid")

    vi.stubEnv("OFFICEACTOR_WEB_URL", "")
    mocks.runAction.mockRejectedValue(googleError(404))
    await expect(addSheet()).rejects.toThrow("invalid")
  })
})
