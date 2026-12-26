// @vitest-environment node

import { ChatbotXException } from "@chatbotx.io/business/errors"
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// OfficeActor's bridge (OFFICEACTOR-CHANGES.md): the secret check and the
// mapping of service results and errors. The service itself runs against the
// real database in OfficeActor's scripts/tests/chatbotxBridge.integration.test.js.
const SECRET = "s".repeat(32)
const SUB = "creator:0123456789abcdef01234567"
const WORKSPACE_ID = "123456789012345678"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  upsertUser: vi.fn(),
  deactivateUser: vi.fn(),
  addMember: vi.fn(),
  deleteWorkspace: vi.fn(),
  getConnectorToken: vi.fn(),
  getAiKey: vi.fn(),
  saveAiKey: vi.fn(),
  invalidateCache: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock("@chatbotx.io/business", () => ({
  officeActorBridgeService: {
    getUser: mocks.getUser,
    upsertUser: mocks.upsertUser,
    deactivateUser: mocks.deactivateUser,
    addMember: mocks.addMember,
    deleteWorkspace: mocks.deleteWorkspace,
    getConnectorToken: mocks.getConnectorToken,
    getAiKey: mocks.getAiKey,
    saveAiKey: mocks.saveAiKey,
  },
}))

vi.mock("@chatbotx.io/ai/server", () => ({
  aiIntegrationService: { invalidateCache: mocks.invalidateCache },
}))

vi.mock("@/lib/log", () => ({
  logger: { error: mocks.loggerError, warn: vi.fn(), info: vi.fn() },
}))

const users = await import("../src/app/api/officeactor/users/[sub]/route")
const members = await import(
  "../src/app/api/officeactor/workspaces/[id]/members/[sub]/route"
)
const workspaces = await import(
  "../src/app/api/officeactor/workspaces/[id]/route"
)
const connectorToken = await import(
  "../src/app/api/officeactor/workspaces/[id]/connector-token/route"
)
const aiKey = await import(
  "../src/app/api/officeactor/workspaces/[id]/ai-key/route"
)

const request = (method: string, authorization?: string, body?: unknown) =>
  new NextRequest(`http://localhost/api/officeactor/users/${SUB}`, {
    method,
    headers: authorization ? { authorization } : {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

const userContext = (sub = SUB) => ({ params: Promise.resolve({ sub }) })

describe("OfficeActor bridge routes", () => {
  beforeEach(() => {
    vi.stubEnv("OFFICEACTOR_BRIDGE_SECRET", SECRET)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("do not exist without a secret of at least 32 characters", async () => {
    vi.stubEnv("OFFICEACTOR_BRIDGE_SECRET", "short-secret")
    const response = await users.GET(
      request("GET", "Bearer short-secret"),
      userContext(),
    )
    expect(response.status).toBe(404)
    vi.stubEnv("OFFICEACTOR_BRIDGE_SECRET", "")
    expect((await users.GET(request("GET"), userContext())).status).toBe(404)
    expect(mocks.getUser).not.toHaveBeenCalled()
  })

  test("refuse a missing or wrong bearer token", async () => {
    for (const authorization of [
      undefined,
      SECRET,
      `Basic ${SECRET}`,
      `Bearer ${SECRET}x`,
      "Bearer ",
    ]) {
      const response = await users.GET(
        request("GET", authorization),
        userContext(),
      )
      expect(response.status).toBe(401)
    }
    expect(mocks.getUser).not.toHaveBeenCalled()
  })

  test("answer with the service result and never cache it", async () => {
    mocks.getUser.mockResolvedValue({
      sub: SUB,
      activated: true,
      workspaces: 1,
    })
    const response = await users.GET(
      request("GET", `Bearer ${SECRET}`),
      userContext(encodeURIComponent(SUB)),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({
      sub: SUB,
      activated: true,
      workspaces: 1,
    })
    expect(mocks.getUser).toHaveBeenCalledWith(SUB)
  })

  test("pass the parsed body, or null for an unreadable one", async () => {
    mocks.upsertUser.mockResolvedValue({ created: true })
    const body = { email: "a@example.com", name: "A" }
    await users.PUT(request("PUT", `Bearer ${SECRET}`, body), userContext())
    expect(mocks.upsertUser).toHaveBeenLastCalledWith(SUB, body)

    const unreadable = new NextRequest("http://localhost/x", {
      method: "PUT",
      headers: { authorization: `Bearer ${SECRET}` },
      body: "{",
    })
    await users.PUT(unreadable, userContext())
    expect(mocks.upsertUser).toHaveBeenLastCalledWith(SUB, null)
  })

  test("keep the status of service errors", async () => {
    for (const status of [400, 404, 409]) {
      mocks.deactivateUser.mockRejectedValueOnce(
        new ChatbotXException("Refused", "refused", status),
      )
      const response = await users.DELETE(
        request("DELETE", `Bearer ${SECRET}`),
        userContext(),
      )
      expect(response.status).toBe(status)
      expect(await response.json()).toEqual({
        error: "Refused",
        code: "refused",
      })
    }
  })

  test("log unexpected errors and answer 500 without details", async () => {
    mocks.addMember.mockRejectedValue(new Error("connection lost"))
    const response = await members.PUT(request("PUT", `Bearer ${SECRET}`), {
      params: Promise.resolve({ id: WORKSPACE_ID, sub: SUB }),
    })
    expect(response.status).toBe(500)
    expect(JSON.stringify(await response.json())).not.toContain(
      "connection lost",
    )
    expect(mocks.loggerError).toHaveBeenCalledOnce()
    expect(mocks.addMember).toHaveBeenCalledWith(WORKSPACE_ID, SUB)
  })

  test("delete a workspace with the owner from the body", async () => {
    mocks.deleteWorkspace.mockResolvedValue({ deleted: true })
    const body = { owner: "business:0123456789abcdef01234567" }
    const response = await workspaces.DELETE(
      request("DELETE", `Bearer ${SECRET}`, body),
      { params: Promise.resolve({ id: WORKSPACE_ID }) },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ deleted: true })
    expect(mocks.deleteWorkspace).toHaveBeenCalledWith(WORKSPACE_ID, body)
  })

  test("hand out the workspace's token only with the secret, never cached", async () => {
    const context = { params: Promise.resolve({ id: WORKSPACE_ID }) }
    const refused = await connectorToken.GET(request("GET"), context)
    expect(refused.status).toBe(401)
    expect(mocks.getConnectorToken).not.toHaveBeenCalled()

    mocks.getConnectorToken.mockResolvedValue({ token: "cbx_ws_token" })
    const response = await connectorToken.GET(
      request("GET", `Bearer ${SECRET}`),
      context,
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({ token: "cbx_ws_token" })
    expect(mocks.getConnectorToken).toHaveBeenCalledWith(WORKSPACE_ID)
  })

  test("store the AI key and clear the worker's cache afterwards", async () => {
    const context = { params: Promise.resolve({ id: WORKSPACE_ID }) }
    const body = { apiKey: `oa-ki-${"a".repeat(43)}` }
    expect(
      (await aiKey.PUT(request("PUT", undefined, body), context)).status,
    ).toBe(401)
    expect(mocks.saveAiKey).not.toHaveBeenCalled()

    mocks.saveAiKey.mockResolvedValue({ state: "active" })
    const response = await aiKey.PUT(
      request("PUT", `Bearer ${SECRET}`, body),
      context,
    )
    expect(await response.json()).toEqual({ state: "active" })
    expect(mocks.saveAiKey).toHaveBeenCalledWith(WORKSPACE_ID, body)
    expect(mocks.invalidateCache).toHaveBeenCalledWith(WORKSPACE_ID, "openai")

    mocks.getAiKey.mockResolvedValue({ state: "own", hasDefaultReply: true })
    const read = await aiKey.GET(request("GET", `Bearer ${SECRET}`), context)
    expect(read.headers.get("cache-control")).toBe("no-store")
    expect(await read.json()).toEqual({ state: "own", hasDefaultReply: true })
  })
})
