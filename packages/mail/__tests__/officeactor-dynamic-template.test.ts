import { afterEach, describe, expect, test, vi } from "vitest"
import { renderDynamicEmailHtml } from "../src/dynamic-email"
import { buildMjmlTemplate } from "../src/emails/dynamic-template"

// OfficeActor's flow emails (OFFICEACTOR-CHANGES.md → Branding) end with
// "Erstellt mit OfficeActor" instead of "⚡ Built with chatbotx.io". The rest
// of packages/mail/src/officeactor/branding.ts copies upstream's template, so
// these tests fail when a release changes it.
const PROPS = {
  brandName: "Chatbot",
  subject: "Willkommen",
  preheader: "Schön, dass du da bist",
  elements: [
    { type: "heading" as const, text: "Hallo" },
    { type: "text" as const, text: "Danke für deine Nachricht." },
    { type: "button" as const, label: "Zum Shop", url: "https://example.com" },
  ],
}
const UPSTREAM_FOOTER = "⚡ Built with chatbotx.io"
const OFFICEACTOR_FOOTER =
  '<a href="https://officeactor.de" style="color: #888888; text-decoration: none;">Erstellt mit OfficeActor</a>'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("buildMjmlTemplate", () => {
  test("keeps upstream's footer without the branding", () => {
    expect(buildMjmlTemplate(PROPS)).toContain(UPSTREAM_FOOTER)
  })

  test("differs from upstream only in the footer", () => {
    const upstream = buildMjmlTemplate(PROPS)
    vi.stubEnv("OFFICEACTOR_BRANDING", "true")
    const officeActor = buildMjmlTemplate(PROPS)

    expect(officeActor).not.toContain("chatbotx")
    expect(officeActor).toContain(OFFICEACTOR_FOOTER)
    expect(officeActor.replace(OFFICEACTOR_FOOTER, UPSTREAM_FOOTER)).toBe(
      upstream,
    )
  })

  test("renders to HTML with the link to OfficeActor", async () => {
    vi.stubEnv("OFFICEACTOR_BRANDING", "true")
    const html = await renderDynamicEmailHtml(PROPS)
    expect(html).toContain('href="https://officeactor.de"')
    expect(html).toContain("Erstellt mit OfficeActor")
    expect(html).not.toContain("Built with")
  })
})
