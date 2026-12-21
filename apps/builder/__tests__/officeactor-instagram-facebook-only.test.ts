// @vitest-environment node

import { beforeEach, describe, expect, test, vi } from "vitest"

// ---------------------------------------------------------------------------
// OfficeActor (OFFICEACTOR-CHANGES.md → Instagram): Meta offers no Instagram
// Login to new apps, so OfficeActor saves only the "Instagram (Facebook)"
// card. Its credential alone must offer the Instagram tile, send both
// Instagram entries to the Facebook login, and keep the Instagram settings
// page listing and managing accounts. With an Instagram Login card, upstream's
// behavior stays.
// ---------------------------------------------------------------------------

const { mockResolveForOwner } = vi.hoisted(() => ({
  mockResolveForOwner: vi.fn(),
}))

vi.mock("@/lib/auth/require-workspace-permission", () => ({
  requireWorkspacePermission: vi.fn(async () => undefined),
}))

vi.mock("@/lib/auth/utils", () => ({
  getCurrentUserId: vi.fn(async () => "user-1"),
}))

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("not found")
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`)
  }),
}))

vi.mock("@chatbotx.io/business", () => ({
  templateInstallIntentService: { clear: vi.fn(async () => undefined) },
  platformCredentialService: { resolveForOwner: mockResolveForOwner },
  tenantService: {
    resolveVisibleChannels: vi.fn(async () => ["messenger", "instagram"]),
  },
}))

vi.mock("@/lib/workspace/preview-channels", () => ({
  PREVIEW_CHANNELS: ["threads"],
  canSeePreviewChannels: vi.fn(async () => true),
  filterPreviewChannels: vi.fn(async (channels: string[]) => [...channels]),
}))

// Without a workspace the page reads the tenant of the request's host.
vi.mock("@/lib/tenant/request-tenant", () => ({
  resolveRequestTenantId: vi.fn(async () => "root"),
}))

vi.mock("@/lib/platform-credential-owner", () => ({
  resolvePlatformOwnerId: vi.fn(async () => "owner-1"),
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
vi.mock("@/features/integration-webchat/simple-create-webchat", () => ({
  SimpleCreateWebchat: () => null,
}))
vi.mock("@/features/integration-whatsapp/components/whatsapp-create", () => ({
  default: () => null,
}))
vi.mock("@/features/integration-zalo/libs/zalo", () => ({
  generateZaloRedirectUri: vi.fn(async () => ""),
}))

vi.mock("@/lib/workspace/require-visible-channel", () => ({
  requireVisibleChannel: vi.fn(async () => ({ ownerId: "owner-1" })),
}))
vi.mock("@/lib/workspace/resolve-channel-creatable", () => ({
  resolveChannelCreatable: vi.fn(async () => true),
}))
vi.mock("@/features/integration-instagram/queries", () => ({
  listIntegrationInstagrams: vi.fn(async () => ({ data: [] })),
}))
vi.mock("@/features/integration-instagram/components/instagram-manage", () => ({
  InstagramManage: () => null,
}))

vi.mock("@chatbotx.io/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@chatbotx.io/utils")>()
  return {
    ...actual,
    getIdFromParams: (
      params: Record<string, string | null | undefined>,
      key: string,
    ) => params[key] ?? null,
  }
})

const { default: CreateChannelPage } = await import(
  "../src/app/(no-sidebar)/channels/create/page"
)
const { default: SettingChannelInstagramPage } = await import(
  "../src/app/space/[workspaceId]/(settings)/settings/channels/instagram/page"
)
const { default: InboxSelectCard } = await import(
  "@/features/inboxes/components/inbox-select-card"
)
const { InstagramLoginSelect } = await import(
  "@/features/integration-instagram/components/instagram-login-select"
)

const facebookCard = { config: {}, publicConfig: { clientId: "facebook-app" } }
const instagramCard = {
  config: {},
  publicConfig: { clientId: "instagram-app" },
}

const withCards = (cards: Record<string, unknown>) =>
  mockResolveForOwner.mockImplementation(({ type }: { type: string }) =>
    Promise.resolve(cards[type] ?? null),
  )

describe("channels/create with only the Instagram (Facebook) card", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    withCards({ instagramFacebook: facebookCard })
  })

  test.each([
    "instagram",
    "instagram-direct",
  ])("sends ?channel=%s to the Facebook login", async (channel) => {
    await expect(
      CreateChannelPage({
        searchParams: Promise.resolve({ channel, workspaceId: "ws-1" }),
      }),
    ).rejects.toThrow("redirect:/channels/instagram-facebook?workspaceId=ws-1")
  })

  test("offers the Instagram tile", async () => {
    const result = (await CreateChannelPage({
      searchParams: Promise.resolve({ workspaceId: "ws-1" }),
    })) as { type: unknown; props: { configuredChannels: string[] } }

    expect(result.type).toBe(InboxSelectCard)
    expect(result.props.configuredChannels).toContain("instagram")
  })
})

describe("channels/create with an Instagram Login card", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    withCards({ instagram: instagramCard, instagramFacebook: facebookCard })
  })

  test("keeps upstream's choice between both logins", async () => {
    const result = (await CreateChannelPage({
      searchParams: Promise.resolve({
        channel: "instagram",
        workspaceId: "ws-1",
      }),
    })) as { type: unknown }

    expect(result.type).toBe(InstagramLoginSelect)
  })
})

describe("Instagram settings page", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const publicConfigOf = async () => {
    const result = (await SettingChannelInstagramPage({
      params: Promise.resolve({ workspaceId: "1" }),
    })) as { props: { publicConfig: unknown } }
    return result.props.publicConfig
  }

  test("lets the Facebook card stand in for a missing Instagram card", async () => {
    withCards({ instagramFacebook: facebookCard })

    await expect(publicConfigOf()).resolves.toEqual(facebookCard.publicConfig)
  })

  test("keeps the Instagram card when there is one", async () => {
    withCards({ instagram: instagramCard, instagramFacebook: facebookCard })

    await expect(publicConfigOf()).resolves.toEqual(instagramCard.publicConfig)
  })

  test("still shows no card when neither exists", async () => {
    withCards({})

    await expect(publicConfigOf()).resolves.toBeNull()
  })
})
