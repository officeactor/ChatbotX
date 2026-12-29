import { TikTok } from "tca-js"
import { describe, expect, test } from "vitest"
import { createTiktokClient } from "../src/lib/client"
import { officeActorMessageHosts } from "../src/officeactor/message-hosts"

// The real library with a stand-in for TikTok: only the addresses count.
const askFrom = async (idc: string) => {
  const asked: string[] = []
  class Client extends TikTok {}
  officeActorMessageHosts(Client)
  const api = await new Client({
    fetch: (url) => {
      asked.push(new URL(String(url)).host)
      return Promise.resolve(
        String(url).includes("/account/info/")
          ? Response.json({ message: "success", data: { user_id_str: "1" } })
          : new Response('{"wid":"2"}', {
              headers: { "content-type": "application/json" },
            }),
      )
    },
  }).login({ cookies: { sessionid: "s", ttwid: "t", "store-idc": idc } })
  asked.length = 0
  // The stand-in's answer is no protobuf, so the call itself fails.
  await api.getConversations().catch(() => undefined)
  return [...asked, new URL(api.listener.url()).host]
}

describe("OfficeActor's message servers for TikTok accounts", () => {
  test("a German account uses TikTok's general servers", async () => {
    expect(await askFrom("US-EastRed")).toEqual([
      "im-api.tiktok.com",
      "im-ws.tiktok.com",
    ])
  })

  test("an account kept in Singapore stays on upstream's servers", async () => {
    expect(await askFrom("alisg")).toEqual([
      "im-api-sg.tiktok.com",
      "im-ws-sg.tiktok.com",
    ])
  })

  test("the client of the integration carries the hook", () => {
    expect(createTiktokClient().login.toString()).toContain(
      "useGeneralMessageHosts",
    )
  })
})
