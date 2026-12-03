import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// With the login via OfficeActor, OfficeActor decides the members of a
// workspace: no invitation can be created, and no code opens a workspace
// (OFFICEACTOR-CHANGES.md). The same mocks as invitation.service.test.ts.
const mocks = vi.hoisted(() => ({
  createInvitation: vi.fn(),
  findByCode: vi.fn(),
  findUserByIdOrFail: vi.fn(),
  findWorkspace: vi.fn(),
  resolveServingHost: vi.fn(),
}))

vi.mock("@chatbotx.io/database/repositories", () => ({
  invitationRepository: {
    create: mocks.createInvitation,
    findByCode: mocks.findByCode,
  },
}))

vi.mock("../src/logger", () => ({ logger: { debug: vi.fn() } }))

vi.mock("../src/platform/settings", () => ({
  resolveServingHost: mocks.resolveServingHost,
}))

vi.mock("../src/user/service", () => ({
  userService: { findByIdOrFail: mocks.findUserByIdOrFail },
}))

vi.mock("../src/workspace/service", () => ({
  workspaceService: { find: mocks.findWorkspace },
}))

const { invitationService } = await import("../src/invitation/service")

const LOGIN = {
  OFFICEACTOR_WEB_URL: "https://officeactor.de",
  OFFICEACTOR_API_URL: "https://officeactor.de",
  OFFICEACTOR_OAUTH_CLIENT_ID: "chatbotx",
  OFFICEACTOR_OAUTH_CLIENT_SECRET: "s".repeat(32),
}

const activeInvitation = {
  code: "invite-code",
  expiresAt: new Date("2999-01-01T00:00:00.000Z"),
  id: "invitation-1",
  invitedBy: "user-1",
  permissions: {},
  workspaceId: "workspace-1",
}

describe("invitationService with the login via OfficeActor", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findByCode.mockResolvedValue(activeInvitation)
    mocks.findWorkspace.mockResolvedValue({ name: "W", tenantId: "root" })
    mocks.resolveServingHost.mockResolvedValue({ tenantId: "root" })
    mocks.findUserByIdOrFail.mockResolvedValue({ name: "U", image: null })
    for (const [name, value] of Object.entries(LOGIN)) {
      vi.stubEnv(name, value)
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("creates no invitation", async () => {
    await expect(
      invitationService.create({
        workspaceId: "workspace-1",
        invitedBy: "user-1",
        permissions: {} as never,
      }),
    ).rejects.toMatchObject({ code: "officeActorManaged", httpStatusCode: 403 })
    expect(mocks.createInvitation).not.toHaveBeenCalled()
  })

  test("resolves no code, not even a valid one", async () => {
    const tenant = { tenantId: "root" }
    await expect(
      invitationService.findActiveByCode("invite-code", tenant),
    ).resolves.toBeNull()
    await expect(
      invitationService.getInvitationDetails("invite-code", tenant),
    ).resolves.toBeNull()
    await expect(
      invitationService.findActiveByCodeOrFail("invite-code", "root"),
    ).rejects.toMatchObject({ code: "notFound" })
    expect(mocks.findByCode).not.toHaveBeenCalled()
  })

  test("works as upstream without the login", async () => {
    vi.unstubAllEnvs()
    await expect(
      invitationService.findActiveByCode("invite-code", { tenantId: "root" }),
    ).resolves.toMatchObject({ code: "invite-code" })
  })
})
