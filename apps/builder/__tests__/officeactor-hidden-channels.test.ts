// @vitest-environment node

import { CREATABLE_CHANNELS } from "@chatbotx.io/database/partials"
import type { ReactElement, ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// ---------------------------------------------------------------------------
// OfficeActor (OFFICEACTOR-CHANGES.md → Personal TikTok accounts): TikTok
// blocks automatic replies from personal accounts, so with OFFICEACTOR_WEB_URL
// the channel is offered nowhere and no QR login starts. Accounts already
// connected keep their settings row, which holds the disconnect button.
// Without the variable everything stays as upstream.
// ---------------------------------------------------------------------------

const mocks = vi.hoisted(() => ({
  assertChannelCreatable: vi.fn(async () => undefined),
  createQrSession: vi.fn(),
  distinctConnectedChannels: vi.fn(),
  enqueueQrLogin: vi.fn(),
  getCurrentUser: vi.fn(),
  listAccounts: vi.fn(),
  resolveVisibleChannels: vi.fn(),
  runProxyTest: vi.fn(),
}))

// Each request has its own `cache()`; the tests run outside one.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(read: T): T => read,
}))
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("not found")
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`)
  }),
}))
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}))
vi.mock("@/lib/auth/utils", () => ({
  getCurrentUser: mocks.getCurrentUser,
  getCurrentUserId: vi.fn(async () => "user-1"),
}))
vi.mock("@/lib/auth/require-workspace-permission", () => ({
  requireWorkspacePermission: vi.fn(async () => ({
    targetWorkspace: { tenantId: "1" },
  })),
}))
vi.mock("@/lib/tenant/request-tenant", () => ({
  resolveRequestTenantId: vi.fn(async () => "1"),
}))
vi.mock("@/lib/platform-credential-owner", () => ({
  resolveOwnerForWorkspace: vi.fn(async () => "owner-1"),
  resolvePlatformOwnerId: vi.fn(async () => "owner-1"),
}))
vi.mock("@chatbotx.io/business", () => ({
  coexistService: {},
  inboxService: { distinctConnectedChannels: mocks.distinctConnectedChannels },
  integrationTiktokPersonalService: {
    findById: vi.fn(async () => ({ id: "9", auth: { proxy: {} } })),
    listWithStatus: mocks.listAccounts,
  },
  platformCredentialService: { resolveForOwner: vi.fn(async () => null) },
  templateInstallIntentService: { clear: vi.fn(async () => undefined) },
  tenantService: {
    findById: vi.fn(async () => null),
    findByOwner: vi.fn(async () => null),
    resolveVisibleChannels: mocks.resolveVisibleChannels,
  },
  tiktokPersonalQrSessionStore: { create: mocks.createQrSession },
  workspaceService: {
    find: vi.fn(async () => ({ id: "1", tenantId: "1" })),
    findOrFail: vi.fn(async () => ({ id: "1", ownerId: "owner-1" })),
  },
}))
vi.mock("@chatbotx.io/business/audit", () => ({
  auditService: { record: vi.fn() },
}))
vi.mock("@chatbotx.io/worker-config", () => ({
  enqueueTiktokPersonalQrLogin: mocks.enqueueQrLogin,
}))
vi.mock("@chatbotx.io/integration-tiktok-personal", () => ({}))
vi.mock(
  "@/features/integration-tiktok-personal/lib/tiktok-proxy-tester",
  () => ({ runTiktokProxyTest: mocks.runProxyTest }),
)
vi.mock("@/integration", () => ({ integrations: {} }))
vi.mock("@/lib/rate-limit/api-rate-limit", () => ({
  assertApiNotRateLimited: vi.fn(),
}))
vi.mock("@/lib/log", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock("@/features/channel-connect/lib/resolve-connect-owner", () => ({
  resolveConnectOwnerId: vi.fn(),
}))
// Lets the login through, as it does for a workspace with a connected account.
vi.mock("@/features/connections/lib/connect-flow", () => ({
  assertChannelCreatable: mocks.assertChannelCreatable,
}))

vi.mock("@/features/platform-channels/platform-channels-settings", () => ({
  PlatformChannelsSettings: () => null,
}))
vi.mock("@/features/platform-channels/platform-features-settings", () => ({
  PlatformFeaturesSettings: () => null,
}))
vi.mock("@/features/inboxes/components/inbox-select-card", () => ({
  default: () => null,
}))
vi.mock(
  "@/features/integration-instagram/components/instagram-login-select",
  () => ({ InstagramLoginSelect: () => null }),
)
vi.mock("@/features/integration-telegram/components/telegram-connect", () => ({
  TelegramConnect: () => null,
}))
vi.mock("@/features/integration-tiktok/libs/tiktok", () => ({
  generateTiktokRedirectUri: vi.fn(async () => ""),
}))
vi.mock(
  "@/features/integration-tiktok-personal/tiktok-personal-manage",
  () => ({ TiktokPersonalManage: () => null }),
)
vi.mock("@/features/integration-webchat/simple-create-webchat", () => ({
  SimpleCreateWebchat: () => null,
}))
vi.mock("@/features/integration-whatsapp/components/whatsapp-create", () => ({
  default: () => null,
}))
vi.mock("@/features/integration-zalo/libs/zalo", () => ({
  generateZaloRedirectUri: vi.fn(async () => ""),
}))

const { filterPreviewChannels } = await import(
  "@/lib/workspace/preview-channels"
)
const { resolveChannelPolicy } = await import(
  "@/lib/workspace/resolve-visible-channels"
)
const { default: CreateChannelPage } = await import(
  "../src/app/(no-sidebar)/channels/create/page"
)
const { default: SettingsPage } = await import(
  "../src/app/space/[workspaceId]/(settings)/settings/channels/tiktokPersonal/page"
)
const { default: AdminPlatformChannelsPage } = await import(
  "../src/app/admin/platform-channels/page"
)
const { default: ManagePlatformChannelsPage } = await import(
  "../src/app/manage/platform-channels/page"
)
const { PlatformChannelsSettings } = await import(
  "@/features/platform-channels/platform-channels-settings"
)
const { startTiktokPersonalQrLogin, testTiktokPersonalProxy } = await import(
  "@/features/integration-tiktok-personal/lib/manage-tiktok-personal"
)
const { getFieldConfigs } = await import(
  "@/features/contact-filter/components/contact-filter-config"
)
const { PublicEnvScript } = await import("@/components/public-env-script")

const CHANNEL = "tiktokPersonal"
const others = CREATABLE_CHANNELS.filter((channel) => channel !== CHANNEL)

const openCreatePage = async (channel?: string) =>
  (await CreateChannelPage({
    searchParams: Promise.resolve({ workspaceId: "1", channel }),
  })) as ReactElement<{ offeredChannels: string[] }>

const openSettingsPage = async () =>
  (await SettingsPage({
    params: Promise.resolve({ workspaceId: "1" }),
  })) as ReactElement<{ canCreate: boolean }>

/** The channels a platform page hands to its list. */
const offeredOn = (node: ReactNode): string[] | undefined => {
  if (Array.isArray(node)) {
    return node.map(offeredOn).find(Boolean)
  }
  const element = node as ReactElement<{
    children?: ReactNode
    offeredChannels?: string[]
  }> | null
  if (element?.type === PlatformChannelsSettings) {
    return element.props.offeredChannels
  }
  return element?.props?.children
    ? offeredOn(element.props.children)
    : undefined
}

const filterValues = () =>
  getFieldConfigs({
    t: (key) => key,
    tagOptions: [],
    inboxOptions: [],
    customFields: [],
    flowVersionOptions: [],
  })
    .filter((config) => config.optionSource === "channels")
    .flatMap((config) => config.options ?? [])
    .map((option) => option.value)

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("OFFICEACTOR_WEB_URL", "https://officeactor.de")
  mocks.getCurrentUser.mockResolvedValue({ email: "member@example.com" })
  mocks.resolveVisibleChannels.mockResolvedValue([...CREATABLE_CHANNELS])
  mocks.distinctConnectedChannels.mockResolvedValue([])
  mocks.createQrSession.mockResolvedValue({ id: "login-1", status: "pending" })
  mocks.listAccounts.mockResolvedValue([])
  mocks.runProxyTest.mockResolvedValue({ ok: true, latencyMs: 5 })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("with OfficeActor", () => {
  test("only the personal TikTok channel leaves the list", async () => {
    await expect(filterPreviewChannels(CREATABLE_CHANNELS)).resolves.toEqual(
      others,
    )
    expect(others).toHaveLength(CREATABLE_CHANNELS.length - 1)
    expect(others).toContain("tiktok")
  })

  test("upstream's allowlisted address does not bypass it", async () => {
    mocks.getCurrentUser.mockResolvedValue({ email: "support@ahachat.com" })

    await expect(filterPreviewChannels([CHANNEL])).resolves.toEqual([])
  })

  test("the create page neither lists it nor follows its deep link", async () => {
    for (const channel of [undefined, CHANNEL]) {
      const page = await openCreatePage(channel)
      expect(page.props.offeredChannels).toEqual(others)
    }
  })

  test("the settings page is not found", async () => {
    await expect(openSettingsPage()).rejects.toThrow("not found")
  })

  test("a connected account keeps its settings page, without adding more", async () => {
    mocks.distinctConnectedChannels.mockResolvedValue([CHANNEL])

    const policy = await resolveChannelPolicy("1")
    expect(policy?.visibleChannels).toContain(CHANNEL)
    expect(policy?.creatable).not.toContain(CHANNEL)
    expect((await openSettingsPage()).props.canCreate).toBe(false)
  })

  test("the platform pages do not offer it as a switch", async () => {
    expect(offeredOn(await AdminPlatformChannelsPage())).toEqual(others)
    expect(offeredOn(await ManagePlatformChannelsPage())).toEqual(others)
  })

  test("the contact filter does not name it", () => {
    expect(filterValues()).not.toContain(CHANNEL)
    expect(filterValues()).toContain("tiktok")
  })

  test("the browser gets the switch", () => {
    expect(PublicEnvScript().props.dangerouslySetInnerHTML.__html).toContain(
      '"OFFICEACTOR_WEB_URL":"https://officeactor.de"',
    )
  })

  // `user: null` is the public API's call, a user the session one's; a re-scan
  // could sign in another account, so it is refused too.
  test.each([
    ["the public API", { user: null }],
    ["the settings page", { user: { id: "user-1", email: "a@b.de" } }],
    ["a re-scan", { user: null, accountId: "9" }],
  ])("a QR login from %s is refused", async (_from, props) => {
    await expect(
      startTiktokPersonalQrLogin({ workspaceId: "1", ...props }),
    ).rejects.toMatchObject({
      code: "channelHidden",
      httpStatusCode: 403,
      message: expect.stringContaining("not available for this workspace"),
    })
    expect(mocks.createQrSession).not.toHaveBeenCalled()
    expect(mocks.enqueueQrLogin).not.toHaveBeenCalled()
  })

  test("no proxy is tried, except for a workspace that has an account", async () => {
    const testProxy = () =>
      testTiktokPersonalProxy({
        workspaceId: "1",
        proxyUrls: ["http://proxy.example:8080"],
      })
    await expect(testProxy()).rejects.toMatchObject({
      code: "channelHidden",
      httpStatusCode: 403,
    })
    expect(mocks.listAccounts).toHaveBeenCalledWith({ workspaceId: "1" })
    expect(mocks.runProxyTest).not.toHaveBeenCalled()

    mocks.listAccounts.mockResolvedValue([{ id: "9" }])
    await expect(testProxy()).resolves.toMatchObject({ ok: true })
    expect(mocks.runProxyTest).toHaveBeenCalledTimes(1)
  })
})

describe.each(["", "  "])("without OfficeActor (%j)", (webUrl) => {
  beforeEach(() => {
    vi.stubEnv("OFFICEACTOR_WEB_URL", webUrl)
  })

  test("the channel is offered as upstream", async () => {
    await expect(filterPreviewChannels(CREATABLE_CHANNELS)).resolves.toEqual([
      ...CREATABLE_CHANNELS,
    ])
    expect((await openCreatePage()).props.offeredChannels).toContain(CHANNEL)
    await expect(openCreatePage(CHANNEL)).rejects.toThrow(
      "redirect:/space/1/settings/channels/tiktokPersonal?",
    )
    expect((await openSettingsPage()).props.canCreate).toBe(true)
    expect(offeredOn(await AdminPlatformChannelsPage())).toContain(CHANNEL)
    expect(filterValues()).toContain(CHANNEL)
  })

  test("a QR login starts", async () => {
    const login = await startTiktokPersonalQrLogin({
      workspaceId: "1",
      user: null,
    })

    expect(login.id).toBe("login-1")
    expect(mocks.assertChannelCreatable).toHaveBeenCalledWith("1", CHANNEL)
    expect(mocks.enqueueQrLogin).toHaveBeenCalledTimes(1)
  })

  test("a proxy is tested", async () => {
    const result = await testTiktokPersonalProxy({
      workspaceId: "1",
      proxyUrls: ["http://proxy.example:8080"],
    })

    expect(result.ok).toBe(true)
    expect(mocks.listAccounts).not.toHaveBeenCalled()
  })
})
