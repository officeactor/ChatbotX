import { DrizzleQueryError } from "drizzle-orm/errors"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// OfficeActor's substitute key in a workspace (OFFICEACTOR-CHANGES.md →
// OfficeActor's AI): a key of the customer is never overwritten. The queries
// themselves run against the real database in OfficeActor's
// scripts/tests/chatbotxBridge.integration.test.js.
const mocks = vi.hoisted(() => ({
  findWorkspace: vi.fn(),
  findOpenaiKey: vi.fn(),
  hasGeminiKey: vi.fn(),
  hasRunnableDefaultReply: vi.fn(),
  replaceOfficeActorAiKey: vi.fn(),
  connect: vi.fn(),
}))

vi.mock("@chatbotx.io/database/repositories", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@chatbotx.io/database/repositories")
  >()),
  officeActorRepository: mocks,
}))
vi.mock("@chatbotx.io/redis", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@chatbotx.io/redis")>()),
  distributedLock: {
    runExclusive: ({ fn }: { fn: () => Promise<unknown> }) => fn(),
  },
}))
vi.mock("../src/integration-ai-provider/connect", () => ({
  connectAiProviderIntegration: mocks.connect,
}))

const { officeActorBridgeService } = await import("../src/officeactor/service")
const { workspaceService } = await import("../src/workspace/service")
const setSchedule = (schedule: {
  isActive?: boolean
  startTime?: string
  endTime?: string
}) =>
  vi.spyOn(workspaceService, "findForAuth").mockResolvedValue({
    isActive: true,
    startTime: null,
    endTime: null,
    timezone: "Europe/Berlin",
    ...schedule,
  } as Awaited<ReturnType<typeof workspaceService.findForAuth>>)

const ID = "123456789012345678"
const KEY = `oa-ki-${"a".repeat(43)}`
const OLD_KEY = `oa-ki-${"b".repeat(43)}`
const save = (body: unknown = { apiKey: KEY }) =>
  officeActorBridgeService.saveAiKey(ID, body)

describe("OfficeActor's AI key", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset()
    }
    vi.stubEnv(
      "OPENAI_BASE_URL",
      "https://officeactor.de/api/v1/chatbot-ai/route/v1",
    )
    mocks.findWorkspace.mockResolvedValue({ id: ID, scheduledDeletionAt: null })
    mocks.hasGeminiKey.mockResolvedValue(false)
    mocks.hasRunnableDefaultReply.mockResolvedValue(false)
    setSchedule({})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  test("is connected in a workspace without a key", async () => {
    await expect(save()).resolves.toEqual({ state: "active" })
    expect(mocks.connect).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationType: "openai",
        existing: null,
        input: {
          workspaceId: ID,
          apiKey: KEY,
          model: "gpt-6-luna",
          temperature: 1,
          maxOutputTokens: 1024,
        },
      }),
    )
  })

  test("leaves a customer's OpenAI or Gemini key alone", async () => {
    mocks.findOpenaiKey.mockResolvedValue({ officeActorKey: null })
    await expect(save()).resolves.toEqual({ state: "own" })
    mocks.findOpenaiKey.mockResolvedValue(undefined)
    mocks.hasGeminiKey.mockResolvedValue(true)
    await expect(save()).resolves.toEqual({ state: "own" })
    expect(mocks.connect).not.toHaveBeenCalled()
    expect(mocks.replaceOfficeActorAiKey).not.toHaveBeenCalled()
  })

  test("replaces only an older key of OfficeActor", async () => {
    mocks.findOpenaiKey.mockResolvedValue({ officeActorKey: KEY })
    await expect(save()).resolves.toEqual({ state: "active" })
    expect(mocks.replaceOfficeActorAiKey).not.toHaveBeenCalled()
    mocks.findOpenaiKey.mockResolvedValue({ officeActorKey: OLD_KEY })
    mocks.replaceOfficeActorAiKey.mockResolvedValue(true)
    await expect(save()).resolves.toEqual({ state: "active" })
    expect(mocks.replaceOfficeActorAiKey).toHaveBeenCalledWith(ID, KEY)
  })

  test("yields to a member who connects a key at the same moment", async () => {
    // Between reading "no key" and the insert.
    mocks.findOpenaiKey
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue({ officeActorKey: null })
    mocks.connect.mockRejectedValueOnce(
      new DrizzleQueryError(
        "insert",
        [],
        Object.assign(new Error("duplicate key"), { code: "23505" }),
      ),
    )
    await expect(save()).resolves.toEqual({ state: "own" })
    // Between reading OfficeActor's key and the update.
    mocks.findOpenaiKey
      .mockReset()
      .mockResolvedValueOnce({ officeActorKey: OLD_KEY })
      .mockResolvedValue({ officeActorKey: null })
    mocks.replaceOfficeActorAiKey.mockResolvedValue(false)
    await expect(save()).resolves.toEqual({ state: "own" })
  })

  test("is refused while OPENAI_BASE_URL leads to OpenAI", async () => {
    for (const url of ["", "https://api.openai.com/v1"]) {
      vi.stubEnv("OPENAI_BASE_URL", url)
      await expect(save()).rejects.toMatchObject({
        code: "aiRouteMissing",
        httpStatusCode: 409,
      })
    }
    expect(mocks.findOpenaiKey).not.toHaveBeenCalled()
  })

  test("is refused for unknown or deleted workspaces and other keys", async () => {
    for (const body of [
      null,
      {},
      { apiKey: "sk-real" },
      { apiKey: "oa-ki-" },
    ]) {
      await expect(save(body)).rejects.toMatchObject({ httpStatusCode: 400 })
    }
    mocks.findWorkspace.mockResolvedValue(undefined)
    await expect(save()).rejects.toMatchObject({ httpStatusCode: 404 })
    mocks.findWorkspace.mockResolvedValue({
      id: ID,
      scheduledDeletionAt: new Date(),
    })
    await expect(save()).rejects.toMatchObject({
      code: "workspaceScheduledDeletion",
    })
  })

  test("is reported by owner, never by its value", async () => {
    mocks.findOpenaiKey.mockResolvedValue({ officeActorKey: KEY })
    mocks.hasRunnableDefaultReply.mockResolvedValue(true)
    await expect(officeActorBridgeService.getAiKey(ID)).resolves.toEqual({
      state: "active",
      hasDefaultReply: true,
      bot: { isSwitchedOn: true, isActiveNow: true, hours: null },
    })
    mocks.findOpenaiKey.mockResolvedValue({ officeActorKey: null })
    await expect(officeActorBridgeService.getAiKey(ID)).resolves.toMatchObject({
      state: "own",
    })
    mocks.findOpenaiKey.mockResolvedValue(undefined)
    await expect(officeActorBridgeService.getAiKey(ID)).resolves.toMatchObject({
      state: "none",
    })
  })

  test("comes with whether the bot answers right now, by the worker's rule", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T19:30:00Z") })
    const readBot = async () =>
      (await officeActorBridgeService.getAiKey(ID)).bot
    setSchedule({ isActive: false })
    await expect(readBot()).resolves.toEqual({
      isSwitchedOn: false,
      isActiveNow: false,
      hours: null,
    })
    // 20:30 in Berlin.
    setSchedule({ startTime: "09:00", endTime: "18:00" })
    await expect(readBot()).resolves.toEqual({
      isSwitchedOn: true,
      isActiveNow: false,
      hours: { from: "09:00", to: "18:00", timezone: "Europe/Berlin" },
    })
    setSchedule({ startTime: "20:00", endTime: "06:00" })
    await expect(readBot()).resolves.toMatchObject({ isActiveNow: true })
    vi.spyOn(workspaceService, "findForAuth").mockResolvedValue(undefined)
    await expect(readBot()).rejects.toMatchObject({ httpStatusCode: 404 })
  })
})
