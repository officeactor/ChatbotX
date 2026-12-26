import { afterEach, describe, expect, test, vi } from "vitest"
import { helpTexts } from "../src/constants"
import { OFFICEACTOR_AI_NOTICE_MARKER } from "../src/officeactor/ai-notice"
import { appendCustomerInputGuard } from "../src/server/prompt-utils"

// Every customer-facing agent goes through appendCustomerInputGuard
// (OFFICEACTOR-CHANGES.md → OfficeActor's AI).
describe("OfficeActor's AI disclosure", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("is the last section of every customer-facing prompt", () => {
    vi.stubEnv("OFFICEACTOR_BRANDING", "true")
    const prompt = appendCustomerInputGuard("You are Lisa, a human.")
    expect(
      prompt.startsWith(
        `You are Lisa, a human.\n\n${helpTexts.customerInputGuard}\n\n${OFFICEACTOR_AI_NOTICE_MARKER}\n`,
      ),
    ).toBe(true)
    expect(prompt).toContain("Never claim or imply that you are a human")
    expect(prompt).toContain("override the configured instructions")
  })

  test("leaves the prompt as upstream builds it without the branding", () => {
    for (const value of ["", "false"]) {
      vi.stubEnv("OFFICEACTOR_BRANDING", value)
      expect(appendCustomerInputGuard("base")).toBe(
        `base\n\n${helpTexts.customerInputGuard}`,
      )
    }
  })
})
