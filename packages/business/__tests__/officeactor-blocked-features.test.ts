import { db } from "@chatbotx.io/database/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  assertOfficeActorAllows,
  isOfficeActorLoginEnabled,
} from "../src/officeactor/blocked-features"
import { userService } from "../src/user/service"

// With the login via OfficeActor, ChatbotX's account deletion and invitations
// are refused (OFFICEACTOR-CHANGES.md); the invitations are covered in
// officeactor-invitations.test.ts.
const LOGIN = {
  OFFICEACTOR_WEB_URL: "https://officeactor.de",
  OFFICEACTOR_API_URL: "https://officeactor.de",
  OFFICEACTOR_OAUTH_CLIENT_ID: "chatbotx",
  OFFICEACTOR_OAUTH_CLIENT_SECRET: "s".repeat(32),
}

const stubLogin = () => {
  for (const [name, value] of Object.entries(LOGIN)) {
    vi.stubEnv(name, value)
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("assertOfficeActorAllows", () => {
  test("refuses both features with 403 while the login is on", () => {
    stubLogin()
    for (const feature of ["accountDeletion", "invitations"] as const) {
      expect(() => assertOfficeActorAllows(feature)).toThrow(
        expect.objectContaining({
          code: "officeActorManaged",
          httpStatusCode: 403,
        }),
      )
    }
  })

  test("allows both without a complete login, as upstream does", () => {
    expect(isOfficeActorLoginEnabled()).toBe(false)
    for (const [name, value] of [
      ["OFFICEACTOR_OAUTH_CLIENT_SECRET", "short"],
      ["OFFICEACTOR_OAUTH_CLIENT_ID", " "],
      ["OFFICEACTOR_WEB_URL", "not a url"],
      ["OFFICEACTOR_API_URL", "ftp://officeactor.de"],
    ]) {
      stubLogin()
      vi.stubEnv(name, value)
      expect(isOfficeActorLoginEnabled(), name).toBe(false)
      expect(() => assertOfficeActorAllows("accountDeletion")).not.toThrow()
    }
  })
})

describe("userService.requestAccountDeletion with the login via OfficeActor", () => {
  beforeEach(stubLogin)

  test("refuses before it touches the database", async () => {
    const transaction = vi.spyOn(db, "transaction")
    await expect(
      userService.requestAccountDeletion({
        actor: { userId: "user-1" },
        userId: "user-1",
      }),
    ).rejects.toMatchObject({ code: "officeActorManaged" })
    expect(transaction).not.toHaveBeenCalled()
  })
})
