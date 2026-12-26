import { afterEach, describe, expect, test, vi } from "vitest"
import { appendOfficeActorAiNotice as appendInAiPackage } from "../../../packages/ai/src/officeactor/ai-notice"
import { buildGenerateOnlyGuardedSystemPrompt } from "../src/integration/handlers/automated-response/replies"
import {
  appendOfficeActorAiNotice,
  appendOfficeActorTextOnlyLine,
  OFFICEACTOR_AI_NOTICE_MARKER,
} from "../src/lib/officeactor/ai-notice"

// Replies to comments (OFFICEACTOR-CHANGES.md → OfficeActor's AI).
describe("OfficeActor's AI disclosure in replies to comments", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("has the same text as in the ai package", () => {
    expect(appendOfficeActorAiNotice("base")).toBe(appendInAiPackage("base"))
  })

  test("follows upstream's policy, and only with the branding", () => {
    vi.stubEnv("OFFICEACTOR_BRANDING", "")
    const upstream = buildGenerateOnlyGuardedSystemPrompt("Base prompt")
    expect(upstream).not.toContain(OFFICEACTOR_AI_NOTICE_MARKER)
    vi.stubEnv("OFFICEACTOR_BRANDING", "true")
    expect(buildGenerateOnlyGuardedSystemPrompt("Base prompt")).toBe(
      appendOfficeActorTextOnlyLine(appendOfficeActorAiNotice(upstream)),
    )
  })
})
