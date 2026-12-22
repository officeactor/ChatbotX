import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// OfficeActor's login (OFFICEACTOR-CHANGES.md); the full flow runs against the
// real ChatbotX in OfficeActor's scripts/tests/chatbotxLogin.integration.test.js.
vi.mock("@chatbotx.io/business/user", () => ({
  officeActorLoginChecks: {
    isDeactivatedUser: vi.fn(),
    readSessionVersion: vi.fn(),
  },
}))

const { readOfficeActorLoginConfig } = await import("../src/officeactor/login")
const { officeActorPlugin } = await import("../src/officeactor/plugin")

const LOGIN = {
  OFFICEACTOR_WEB_URL: "http://localhost:4200/ignored",
  OFFICEACTOR_API_URL: "http://localhost:3000",
  OFFICEACTOR_OAUTH_CLIENT_ID: " chatbotx-local ",
  OFFICEACTOR_OAUTH_CLIENT_SECRET: "s".repeat(32),
}

type Hook = {
  matcher: (context: { path?: string; params?: unknown }) => boolean
}

const matches = (hooks: Hook[], path: string, params?: unknown) =>
  hooks.some((hook) => hook.matcher({ path, params }))

describe("login via OfficeActor", () => {
  beforeEach(() => {
    for (const [name, value] of Object.entries(LOGIN)) {
      vi.stubEnv(name, value)
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("needs all four variables and a secret of 32 characters", () => {
    expect(readOfficeActorLoginConfig()).toEqual({
      webOrigin: "http://localhost:4200",
      apiOrigin: "http://localhost:3000",
      clientId: "chatbotx-local",
      clientSecret: "s".repeat(32),
    })
    for (const [name, value] of [
      ["OFFICEACTOR_OAUTH_CLIENT_SECRET", "s".repeat(31)],
      ["OFFICEACTOR_OAUTH_CLIENT_ID", " "],
      ["OFFICEACTOR_WEB_URL", "localhost:4200"],
      ["OFFICEACTOR_API_URL", "ftp://localhost"],
    ]) {
      vi.stubEnv(name, value)
      expect(readOfficeActorLoginConfig(), name).toBeNull()
      vi.stubEnv(name, LOGIN[name as keyof typeof LOGIN])
    }
  })

  test("refuses every other way into an account, but not the webchat's guests", () => {
    const before = officeActorPlugin().hooks.before as Hook[]
    for (const path of [
      "/sign-in/email",
      "/sign-up/email",
      "/sign-in/magic-link",
      "/magic-link/verify",
      "/request-password-reset",
      "/reset-password/:token",
      "/sign-in/social",
      "/mobile/token",
    ]) {
      expect(matches(before, path), path).toBe(true)
    }
    expect(matches(before, "/callback/:id", { id: "oidc" })).toBe(true)
    expect(matches(before, "/callback/:id", { id: "officeactor" })).toBe(false)
    for (const path of [
      "/sign-in/anonymous",
      "/get-session",
      "/sign-out",
      "/officeactor/sign-in",
    ]) {
      expect(matches(before, path), path).toBe(false)
    }
  })

  test("continues signing out to OfficeActor's logout", () => {
    const after = officeActorPlugin().hooks.after as Hook[]
    expect(matches(after, "/sign-out")).toBe(true)
  })

  test("changes nothing about signing in without OfficeActor's variables", () => {
    vi.stubEnv("OFFICEACTOR_OAUTH_CLIENT_SECRET", "")
    const plugin = officeActorPlugin()
    expect(matches(plugin.hooks.before as Hook[], "/sign-in/email")).toBe(false)
    expect(matches(plugin.hooks.after as Hook[], "/sign-out")).toBe(false)
  })
})
