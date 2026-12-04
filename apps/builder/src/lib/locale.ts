"use server"

import { cookies } from "next/headers"
import { defaultLocale, isLocale, type Locale } from "@/i18n/config"
// OfficeActor: without a chosen language, the browser's (OFFICEACTOR-CHANGES.md → Branding).
import { officeActorBrowserLocale } from "@/lib/officeactor/locale"

// In this example the locale is read from a cookie. You could alternatively
// also read it from a database, backend service, or any other source.
const COOKIE_NAME = "NEXT_LOCALE"

export async function getUserLocale() {
  // OfficeActor: the browser's language when no language was chosen.
  const officeActorLocale = await officeActorBrowserLocale(COOKIE_NAME)
  if (officeActorLocale) {
    return officeActorLocale
  }
  return (await cookies()).get(COOKIE_NAME)?.value || defaultLocale
}

export async function setUserLocale(locale: Locale) {
  // Server actions are public endpoints: re-validate at runtime.
  if (!isLocale(locale)) {
    return
  }
  ;(await cookies()).set(COOKIE_NAME, locale)
}
