import type {
  AIAgentModel,
  ContactInboxModel,
  ConversationModel,
} from "@chatbotx.io/database/types"
import { streamText } from "ai"
import { afterEach, describe, expect, test, vi } from "vitest"

// The flow step "AI agent" (OFFICEACTOR-CHANGES.md → OfficeActor's AI).
vi.mock("@chatbotx.io/ai", () => ({
  aiTimeouts: {},
  helpTexts: {},
  processStreamingText: vi.fn(async () => ({ fullText: "Hallo" })),
  toDedupedStepTextStream: vi.fn((stream: unknown) => stream),
  toolPrefixes: { enum: {} },
}))
vi.mock("@chatbotx.io/ai/server", () => ({
  aiContextService: { appendHistory: vi.fn() },
  aiIntegrationService: { findBy: vi.fn(async () => ({ id: "1" })) },
  appendCustomerInputGuard: (prompt: string) => prompt,
  appendFabricationGuard: (prompt: string) => prompt,
  appendKnowledgeBaseGuard: (prompt: string) => prompt,
  appendToolOutputGuard: (prompt: string) => prompt,
  createAIModelInstance: vi.fn(() => ({})),
  createOpenaiCompatibleModelInstance: vi.fn(),
  getAIToolset: vi.fn(async () => ({ tools: {}, cleanup: vi.fn() })),
  McpClient: vi.fn(),
  normalizeMcpContent: vi.fn(),
}))
vi.mock("@chatbotx.io/business", () => ({}))
vi.mock("@chatbotx.io/variables", () => ({
  contactVariableService: {
    getAll: vi.fn(async () => []),
    replaceAll: vi.fn(async ({ text }: { text: string }) => text),
  },
}))
vi.mock("../src/lib/logger", () => ({
  logger: { debug: vi.fn(), error: vi.fn(), warn: vi.fn() },
}))
vi.mock("ai", () => ({
  isStepCount: vi.fn(),
  streamText: vi.fn(async () => ({ stream: [] })),
}))

const { runAIAgentRunner } = await import(
  "../src/integration/handlers/shared/ai-agent-runner"
)
const { appendOfficeActorTextOnlyLine } = await import(
  "../src/lib/officeactor/ai-notice"
)

describe('the flow step "AI agent"', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  test.each([
    ["", "Hilf Kunden."],
    ["true", appendOfficeActorTextOnlyLine("Hilf Kunden.")],
  ])("with OFFICEACTOR_BRANDING=%j", async (branding, instructions) => {
    vi.stubEnv("OFFICEACTOR_BRANDING", branding)
    const result = await runAIAgentRunner({
      aiAgent: {
        id: "agent",
        models: [{ provider: "openai", model: "gpt-4o" }],
        prompt: "Hilf Kunden.",
        tools: [],
        workspaceId: "ws",
      } as unknown as AIAgentModel,
      contactInbox: { id: "inbox" } as ContactInboxModel,
      conversation: { id: "conv", workspaceId: "ws" } as ConversationModel,
      messages: [],
    })
    expect(result?.fullText).toBe("Hallo")
    expect(streamText).toHaveBeenCalledWith(
      expect.objectContaining({ instructions }),
    )
  })
})
