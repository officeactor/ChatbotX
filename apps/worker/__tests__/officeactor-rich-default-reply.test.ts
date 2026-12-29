import type {
  AIAgentModel,
  ContactInboxModel,
  ConversationModel,
} from "@chatbotx.io/database/types"
import { APICallError, jsonSchema, tool } from "ai"
import { MockLanguageModelV4, simulateReadableStream } from "ai/test"
import { beforeEach, describe, expect, test, vi } from "vitest"

// The default reply after a tool (OFFICEACTOR-CHANGES.md → OfficeActor's AI):
// the agent searches the knowledge base, then OfficeActor's route answers the
// follow-up request with 402. The AI SDK and upstream's stream reading are the
// real ones; only the model behind them is a stand-in.
const mocks = vi.hoisted(() => ({
  model: vi.fn(),
  search: vi.fn(async () => "Montag bis Freitag"),
  sendMessageAndWait: vi.fn(async () => undefined),
  sendMessageWithRender: vi.fn(async () => undefined),
  triggerDefaultReplyFlow: vi.fn(),
}))

vi.mock("@chatbotx.io/ai/server", () => {
  const keep = (prompt: string) => prompt
  return {
    aiContextService: { appendHistory: vi.fn() },
    appendAIAgentActionToolProtocol: keep,
    appendCustomerInputGuard: keep,
    appendFabricationGuard: keep,
    appendHandoffPolicy: keep,
    appendKnowledgeBaseGuard: keep,
    appendToolOutputGuard: keep,
    createAIProviderInstance: () => mocks.model,
    createOpenaiCompatibleModelInstance: vi.fn(),
    getAIIntegrationInDB: vi.fn(async () => ({ id: "1" })),
    getAIToolset: vi.fn(async () => ({
      tools: {
        search: tool({
          inputSchema: jsonSchema({ type: "object", properties: {} }),
          execute: mocks.search,
        }),
      },
    })),
    McpClient: vi.fn(),
    normalizeAuthorizedWebSearchDomains: (domains: string[]) => domains,
    normalizeMcpContent: vi.fn(),
  }
})
vi.mock("@chatbotx.io/ai/platform", () => ({
  createPlatformLanguageModel: vi.fn(),
}))
vi.mock("@chatbotx.io/business/ai-platform/runtime", () => ({
  recordPlatformBusinessOutcome: vi.fn(),
}))
vi.mock("@chatbotx.io/business/error-log", () => ({
  logProviderError: vi.fn(),
}))
vi.mock("@chatbotx.io/business", () => ({
  integrationOpenaiCompatibleService: {},
  workspaceService: {
    findById: vi.fn(async () => ({
      aiPlatformEnabled: false,
      aiPlatformAutoReply: false,
    })),
  },
}))
vi.mock("@chatbotx.io/event-bus", () => ({ emit: vi.fn() }))
vi.mock("@chatbotx.io/variables", () => ({
  contactVariableService: {
    getAll: vi.fn(async () => []),
    replaceAll: vi.fn(async ({ text }: { text: string }) => text),
  },
}))
vi.mock("../src/lib/logger", () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}))
vi.mock("../src/integration/utils/message", () => ({
  sendMessageAndWait: mocks.sendMessageAndWait,
  sendMessageWithRender: mocks.sendMessageWithRender,
}))
vi.mock("../src/integration/handlers/rich-response/message-sender", () => ({
  sendRichMessages: vi.fn(),
}))
vi.mock("../src/integration/handlers/rich-response/action-executor", () => ({
  executeRichActions: vi.fn(),
}))
vi.mock("../src/trigger/services/handoff-executor.service", () => ({
  handoffExecutorService: { execute: vi.fn() },
}))
vi.mock("../src/integration/handlers/automated-response/default-reply", () => ({
  triggerDefaultReplyFlow: mocks.triggerDefaultReplyFlow,
}))

const { replyByAI } = await import(
  "../src/integration/handlers/automated-response/replies"
)

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
}

/** Asks for the tool first; the request with its result is refused. */
const buildModel = () => {
  let step = 0
  return new MockLanguageModelV4({
    doStream: () => {
      step += 1
      if (step > 1) {
        return Promise.reject(
          new APICallError({
            message: "Das KI-Kontingent ist für diesen Monat verbraucht.",
            url: "https://officeactor.test/api/v1/chatbot-ai/route/v1/responses",
            requestBodyValues: {},
            statusCode: 402,
            isRetryable: false,
          }),
        )
      }
      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: [
            {
              type: "tool-call",
              toolCallId: "call-1",
              toolName: "search",
              input: "{}",
            },
            {
              type: "finish",
              finishReason: { unified: "tool-calls", raw: "tool_calls" },
              usage,
            },
          ],
        }),
      })
    },
  })
}

const reply = (
  isRichResponse: boolean,
  props: { defaultReplyFlowId?: string | null } = {},
) =>
  replyByAI({
    aiAgent: {
      id: "agent-1",
      workspaceId: "ws-1",
      prompt: "Hilf Kunden.",
      isRichResponse,
      tools: ["file:1"],
      webSearchAuthorizedDomains: [],
      // A second model must not run the tool again.
      models: [
        { provider: "openai", model: "first" },
        { provider: "openai", model: "second" },
      ],
      temperature: 1,
      maxOutputTokens: 1024,
    } as unknown as AIAgentModel,
    channel: "webchat",
    contactInbox: {
      id: "ci-1",
      contactId: "contact-1",
      inboxId: "inbox-1",
      channel: "webchat",
    } as ContactInboxModel,
    conversation: {
      id: "conv-1",
      workspaceId: "ws-1",
      contactId: "contact-1",
    } as ConversationModel,
    defaultReplyFlowId: "flow-1",
    defaultReplyFrequency: "allTime",
    fileOnlyTrigger: false,
    messages: [{ role: "user", content: "Wann habt ihr offen?" }],
    triggerMessageId: "msg-1",
    ...props,
  })

describe("an AI that is refused after it used a tool", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const model = buildModel()
    mocks.model.mockReturnValue(model)
    mocks.triggerDefaultReplyFlow.mockResolvedValue("triggered")
  })

  test.each([
    true,
    false,
  ])("sends the default reply once (rich=%s)", async (isRichResponse) => {
    await expect(reply(isRichResponse)).resolves.toMatchObject({
      responded: true,
      usedFallbackText: true,
    })
    expect(mocks.search).toHaveBeenCalledOnce()
    expect(mocks.triggerDefaultReplyFlow).toHaveBeenCalledOnce()
    expect(mocks.triggerDefaultReplyFlow).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: "ws-1",
        defaultReplyFlowId: "flow-1",
        defaultReplyFrequency: "allTime",
        triggerMessageId: "msg-1",
      }),
    )
    expect(mocks.sendMessageAndWait).not.toHaveBeenCalled()
    expect(mocks.sendMessageWithRender).not.toHaveBeenCalled()
  })

  test("a rich agent's default reply stays silent within its period", async () => {
    mocks.triggerDefaultReplyFlow.mockResolvedValue("throttled")
    await expect(reply(true)).resolves.toMatchObject({ usedFallbackText: true })
    expect(mocks.search).toHaveBeenCalledOnce()
  })

  test("without a default reply a rich agent fails as upstream", async () => {
    mocks.triggerDefaultReplyFlow.mockResolvedValue("skipped")
    await expect(reply(true, { defaultReplyFlowId: null })).rejects.toThrow(
      "AI tool executed without a usable rich response",
    )
    expect(mocks.search).toHaveBeenCalledOnce()
    expect(mocks.sendMessageWithRender).not.toHaveBeenCalled()
  })
})
