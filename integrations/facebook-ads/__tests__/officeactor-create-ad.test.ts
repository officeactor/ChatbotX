import { HttpResponse, http, server } from "@chatbotx.io/vitest-config/msw"
import { describe, expect, test } from "vitest"
import { createAd } from "../src/apis/ads"
import { DEFAULT_API_VERSION } from "../src/constants"

const URL = `https://graph.facebook.com/${DEFAULT_API_VERSION}/act_9/ads`
const INPUT = {
  accessToken: "ADS_TOKEN",
  adAccountId: "act_9",
  name: "Ad [cbx:op_1]",
  adSetId: "adset_1",
  creativeId: "creative_1",
}

/** Answers the JSON request with `jsonAnswer`, a form request with `formAnswer`. */
function answer(
  jsonAnswer: Record<string, string | boolean>,
  formAnswer: Record<string, string | boolean>,
) {
  const requests: { kind: "json" | "form"; fields: Record<string, unknown> }[] =
    []
  server.use(
    http.post(URL, async ({ request }) => {
      if (request.headers.get("content-type")?.includes("application/json")) {
        requests.push({
          kind: "json",
          fields: (await request.json()) as Record<string, unknown>,
        })
        return HttpResponse.json(jsonAnswer)
      }
      const form = await request.formData()
      requests.push({ kind: "form", fields: Object.fromEntries(form) })
      return HttpResponse.json(formAnswer)
    }),
  )
  return requests
}

describe("OfficeActor: createAd as form fields", () => {
  test("sends the ad as form fields when Meta answers the JSON request without an id", async () => {
    const requests = answer({}, { id: "ad_2" })

    const result = await createAd(INPUT)

    expect(result.id).toBe("ad_2")
    expect(requests.map((r) => r.kind)).toEqual(["json", "form"])
    expect(requests[1]?.fields).toEqual({
      access_token: "ADS_TOKEN",
      name: "Ad [cbx:op_1]",
      adset_id: "adset_1",
      creative: JSON.stringify({ creative_id: "creative_1" }),
      status: "PAUSED",
    })
  })

  test("keeps the JSON request alone when Meta answers it with an id", async () => {
    const requests = answer({ id: "ad_1" }, { id: "never" })

    const result = await createAd(INPUT)

    expect(result.id).toBe("ad_1")
    expect(requests.map((r) => r.kind)).toEqual(["json"])
  })

  test("still fails when neither answer carries an id", async () => {
    answer({}, { success: true })

    await expect(createAd(INPUT)).rejects.toThrow()
  })
})
