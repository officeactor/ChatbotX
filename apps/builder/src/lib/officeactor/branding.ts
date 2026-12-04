import { clientEnv } from "@/lib/client-env"

// OfficeActor's look in the builder (OFFICEACTOR-CHANGES.md → Branding).
// OFFICEACTOR_BRANDING is read from window.__ENV in the browser (the
// PublicEnvScript hook adds it) and from process.env on the server, so this
// file is safe in client components.
export const isOfficeActorBrandingEnabled = (): boolean =>
  clientEnv("OFFICEACTOR_BRANDING")?.trim() === "true"

/** OfficeActor calls ChatbotX "Chatbot" (CHATBOTX.md → Decisions). */
export const OFFICEACTOR_PRODUCT_NAME = "Chatbot"

/**
 * Replaces "⚡ Built with chatbotx.io". The same text is in
 * packages/business/src/officeactor/branding.ts and
 * packages/mail/src/officeactor/branding.ts.
 */
export const OFFICEACTOR_BRANDING_TITLE = "Erstellt mit OfficeActor"

/** Where "Erstellt mit OfficeActor" leads (proxy.ts redirects the entry's link). */
export const OFFICEACTOR_WEBSITE = "https://officeactor.de"

/** OfficeActor's pink, the color new webchats start with. */
export const OFFICEACTOR_BRAND_COLOR = "#e91e63"

/** Spread into the new-webchat form's defaults after upstream's brandColor. */
export const officeActorWebchatDefaults = (): { brandColor?: string } =>
  isOfficeActorBrandingEnabled() ? { brandColor: OFFICEACTOR_BRAND_COLOR } : {}

type BrandingEntry = { label: string; type: "url"; url: string }

/**
 * Upstream's Messenger and Instagram connect follow-up with OfficeActor's
 * label: writes the entry to the page's menu at Meta, then stores it.
 */
export const pushOfficeActorBranding = async <TContext>(props: {
  integration: {
    runChannelHandler(
      group: "bot",
      name: "addBranding",
      handlerProps: { ctx: TContext; title: string; url: string },
    ): Promise<void>
  }
  ctx: TContext
  url: string
  persist?: (entry: BrandingEntry) => Promise<void>
}): Promise<void> => {
  await props.integration.runChannelHandler("bot", "addBranding", {
    ctx: props.ctx,
    title: OFFICEACTOR_BRANDING_TITLE,
    url: props.url,
  })
  await props.persist?.({
    label: OFFICEACTOR_BRANDING_TITLE,
    type: "url",
    url: props.url,
  })
}
