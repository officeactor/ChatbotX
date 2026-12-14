import "server-only"

import { SdkException } from "@chatbotx.io/sdk"
import { getUserLocale } from "@/lib/locale"
import { googleSheetTexts } from "./google-sheet-texts"

/** Google answers 404 (or 403) for a file the app was never given. */
const NO_ACCESS = new Set([403, 404])

/** Google's answer when the Drive box on its consent page stayed unticked. */
const MISSING_CONSENT = /insufficient authentication scopes/i

const googleError = (error: unknown): Error | undefined => {
  const origin = error instanceof SdkException ? error.originError : error
  return origin instanceof Error ? origin : undefined
}

const googleStatus = (error: Error | undefined): number | undefined => {
  const { status, response } = (error ?? {}) as {
    status?: unknown
    response?: { status?: unknown }
  }
  return [response?.status, status].find((value) => typeof value === "number")
}

/**
 * OfficeActor: with `drive.file` Google opens only spreadsheets chosen in its
 * picker. Returns what to do about one it refused, in the user's language, or
 * nothing for other errors and without OfficeActor, where upstream's message
 * fits.
 */
export const officeActorSheetAccessMessage = async (
  error: unknown,
): Promise<string | undefined> => {
  const origin = googleError(error)
  const status = googleStatus(origin)
  if (
    !process.env.OFFICEACTOR_WEB_URL?.trim() ||
    status === undefined ||
    !NO_ACCESS.has(status)
  ) {
    return
  }
  const texts = googleSheetTexts(await getUserLocale())
  // Choosing the spreadsheet again would not help: the stored token lacks the
  // scope until somebody connects once more and ticks the box.
  return MISSING_CONSENT.test(origin?.message ?? "")
    ? texts.missingConsent
    : texts.noAccess
}
