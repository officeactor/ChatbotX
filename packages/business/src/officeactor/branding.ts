import type { TenantSettings } from "../platform/settings"

// OfficeActor's look (OFFICEACTOR-CHANGES.md → Branding). OFFICEACTOR_BRANDING
// turns it on in the builder, the worker and the browser; without it ChatbotX
// keeps its own name, logos and "Built with" entry. The builder's client
// bundle reaches this file through platform/branding.ts, so it stays
// browser-safe: in the browser the switch comes from window.__ENV, which the
// builder's PublicEnvScript fills at request time.
type RuntimeEnv = { __ENV?: Record<string, string | undefined> }

export const isOfficeActorBrandingEnabled = (): boolean => {
  const value =
    (globalThis as RuntimeEnv).__ENV?.OFFICEACTOR_BRANDING ??
    (typeof process === "undefined"
      ? undefined
      : process.env.OFFICEACTOR_BRANDING)
  return value?.trim() === "true"
}

/** OfficeActor calls ChatbotX "Chatbot" (CHATBOTX.md → Decisions). */
export const OFFICEACTOR_PRODUCT_NAME = "Chatbot"

/**
 * Replaces "⚡ Built with chatbotx.io". The same text is in
 * packages/mail/src/officeactor/branding.ts and
 * apps/builder/src/lib/officeactor/branding.ts.
 */
export const OFFICEACTOR_BRANDING_TITLE = "Erstellt mit OfficeActor"

const OFFICEACTOR_WEBSITE = "https://officeactor.de"

type OfficeActorBrandSettings = Partial<
  Pick<
    TenantSettings,
    | "name"
    | "logoLightUrl"
    | "logoDarkUrl"
    | "faviconUrl"
    | "policyUrl"
    | "termsOfServiceUrl"
  >
>

/**
 * OfficeActor's name, logos, icon and legal pages in place of ChatbotX's
 * defaults. Nothing while the branding is off.
 */
export const officeActorBrandDefaults = (
  appUrl: string,
): OfficeActorBrandSettings => {
  if (!isOfficeActorBrandingEnabled()) {
    return {}
  }
  return {
    name: OFFICEACTOR_PRODUCT_NAME,
    logoLightUrl: `${appUrl}/brand/officeactor/logo.svg`,
    logoDarkUrl: `${appUrl}/brand/officeactor/logo.svg`,
    faviconUrl: `${appUrl}/brand/officeactor/mark.svg`,
    policyUrl: `${OFFICEACTOR_WEBSITE}/datenschutz`,
    termsOfServiceUrl: `${OFFICEACTOR_WEBSITE}/agb`,
  }
}

type BrandableMenuItem = { type: string; url?: string }
type OfficeActorBrandingEntry = { label: string; type: "url"; url: string }

// Upstream finds its "Built with" entry by the link, never by the label; the
// link stays as it is (the builder's proxy leads it to OfficeActor's website),
// only the label changes.
const isBrandingEntry = (menu: BrandableMenuItem, brandingUrl: string) =>
  menu.type === "url" && menu.url === brandingUrl

const withOfficeActorLabel = <T extends BrandableMenuItem>(
  menus: readonly T[],
  brandingUrl: string,
): T[] =>
  menus.map((menu) =>
    isBrandingEntry(menu, brandingUrl)
      ? { ...menu, label: OFFICEACTOR_BRANDING_TITLE }
      : menu,
  )

/**
 * `ensureBrandingMenuEntry` with OfficeActor's label: an existing entry is
 * renamed, a missing one appended.
 */
export const ensureOfficeActorBrandingEntry = <T extends BrandableMenuItem>(
  menus: readonly T[],
  brandingUrl: string,
): (T | OfficeActorBrandingEntry)[] => {
  const renamed = withOfficeActorLabel(menus, brandingUrl)
  if (renamed.some((menu) => isBrandingEntry(menu, brandingUrl))) {
    return renamed
  }
  return [
    ...renamed,
    { label: OFFICEACTOR_BRANDING_TITLE, type: "url", url: brandingUrl },
  ]
}

/** `moveBrandingMenuLast` with OfficeActor's label. */
export const moveOfficeActorBrandingLast = <T extends BrandableMenuItem>(
  menus: readonly T[],
  brandingUrl: string,
): T[] => {
  const renamed = withOfficeActorLabel(menus, brandingUrl)
  const brandingIndex = renamed.findIndex((menu) =>
    isBrandingEntry(menu, brandingUrl),
  )
  if (brandingIndex !== -1) {
    renamed.push(...renamed.splice(brandingIndex, 1))
  }
  return renamed
}
