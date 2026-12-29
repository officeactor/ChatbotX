import { generateText } from "ai"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const findFirst = vi.hoisted(() => vi.fn())
vi.mock("@chatbotx.io/database/client", () => ({
  db: { query: { integrationOpenaiModel: { findFirst } } },
}))
vi.mock("@chatbotx.io/business/ai-platform", () => ({
  aiPlatformWorkspaceService: {
    getEmbeddingAvailability: () =>
      Promise.resolve({ kind: "own", provider: "openai" }),
  },
}))
vi.mock("@chatbotx.io/business/ai-platform/runtime", () => ({
  aiPlatformCreditService: {},
  isAiPlatformError: () => false,
}))

const { createAIImageModelInstance, createAIModelInstance } = await import(
  "../src/server/factory"
)
const { resolveEmbeddingModel } = await import("../src/server/embedding-model")

const ROUTE = "https://officeactor.test/api/v1/chatbot-ai/route/v1"
const SUBSTITUTE = `oa-ki-${"a".repeat(43)}`
const requests: { url: string; key: string | null }[] = []

const buildModel = (secretText: string) =>
  ({ auth: { authType: "secretText", secretText } }) as Parameters<
    typeof createAIModelInstance
  >[0]["model"]

const askAll = async (key: string) => {
  const model = buildModel(key)
  findFirst.mockResolvedValue(model)
  const { model: embedding } = await resolveEmbeddingModel("workspace-1")
  const image = createAIImageModelInstance({
    model,
    provider: "openai",
    modelId: "gpt-image-1",
  })
  const text = createAIModelInstance({
    model,
    provider: "openai",
    modelId: "gpt-6-luna",
  })
  if (typeof embedding === "string" || typeof image === "string") {
    throw new Error("expected model instances")
  }
  // The stand-in refuses everything; only the address and the key count here.
  await Promise.allSettled([
    generateText({ model: text, prompt: "Hallo", maxRetries: 0 }),
    embedding.doEmbed({ values: ["Hallo"] }),
    image.doGenerate({
      prompt: "Hallo",
      n: 1,
      size: undefined,
      aspectRatio: undefined,
      seed: undefined,
      providerOptions: {},
      files: undefined,
      mask: undefined,
    }),
  ])
  return requests
    .splice(0)
    .map(({ url, key: sent }) => `${sent} ${url}`)
    .sort()
}

const expectAt = (key: string, base: string) => [
  `Bearer ${key} ${base}/embeddings`,
  `Bearer ${key} ${base}/images/generations`,
  `Bearer ${key} ${base}/responses`,
]

describe("OfficeActor's AI route and customers' own keys", () => {
  beforeEach(() => {
    requests.length = 0
    vi.stubGlobal("fetch", (url: string | URL, init?: RequestInit) => {
      requests.push({
        url: String(url),
        key: new Headers(init?.headers).get("authorization"),
      })
      return Promise.resolve(new Response("{}", { status: 400 }))
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  test("an own key goes to OpenAI, the substitute key to the route", async () => {
    vi.stubEnv("OPENAI_BASE_URL", ROUTE)
    expect(await askAll("sk-kunde")).toEqual(
      expectAt("sk-kunde", "https://api.openai.com/v1"),
    )
    expect(await askAll(SUBSTITUTE)).toEqual(expectAt(SUBSTITUTE, ROUTE))
  })

  test("any other OPENAI_BASE_URL works as upstream", async () => {
    vi.stubEnv("OPENAI_BASE_URL", "https://proxy.test/v1")
    expect(await askAll("sk-kunde")).toEqual(
      expectAt("sk-kunde", "https://proxy.test/v1"),
    )
  })
})
