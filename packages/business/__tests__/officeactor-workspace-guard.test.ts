import { describe, expect, test, vi } from "vitest"

// Only OfficeActor's bridge creates workspaces of OfficeActor users
// (OFFICEACTOR-CHANGES.md); workspaceService.create calls this guard first.
const hasOfficeActorAccount = vi.hoisted(() => vi.fn())

vi.mock("@chatbotx.io/database/repositories", () => ({
  officeActorRepository: { hasOfficeActorAccount },
}))

const { assertOfficeActorWorkspaceCreation } = await import(
  "../src/officeactor/workspace-guard"
)

describe("assertOfficeActorWorkspaceCreation", () => {
  test("lets the bridge create workspaces with OfficeActor's id", async () => {
    await expect(
      assertOfficeActorWorkspaceCreation({
        createdBy: "7",
        data: { id: "123456789012345678", ownerId: "7" },
      }),
    ).resolves.toBeUndefined()
    expect(hasOfficeActorAccount).not.toHaveBeenCalled()
  })

  test("refuses any other workspace for an OfficeActor user", async () => {
    hasOfficeActorAccount.mockResolvedValue(true)
    await expect(
      assertOfficeActorWorkspaceCreation({ createdBy: "7", data: {} }),
    ).rejects.toMatchObject({ code: "workspaceLimitReached" })
    await expect(
      assertOfficeActorWorkspaceCreation({
        createdBy: "7",
        data: { id: "12345678901234567", ownerId: "8" },
      }),
    ).rejects.toMatchObject({ code: "workspaceLimitReached" })
    expect(hasOfficeActorAccount).toHaveBeenLastCalledWith(["7", "8"])
  })

  test("changes nothing for users outside OfficeActor", async () => {
    hasOfficeActorAccount.mockResolvedValue(false)
    await expect(
      assertOfficeActorWorkspaceCreation({ createdBy: "9", data: {} }),
    ).resolves.toBeUndefined()
  })
})
