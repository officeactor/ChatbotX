import { afterEach, describe, expect, test, vi } from "vitest"
import { tenantHelpItemService } from "../src/enterprise/tenant-help-item/service"
import {
  isOfficeActorBrandingEnabled,
  OFFICEACTOR_BRANDING_TITLE,
} from "../src/officeactor/branding"
import {
  BRANDING_TITLE,
  ensureBrandingMenuEntry,
  moveBrandingMenuLast,
} from "../src/platform/branding"
import { resolvePlatformSettings } from "../src/platform/settings"

// OfficeActor's branding (OFFICEACTOR-CHANGES.md → Branding): with
// OFFICEACTOR_BRANDING=true ChatbotX is called "Chatbot", shows OfficeActor's
// logos and labels its "Built with" entry "Erstellt mit OfficeActor"; without
// it everything stays as upstream builds it.
const BRANDING_URL =
  "https://chatbot.officeactor.de/?ref=selfhosted&channel=webchat"
const FLOW_MENU = { type: "flow", label: "Angebot", flowId: "1" }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("isOfficeActorBrandingEnabled", () => {
  test("is on only with OFFICEACTOR_BRANDING=true", () => {
    expect(isOfficeActorBrandingEnabled()).toBe(false)
    vi.stubEnv("OFFICEACTOR_BRANDING", "1")
    expect(isOfficeActorBrandingEnabled()).toBe(false)
    vi.stubEnv("OFFICEACTOR_BRANDING", "true")
    expect(isOfficeActorBrandingEnabled()).toBe(true)
  })

  test("reads the browser's window.__ENV before process.env", () => {
    vi.stubGlobal("__ENV", { OFFICEACTOR_BRANDING: "true" })
    expect(isOfficeActorBrandingEnabled()).toBe(true)
  })
})

describe("platform settings", () => {
  test("name OfficeActor's Chatbot, logos and legal pages", async () => {
    vi.spyOn(tenantHelpItemService, "listByTenant").mockResolvedValue([])
    const upstream = await resolvePlatformSettings()
    expect(upstream.name).toBe("ChatbotX")

    vi.stubEnv("OFFICEACTOR_BRANDING", "true")
    const branded = await resolvePlatformSettings()
    expect(branded).toMatchObject({
      name: "Chatbot",
      logoLightUrl: `${upstream.appUrl}/brand/officeactor/logo.svg`,
      logoDarkUrl: `${upstream.appUrl}/brand/officeactor/logo.svg`,
      faviconUrl: `${upstream.appUrl}/brand/officeactor/mark.svg`,
      policyUrl: "https://officeactor.de/datenschutz",
      termsOfServiceUrl: "https://officeactor.de/agb",
    })
    expect({
      ...branded,
      name: "",
      logoLightUrl: "",
      logoDarkUrl: "",
      faviconUrl: "",
      policyUrl: "",
      termsOfServiceUrl: "",
    }).toEqual({
      ...upstream,
      name: "",
      logoLightUrl: "",
      logoDarkUrl: "",
      faviconUrl: "",
      policyUrl: "",
      termsOfServiceUrl: "",
    })
  })
})

describe("the persistent menus' branding entry", () => {
  const upstreamEntry = {
    label: BRANDING_TITLE,
    type: "url",
    url: BRANDING_URL,
  }

  test("stays upstream's without the branding", () => {
    expect(
      ensureBrandingMenuEntry([FLOW_MENU], {
        label: BRANDING_TITLE,
        url: BRANDING_URL,
      }),
    ).toEqual([FLOW_MENU, upstreamEntry])
    expect(
      moveBrandingMenuLast([upstreamEntry, FLOW_MENU], BRANDING_URL),
    ).toEqual([FLOW_MENU, upstreamEntry])
  })

  test("reads Erstellt mit OfficeActor and keeps its link", () => {
    vi.stubEnv("OFFICEACTOR_BRANDING", "true")
    const officeActorEntry = {
      ...upstreamEntry,
      label: OFFICEACTOR_BRANDING_TITLE,
    }

    expect(
      ensureBrandingMenuEntry([FLOW_MENU], {
        label: BRANDING_TITLE,
        url: BRANDING_URL,
      }),
    ).toEqual([FLOW_MENU, officeActorEntry])
    // A stored entry is renamed in place, not added a second time.
    expect(
      ensureBrandingMenuEntry([upstreamEntry, FLOW_MENU], {
        label: BRANDING_TITLE,
        url: BRANDING_URL,
      }),
    ).toEqual([officeActorEntry, FLOW_MENU])
    // Everything sent to Meta: renamed and last.
    expect(
      moveBrandingMenuLast([upstreamEntry, FLOW_MENU], BRANDING_URL),
    ).toEqual([FLOW_MENU, officeActorEntry])
    expect(moveBrandingMenuLast([FLOW_MENU], BRANDING_URL)).toEqual([FLOW_MENU])
  })
})
