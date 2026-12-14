import { afterEach, describe, expect, test, vi } from "vitest"

const SPREADSHEETS = "https://www.googleapis.com/auth/spreadsheets"
const DRIVE_FILE = "https://www.googleapis.com/auth/drive.file"

const loadIntegration = async (webUrl: string) => {
  vi.resetModules()
  vi.stubEnv("OFFICEACTOR_WEB_URL", webUrl)
  const [{ generateAuthUrl }, { integration }] = await Promise.all([
    import("../src/client"),
    import("../src/integration"),
  ])
  return { generateAuthUrl, integration }
}

const credential = {
  clientId: "client-1",
  clientSecret: "secret-1",
  redirectUrl: "https://app.example.test/callback",
}

// Both ways to Google's consent screen: the settings page and the connections.
const requestedScopes = async (webUrl: string) => {
  const { generateAuthUrl, integration } = await loadIntegration(webUrl)
  const urls = [
    generateAuthUrl(credential),
    integration.connection.authorizeUrl?.({
      credential,
      callbackUrl: credential.redirectUrl,
      state: "state-1",
    } as never) as string,
  ]
  return urls.map((url) => new URL(url).searchParams.get("scope")?.split(" "))
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("OfficeActor's Google Sheets scopes", () => {
  test("asks only for the files chosen in Google's picker", async () => {
    const expected = [DRIVE_FILE, "openid", "email"]

    expect(await requestedScopes("https://officeactor.de")).toEqual([
      expected,
      expected,
    ])
  })

  test("keeps upstream's scopes without OfficeActor", async () => {
    const expected = [SPREADSHEETS, "openid", "email"]

    expect(await requestedScopes("")).toEqual([expected, expected])
  })
})
