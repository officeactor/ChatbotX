import { facebookAdsGraphClient } from "../lib/http-client"
import { facebookAdsLogger } from "../logger"
import { META_STATUS } from "../messaging-ads/constants"
import type { CreateAdInput } from "../messaging-ads/types"

/** Longest part of Meta's answer that goes into the log. */
const MAX_LOGGED_ANSWER = 500

/** Whether Meta's answer to a create call carries the new object's id. */
export function officeActorHasId(answer: unknown): boolean {
  if (typeof answer !== "object" || answer === null) {
    return false
  }
  const id = (answer as { id?: unknown }).id
  return typeof id === "string" && id.trim().length > 0
}

/**
 * `POST /act_{adAccount}/ads` once more, with the same fields as form fields.
 *
 * Meta answered the JSON request for a Click-to-Message ad without an id and
 * created nothing (2026-12-09), while the same fields as plain parameters
 * (Graph API Explorer) created the ad. Meta's docs send every write as form
 * fields (`curl -F`), so this sends the ad that way. The access token travels
 * in the body, never in the URL. Meta's first answer is logged without the
 * token, so the reason stays visible.
 */
export function officeActorCreateAdAsForm(
  input: CreateAdInput & { version: string },
  jsonAnswer: unknown,
): Promise<unknown> {
  const endpoint = `${input.version}/${input.adAccountId}/ads`
  facebookAdsLogger.warn(
    {
      endpoint,
      answer: JSON.stringify(jsonAnswer ?? null).slice(0, MAX_LOGGED_ANSWER),
    },
    "Meta answered the JSON ad request without an id; sending it as form fields",
  )

  const form = new FormData()
  form.append("access_token", input.accessToken)
  form.append("name", input.name)
  form.append("adset_id", input.adSetId)
  form.append("creative", JSON.stringify({ creative_id: input.creativeId }))
  form.append("status", META_STATUS.paused)

  return facebookAdsGraphClient.postForm<unknown>(endpoint, { body: form })
}
