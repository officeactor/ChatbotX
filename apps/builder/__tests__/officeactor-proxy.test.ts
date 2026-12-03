// @vitest-environment node

import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { officeActorProxy } from "../src/lib/officeactor/proxy"

// OfficeActor's login (OFFICEACTOR-CHANGES.md): ChatbotX's /auth pages continue
// to the fork's sign-in at OfficeActor while its four variables are set.
const LOGIN = {
  OFFICEACTOR_WEB_URL: "http://localhost:4200",
  OFFICEACTOR_API_URL: "http://localhost:3000",
  OFFICEACTOR_OAUTH_CLIENT_ID: "chatbotx-local",
  OFFICEACTOR_OAUTH_CLIENT_SECRET: "s".repeat(32),
}

const visit = (path: string) =>
  officeActorProxy(new NextRequest(`http://localhost:3123${path}`))

describe("officeActorProxy", () => {
  beforeEach(() => {
    for (const [name, value] of Object.entries(LOGIN)) {
      vi.stubEnv(name, value)
    }
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("sends every /auth page to the sign-in with the requested page", () => {
    const signIn = visit(
      "/auth/sign-in?callbackURL=http%3A%2F%2Flocalhost%3A3123%2Fspace%2F1&other=x",
    )
    const target = new URL(signIn?.headers.get("location") ?? "")
    expect(signIn?.status).toBe(307)
    expect(target.pathname).toBe("/api/auth/officeactor/sign-in")
    expect(Object.fromEntries(target.searchParams)).toEqual({
      callbackURL: "http://localhost:3123/space/1",
    })
    for (const path of ["/auth/sign-up", "/auth/forgot-password", "/auth"]) {
      expect(visit(path)?.headers.get("location")).toBe(
        "http://localhost:3123/api/auth/officeactor/sign-in",
      )
    }
  })

  test("passes an error on, so the sign-in does not start again", () => {
    const target = new URL(
      visit("/auth/sign-in?error=signup_disabled")?.headers.get("location") ??
        "",
    )
    expect(target.searchParams.get("error")).toBe("signup_disabled")
  })

  test("leaves every other path alone", () => {
    for (const path of [
      "/",
      "/space/1/dashboard",
      "/space/1/agents",
      "/account",
      "/api/auth/get-session",
      "/authx",
      "/invitationsx",
    ]) {
      expect(visit(path)).toBeUndefined()
    }
  })

  test("leads the account deletion and invitation pages to the workspaces", () => {
    for (const path of [
      "/account/delete",
      "/delete-account",
      "/invitations",
      "/invitations/abc",
    ]) {
      const response = visit(path)
      expect(response?.status, path).toBe(307)
      expect(response?.headers.get("location"), path).toBe(
        "http://localhost:3123/",
      )
    }
  })

  test("answers 404 on their API routes", () => {
    for (const path of [
      "/api/invitations/abc/start",
      "/api/auth/account/handoff",
    ]) {
      expect(visit(path)?.status, path).toBe(404)
    }
  })

  test("does nothing without a complete OfficeActor login", () => {
    for (const [name, value] of [
      ["OFFICEACTOR_OAUTH_CLIENT_SECRET", "short"],
      ["OFFICEACTOR_OAUTH_CLIENT_ID", ""],
      ["OFFICEACTOR_WEB_URL", "not a url"],
      ["OFFICEACTOR_API_URL", "ftp://localhost:3000"],
    ]) {
      vi.stubEnv(name, value)
      expect(visit("/auth/sign-in"), name).toBeUndefined()
      expect(visit("/invitations/abc"), name).toBeUndefined()
      vi.stubEnv(name, LOGIN[name as keyof typeof LOGIN])
    }
  })
})
