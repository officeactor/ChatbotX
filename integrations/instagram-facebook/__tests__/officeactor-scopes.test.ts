import { afterEach, describe, expect, test, vi } from "vitest"
import { officeActorInstagramScopes } from "../src/officeactor/scopes"

const REFUSED = "instagram_manage_engagement"
const NEEDED = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_contents",
  "instagram_manage_comments",
  "instagram_manage_messages",
  "pages_manage_metadata",
  "pages_show_list",
  "pages_messaging",
  "pages_read_engagement",
  "business_management",
]

const callbackUrl =
  "https://app.example.test/integrations/instagram-facebook/callback"

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("OfficeActor's Instagram scopes", () => {
  // Both ways to Meta's connect dialog: the settings page and the connections.
  test("both connect dialogs leave out only the permission Meta refused", async () => {
    vi.stubEnv("OFFICEACTOR_WEB_URL", "https://officeactor.de")
    const [{ generateAuthUrl }, { integration }] = await Promise.all([
      import("../src/apis/auth"),
      import("../src/integration"),
    ])
    const urls = [
      generateAuthUrl({ clientId: "app-1", redirectUrl: callbackUrl }),
      integration.connection.authorizeUrl?.({
        credential: { clientId: "app-1", version: "v25.0" },
        callbackUrl,
        state: "state-1",
      } as never) as string,
    ]

    expect(
      urls.map((url) => new URL(url).searchParams.get("scope")?.split(",")),
    ).toEqual([NEEDED, NEEDED])
  })

  test("keeps upstream's scopes without OfficeActor", () => {
    const scopes = [...NEEDED, REFUSED]
    officeActorInstagramScopes(scopes, "")

    expect(scopes).toEqual([...NEEDED, REFUSED])
  })
})
