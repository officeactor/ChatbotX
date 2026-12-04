import "server-only"

import { cookies, headers } from "next/headers"
import { type Locale, locales } from "@/i18n/config"
import { isOfficeActorBrandingEnabled } from "./branding"

type Preference = { tag: string; quality: number; position: number }

const parseAcceptLanguage = (header: string): Preference[] =>
  header
    .split(",")
    .map((part, position) => {
      const [tag = "", ...parameters] = part.trim().split(";")
      const q = parameters
        .map((parameter) => parameter.trim())
        .find((parameter) => parameter.startsWith("q="))
      const quality = q ? Number.parseFloat(q.slice(2)) : 1
      return {
        tag: tag.trim().toLowerCase(),
        quality: Number.isNaN(quality) ? 0 : quality,
        position,
      }
    })
    .filter(({ tag, quality }) => tag && tag !== "*" && quality > 0)
    .sort((a, b) => b.quality - a.quality || a.position - b.position)

const matchLocale = (tag: string): Locale | undefined => {
  const exact = locales.find((locale) => locale.toLowerCase() === tag)
  if (exact) {
    return exact
  }
  const language = tag.split("-")[0]
  return (
    locales.find((locale) => locale.toLowerCase() === language) ??
    locales.find((locale) => locale.toLowerCase().startsWith(`${language}-`))
  )
}

/**
 * The first language of an Accept-Language header that the builder speaks,
 * e.g. "de" for "de-DE,de;q=0.9,en;q=0.8" and "pt-BR" for "pt".
 */
export const pickBrowserLocale = (
  acceptLanguage: string | null | undefined,
): Locale | undefined => {
  for (const { tag } of parseAcceptLanguage(acceptLanguage ?? "")) {
    const locale = matchLocale(tag)
    if (locale) {
      return locale
    }
  }
  return
}

/**
 * Without a language chosen in ChatbotX (its cookie), OfficeActor's users and
 * webchat visitors get their browser's language. A webchat embedded on a
 * business's website never receives the cookie. Undefined leaves the choice
 * to upstream: the cookie, otherwise English.
 */
export const officeActorBrowserLocale = async (
  cookieName: string,
): Promise<Locale | undefined> => {
  if (!isOfficeActorBrandingEnabled()) {
    return
  }
  if ((await cookies()).get(cookieName)?.value) {
    return
  }
  return pickBrowserLocale((await headers()).get("accept-language"))
}
