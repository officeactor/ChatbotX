// @vitest-environment node

import { NextRequest } from "next/server"
import { afterEach, describe, expect, test, vi } from "vitest"
import de from "../messages/de.json"
import en from "../messages/en.json"
import {
  officeActorWebchatDefaults,
  pushOfficeActorBranding,
} from "../src/lib/officeactor/branding"
import { pickBrowserLocale } from "../src/lib/officeactor/locale"
import { renameChatbotX } from "../src/lib/officeactor/messages"
import { officeActorMetadata } from "../src/lib/officeactor/metadata"
import { officeActorProxy } from "../src/lib/officeactor/proxy"

vi.mock("server-only", () => ({}))

// OfficeActor's branding in the builder (OFFICEACTOR-CHANGES.md → Branding),
// on with OFFICEACTOR_BRANDING=true, upstream's look without it.
const brand = () => vi.stubEnv("OFFICEACTOR_BRANDING", "true")

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("renameChatbotX", () => {
  const copies = () => ({ de: structuredClone(de), en: structuredClone(en) })

  test("calls ChatbotX Chatbot in every message", () => {
    brand()
    const messages = copies()
    renameChatbotX(messages)
    expect(JSON.stringify(messages)).not.toContain("ChatbotX")
    expect(messages.de.deleteAccountPage.title).toBe(
      "Löschen Sie Ihr Chatbot-Konto",
    )
  })

  test("leaves the messages alone without the branding", () => {
    const messages = copies()
    renameChatbotX(messages)
    expect(messages).toEqual({ de, en })
  })
})

describe("officeActorMetadata", () => {
  test("names OfficeActor's icons and manifest", () => {
    expect(officeActorMetadata()).toEqual({})
    brand()
    expect(officeActorMetadata()).toMatchObject({
      manifest: "/brand/officeactor/site.webmanifest",
      icons: [
        { rel: "icon", url: "/brand/officeactor/favicon.ico" },
        { rel: "icon", url: "/brand/officeactor/favicon.svg" },
        {
          rel: "apple-touch-icon",
          url: "/brand/officeactor/apple-touch-icon.png",
        },
      ],
    })
  })
})

describe("pickBrowserLocale", () => {
  test("takes the first language the builder speaks", () => {
    expect(pickBrowserLocale("de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7")).toBe("de")
    expect(pickBrowserLocale("en-GB,en;q=0.9,de;q=0.8")).toBe("en")
    expect(pickBrowserLocale("en;q=0.5,de-AT;q=0.9")).toBe("de")
    expect(pickBrowserLocale("pt")).toBe("pt-BR")
    expect(pickBrowserLocale("pt-PT")).toBe("pt-PT")
    expect(pickBrowserLocale("tlh,fr-CH;q=0.4")).toBe("fr")
  })

  test("leaves the choice to upstream without a language it speaks", () => {
    expect(pickBrowserLocale(null)).toBeUndefined()
    expect(pickBrowserLocale("")).toBeUndefined()
    expect(pickBrowserLocale("*")).toBeUndefined()
    expect(pickBrowserLocale("tlh,de;q=0")).toBeUndefined()
  })
})

describe("officeActorWebchatDefaults", () => {
  test("starts new webchats in OfficeActor's pink", () => {
    expect(officeActorWebchatDefaults()).toEqual({})
    brand()
    expect(officeActorWebchatDefaults()).toEqual({ brandColor: "#e91e63" })
  })
})

describe("the link of Erstellt mit OfficeActor", () => {
  const visit = (path: string) =>
    officeActorProxy(new NextRequest(`http://localhost:3123${path}`))

  test("leads to OfficeActor's website", () => {
    brand()
    for (const path of [
      "/?ref=selfhosted&channel=webchat",
      "/?ref=cloud&channel=messenger",
    ]) {
      const response = visit(path)
      expect(response?.status).toBe(307)
      expect(response?.headers.get("location")).toBe("https://officeactor.de/")
    }
    expect(visit("/?ref=selfhosted")).toBeUndefined()
    expect(visit("/space?ref=selfhosted&channel=webchat")).toBeUndefined()
  })

  test("is upstream's without the branding", () => {
    expect(visit("/?ref=selfhosted&channel=webchat")).toBeUndefined()
  })
})

describe("pushOfficeActorBranding", () => {
  test("writes OfficeActor's label to Meta, then stores it", async () => {
    const calls: string[] = []
    const runChannelHandler = vi.fn(() => {
      calls.push("meta")
      return Promise.resolve()
    })
    const persist = vi.fn(() => {
      calls.push("store")
      return Promise.resolve()
    })
    const url =
      "https://chatbot.officeactor.de/?ref=selfhosted&channel=messenger"

    await pushOfficeActorBranding({
      integration: { runChannelHandler },
      ctx: { page: "1" },
      url,
      persist,
    })

    expect(runChannelHandler).toHaveBeenCalledWith("bot", "addBranding", {
      ctx: { page: "1" },
      title: "Erstellt mit OfficeActor",
      url,
    })
    expect(persist).toHaveBeenCalledWith({
      label: "Erstellt mit OfficeActor",
      type: "url",
      url,
    })
    expect(calls).toEqual(["meta", "store"])
  })
})
