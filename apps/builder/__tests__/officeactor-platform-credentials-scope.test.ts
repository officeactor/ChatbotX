// @vitest-environment node
import type { UserModel } from "@chatbotx.io/database/types"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { resolveCredentialScopedUserId } from "../src/features/platform-credentials/scope"

// Self-hosted, both scopes write the platform-wide developer apps every
// workspace uses (OFFICEACTOR-CHANGES.md → Platform credentials), so a
// signed-in user who is no platform admin may write neither.
const { canUseOwnCredentialsSpy, isCloudSpy, isSuperAdminSpy } = vi.hoisted(
  () => ({
    canUseOwnCredentialsSpy: vi.fn(),
    isCloudSpy: vi.fn(),
    isSuperAdminSpy: vi.fn(),
  }),
)

vi.mock("@chatbotx.io/business", () => ({
  canUseOwnCredentials: canUseOwnCredentialsSpy,
  isSuperAdmin: isSuperAdminSpy,
}))
vi.mock("@/env", () => ({ isCloud: isCloudSpy }))

const asUser = (id: string) => ({ id }) as UserModel

describe("resolveCredentialScopedUserId, self-hosted", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isCloudSpy.mockReturnValue(false)
  })

  test.each([
    "user",
    "platform",
  ] as const)("refuses the %s scope to a user who is no platform admin", async (scope) => {
    isSuperAdminSpy.mockResolvedValue(false)

    await expect(
      resolveCredentialScopedUserId(asUser("business-1"), scope),
    ).rejects.toMatchObject({ httpStatusCode: 403 })
  })

  test("refuses the user scope also when cleanup skips the entitlement", async () => {
    isSuperAdminSpy.mockResolvedValue(false)

    await expect(
      resolveCredentialScopedUserId(asUser("business-1"), "user", {
        allowWithoutEntitlement: true,
      }),
    ).rejects.toMatchObject({ httpStatusCode: 403 })
  })

  test.each([
    "user",
    "platform",
  ] as const)("resolves the %s scope to the platform-wide row for a platform admin", async (scope) => {
    isSuperAdminSpy.mockResolvedValue(true)

    await expect(
      resolveCredentialScopedUserId(asUser("admin-1"), scope),
    ).resolves.toBeUndefined()
  })
})

describe("resolveCredentialScopedUserId, cloud", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isCloudSpy.mockReturnValue(true)
  })

  test("keeps a reseller's own credentials without a platform admin check", async () => {
    canUseOwnCredentialsSpy.mockResolvedValue(true)

    await expect(
      resolveCredentialScopedUserId(asUser("reseller-1"), "user"),
    ).resolves.toBe("reseller-1")
    expect(isSuperAdminSpy).not.toHaveBeenCalled()
  })
})
