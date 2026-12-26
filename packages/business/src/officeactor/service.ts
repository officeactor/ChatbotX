import { db, isUniqueViolationError } from "@chatbotx.io/database/client"
import { workspaceMemberRoles } from "@chatbotx.io/database/partials"
import {
  authAccountRepository,
  mobileRefreshTokenRepository,
  oauthAccessTokenRepository,
  oauthConsentRepository,
  oauthRefreshTokenRepository,
  officeActorRepository,
  sessionRepository,
  userDeviceTokenRepository,
} from "@chatbotx.io/database/repositories"
import { integrationOpenaiModel } from "@chatbotx.io/database/schema"
import { distributedLock } from "@chatbotx.io/redis"
import { createId } from "@chatbotx.io/utils"
import { BaseService } from "../base.service"
import {
  ChatbotXException,
  conflictException,
  notFoundException,
} from "../errors"
import { connectAiProviderIntegration } from "../integration-ai-provider/connect"
import { tryRevokeWorkspaceMemberRealtimeConnections } from "../platform/realtime-broadcast"
import { workspaceService } from "../workspace/service"
import { workspaceApiTokenService } from "../workspace-api-token/service"
import { FULL_WORKSPACE_MEMBER_PERMISSIONS } from "../workspace-member/permissions"
import {
  workspaceMemberCacheTag,
  workspaceMemberService,
  workspaceRosterCacheTag,
} from "../workspace-member/service"
import {
  isOfficeActorAdminSub,
  officeActorAiKeyBodySchema,
  officeActorSubSchema,
  officeActorUserBodySchema,
  officeActorWorkspaceBodySchema,
  officeActorWorkspaceIdSchema,
  officeActorWorkspaceOwnerBodySchema,
  parseOfficeActorInput,
} from "./schema"
import { renewOfficeActorSessionVersion } from "./session-version"

const USER_LOCK_SECONDS = 60
const WORKSPACE_LOCK_SECONDS = 30
// OfficeActor's businesses work in German-speaking countries.
const WORKSPACE_TIMEZONE = "Europe/Berlin"
// A user who is deactivated while a call adds a membership could keep that one
// row; removing repeats until none is left.
const MEMBERSHIP_REMOVAL_PASSES = 3

// The defaults every other membership starts with (`workspaceService.create`,
// `acceptInvitationAction` for a member with full permissions). The community
// edition gives every member full permissions.
const MEMBER_NOTIFICATION_TYPES = {
  notifyAdmin: true,
  newMessageToHuman: true,
  newOrder: true,
  postFailed: true,
  postNeedsReview: true,
  publishConnection: true,
}
const MEMBER_NOTIFICATION_CHANNELS = {
  messenger: true,
  email: true,
  telegram: true,
  browser: true,
}

// OfficeActor's AI (CHATBOTX.md → OfficeActor's AI in OfficeActor's
// repository): the model OfficeActor's route answers with, and its limits.
const AI_KEY_DEFAULTS = {
  model: "gpt-6-luna",
  temperature: 1,
  maxOutputTokens: 1024,
}
// A member may connect or disconnect a key between reading and writing; the
// state is then read again.
const AI_KEY_ATTEMPTS = 3
// The path of OfficeActor's AI route. Without it in OPENAI_BASE_URL this
// ChatbotX would send the substitute key to OpenAI.
const AI_ROUTE_PATH = "/chatbot-ai/"

type OfficeActorAiKeyState = "active" | "own" | "none"

const isOwnerRole = (role: string) => role === workspaceMemberRoles.enum.owner

/**
 * Server-to-server bridge for OfficeActor's backend (officeactor.de), which
 * owns the accounts and decides who may use ChatbotX: one workspace per
 * business, owned by it, with the creator of a running project and all
 * OfficeActor admins as members. Every call can be repeated safely, also
 * concurrently: user writes hold a lock per `sub`, workspace and membership
 * writes one per workspace id, always in that order. Not part of ChatbotX's
 * public API; see OFFICEACTOR-CHANGES.md.
 */
class OfficeActorBridgeService extends BaseService {
  private async withUserLock<T>(sub: string, fn: () => Promise<T>) {
    return await distributedLock.runExclusive({
      key: `officeactor:user:${sub}`,
      timeoutInSeconds: USER_LOCK_SECONDS,
      fn,
    })
  }

  private async withWorkspaceLock<T>(id: string, fn: () => Promise<T>) {
    return await distributedLock.runExclusive({
      key: `officeactor:workspace:${id}`,
      timeoutInSeconds: WORKSPACE_LOCK_SECONDS,
      fn,
    })
  }

  // OfficeActor's login asks this before it signs a user in.
  async getUser(subInput: string) {
    const sub = parseOfficeActorInput(officeActorSubSchema, subInput, "sub")
    const user = await officeActorRepository.findUserBySub(sub)
    if (!user) {
      throw notFoundException("User not found")
    }
    const workspaces = await officeActorRepository.countOpenMemberships(
      user.userId,
    )
    return { sub, activated: user.activated, workspaces }
  }

  // Creates the user, or updates email and name and activates it again. An
  // admin joins every business workspace.
  async upsertUser(subInput: string, body: unknown) {
    const sub = parseOfficeActorInput(officeActorSubSchema, subInput, "sub")
    const { email, name } = parseOfficeActorInput(
      officeActorUserBodySchema,
      body,
      "user",
    )

    return await this.withUserLock(sub, async () => {
      const existing = await officeActorRepository.findUserBySub(sub)
      const emailOwner = await officeActorRepository.findUserIdByEmail(email)
      if (emailOwner && emailOwner !== existing?.userId) {
        throw conflictException(
          "Email belongs to another account",
          "emailTaken",
        )
      }

      let userId: string
      try {
        if (existing) {
          userId = existing.userId
          await officeActorRepository.updateUser(userId, { email, name })
        } else {
          userId = await officeActorRepository.insertUser({ sub, email, name })
        }
      } catch (err) {
        // Another account took the email since the check above.
        if (isUniqueViolationError(err)) {
          throw conflictException(
            "Email belongs to another account",
            "emailTaken",
          )
        }
        throw err
      }
      if (existing && !existing.activated) {
        await officeActorRepository.setActivated(userId, sub, true)
      }

      if (isOfficeActorAdminSub(sub)) {
        const workspaceIds =
          await officeActorRepository.listBusinessWorkspaceIds()
        for (const workspaceId of workspaceIds) {
          await this.withWorkspaceLock(workspaceId, () =>
            this.ensureMember(workspaceId, userId),
          )
        }
      }

      return { created: !existing }
    })
  }

  /**
   * Ends the user's access at once: no new sessions (the auth plugin in
   * packages/auth/src/officeactor refuses them), running ones deleted and the
   * five-minute cookie cache refused through a new session version, tokens of
   * the mobile app and MCP clients revoked, open realtime connections closed
   * and every membership but a business's own workspace removed. The
   * workspace itself keeps running. A later `upsertUser` activates the user
   * again; memberships of creators must then be added again.
   */
  async deactivateUser(subInput: string) {
    const sub = parseOfficeActorInput(officeActorSubSchema, subInput, "sub")

    return await this.withUserLock(sub, async () => {
      const user = await officeActorRepository.findUserBySub(sub)
      if (!user) {
        return { deactivated: false }
      }
      if (user.activated) {
        await officeActorRepository.setActivated(user.userId, sub, false)
      }

      await this.endSessions(user.userId)
      await this.removeMemberships(user.userId)

      return { deactivated: true }
    })
  }

  // Signs the user out everywhere at once: sessions (also those cached in a
  // cookie) and the tokens account deletion revokes
  // (`userService.requestAccountDeletion`).
  private async endSessions(userId: string) {
    await db.transaction(async (tx) => {
      await sessionRepository.deleteByUserId(userId, tx)
      await mobileRefreshTokenRepository.revokeAllForUser(
        userId,
        new Date(),
        tx,
      )
      await userDeviceTokenRepository.deleteByUserId(userId, tx)
      await oauthAccessTokenRepository.deleteByUserId(userId, tx)
      await oauthConsentRepository.deleteByUserId(userId, tx)
      await oauthRefreshTokenRepository.deleteByUserId(userId, tx)
      await authAccountRepository.clearTokensByUserId(userId, tx)
    })
    // After the delete: a request in between would otherwise copy the still
    // existing session into a cookie with the new version.
    await renewOfficeActorSessionVersion(userId)
  }

  // Creates the workspace with OfficeActor's id, or renames it, and adds all
  // active admins.
  async upsertWorkspace(idInput: string, body: unknown) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )
    const { name, owner } = parseOfficeActorInput(
      officeActorWorkspaceBodySchema,
      body,
      "workspace",
    )
    const ownerUser = await officeActorRepository.findUserBySub(owner)
    if (!ownerUser) {
      throw notFoundException("Owner not found")
    }
    if (!ownerUser.activated) {
      throw conflictException("The owner is deactivated", "ownerDeactivated")
    }

    return await this.withWorkspaceLock(id, async () => {
      const existing = await officeActorRepository.findWorkspace(id)
      if (existing) {
        if (existing.ownerId !== ownerUser.userId) {
          throw conflictException(
            "The workspace belongs to another owner",
            "workspaceOwnerMismatch",
          )
        }
        if (existing.scheduledDeletionAt) {
          throw conflictException(
            "The workspace is scheduled for deletion",
            "workspaceScheduledDeletion",
          )
        }
        if (existing.name !== name) {
          await workspaceService.update({ id, data: { name } })
        }
      } else {
        await this.createWorkspace({ id, name, ownerId: ownerUser.userId })
      }

      const adminIds = await officeActorRepository.listActiveAdminUserIds()
      for (const adminId of adminIds) {
        if (adminId !== ownerUser.userId) {
          await this.ensureMember(id, adminId)
        }
      }

      return { id, created: !existing }
    })
  }

  private async createWorkspace(props: {
    id: string
    name: string
    ownerId: string
  }) {
    if (await officeActorRepository.hasDeletionRecord(props.id)) {
      throw conflictException("The workspace was deleted", "workspaceDeleted")
    }
    // One workspace per business; the community edition allows no more.
    if (
      (await officeActorRepository.countWorkspacesOwnedBy(props.ownerId)) > 0
    ) {
      throw conflictException(
        "The business already owns a workspace",
        "ownerAlreadyHasWorkspace",
      )
    }
    const adminIds = await officeActorRepository.listActiveAdminUserIds()

    try {
      await workspaceService.create({
        data: {
          id: props.id,
          name: props.name,
          ownerId: props.ownerId,
          timezone: WORKSPACE_TIMEZONE,
        },
        createdBy: props.ownerId,
        consumeInstallIntent: false,
        members: adminIds
          .filter((adminId) => adminId !== props.ownerId)
          .map((userId) => ({
            userId,
            permissions: { ...FULL_WORKSPACE_MEMBER_PERMISSIONS },
          })),
      })
    } catch (err) {
      if (
        err instanceof ChatbotXException &&
        err.code === "workspaceLimitReached"
      ) {
        throw conflictException(
          "The business already owns a workspace",
          "ownerAlreadyHasWorkspace",
        )
      }
      throw err
    }
  }

  /**
   * Deletes the workspace of a business that OfficeActor deleted, at once:
   * ChatbotX's own workspace deletion with its deadline set to now. From that
   * moment every worker and public route treats the workspace as frozen
   * (`resolveWorkspaceFreezeReason`), its members cannot open it, and the
   * `purgeWorkspaces` schedule removes it with all its data on its next run.
   * Only a deletion that has not started yet can be cancelled in ChatbotX's
   * settings. Repeating the call is safe.
   */
  async deleteWorkspace(idInput: string, body: unknown) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )
    const { owner } = parseOfficeActorInput(
      officeActorWorkspaceOwnerBodySchema,
      body,
      "workspace",
    )
    const ownerUser = await officeActorRepository.findUserBySub(owner)

    return await this.withWorkspaceLock(id, async () => {
      const workspace = await officeActorRepository.findWorkspace(id)
      if (!workspace) {
        return { deleted: false }
      }
      if (workspace.ownerId !== ownerUser?.userId) {
        throw conflictException(
          "The workspace belongs to another owner",
          "workspaceOwnerMismatch",
        )
      }
      const now = new Date()
      if (
        workspace.scheduledDeletionAt &&
        workspace.scheduledDeletionAt <= now
      ) {
        return { deleted: true }
      }

      try {
        // As `userService.requestAccountDeletion`: schedule inside one
        // transaction, then finalize (caches, audit) after the commit.
        await db.transaction(async (tx) => {
          if (!workspace.scheduledDeletionAt) {
            await workspaceService.scheduleDeletion({
              actorId: workspace.ownerId,
              id,
              tx,
            })
          }
          await workspaceService.update({
            id,
            tx,
            data: { scheduledDeletionAt: now },
          })
        })
      } catch (err) {
        // The purge has already started; the workspace goes anyway.
        if (
          err instanceof ChatbotXException &&
          err.code === "workspaceDeletionStarted"
        ) {
          return { deleted: true }
        }
        throw err
      }
      await workspaceService.finalizeScheduledDeletion({
        actorId: workspace.ownerId,
        id,
      })
      return { deleted: true }
    })
  }

  async getWorkspace(idInput: string) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )
    const workspace = await officeActorRepository.findWorkspace(id)
    if (!workspace) {
      throw notFoundException("Workspace not found")
    }
    const members = await officeActorRepository.listWorkspaceMembers(id)

    return {
      id,
      name: workspace.name,
      owner:
        members.find((member) => member.userId === workspace.ownerId)?.sub ??
        null,
      scheduledForDeletion: Boolean(workspace.scheduledDeletionAt),
      members: members.map(({ sub, email, role, activated }) => ({
        sub,
        email,
        role,
        activated,
      })),
    }
  }

  /**
   * The workspace's default API token for OfficeActor's connector gateway,
   * which calls the public API (/api/v1) with it and keeps it in memory
   * only. It is ChatbotX's own default token (`resolveDefaultTokenPlaintext`,
   * which backs `{{api_key}}`): the only one whose plaintext ChatbotX can
   * recover, minted on first use as one `WorkspaceApiToken` row, with full
   * permission and every scope. Repeated calls return the same token until a
   * member deletes it in the settings; the next call then mints a new one.
   */
  async getConnectorToken(idInput: string) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )

    return await this.withWorkspaceLock(id, async () => {
      const workspace = await officeActorRepository.findWorkspace(id)
      if (!workspace) {
        throw notFoundException("Workspace not found")
      }
      if (workspace.scheduledDeletionAt) {
        throw conflictException(
          "The workspace is scheduled for deletion",
          "workspaceScheduledDeletion",
        )
      }
      const token = await workspaceApiTokenService.resolveDefaultTokenPlaintext(
        { workspaceId: id },
      )
      if (!token) {
        throw conflictException(
          "The default token cannot be recovered",
          "defaultTokenUnavailable",
        )
      }
      return { token }
    })
  }

  // Whose AI key the workspace uses, whether its default reply can answer when
  // the AI does not, and whether the bot answers at all right now: outside its
  // hours or switched off the worker stops before every automatic answer
  // (`workspaceService.isActiveNow`). Never the key itself.
  async getAiKey(idInput: string) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )
    if (!(await officeActorRepository.findWorkspace(id))) {
      throw notFoundException("Workspace not found")
    }
    const [openai, hasGemini, hasDefaultReply, workspace] = await Promise.all([
      officeActorRepository.findOpenaiKey(id),
      officeActorRepository.hasGeminiKey(id),
      officeActorRepository.hasRunnableDefaultReply(id),
      workspaceService.findForAuth({ id }),
    ])
    if (!workspace) {
      throw notFoundException("Workspace not found")
    }
    let state: OfficeActorAiKeyState = "none"
    if (openai?.officeActorKey) {
      state = "active"
    } else if (openai || hasGemini) {
      state = "own"
    }
    const { isActive, startTime, endTime, timezone } = workspace
    return {
      state,
      hasDefaultReply,
      bot: {
        isSwitchedOn: isActive,
        isActiveNow: workspaceService.isActiveNow(workspace),
        hours:
          startTime && endTime
            ? { from: startTime, to: endTime, timezone }
            : null,
      },
    }
  }

  /**
   * Stores OfficeActor's substitute key as the workspace's OpenAI key, so its
   * agents and its knowledge base run on OfficeActor's AI. A key of the
   * customer always wins: an OpenAI key stays untouched, and a workspace with
   * only a Gemini key stays on Gemini, because its knowledge base was embedded
   * with it and ChatbotX would prefer OpenAI from then on. Members do not take
   * the bridge's lock, so every write is conditional. ChatbotX's own connect
   * is not used: it verifies the key at OpenAI, and overwrites.
   */
  async saveAiKey(idInput: string, body: unknown) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )
    const { apiKey } = parseOfficeActorInput(
      officeActorAiKeyBodySchema,
      body,
      "AI key",
    )

    return await this.withWorkspaceLock(id, async () => {
      const workspace = await officeActorRepository.findWorkspace(id)
      if (!workspace) {
        throw notFoundException("Workspace not found")
      }
      if (workspace.scheduledDeletionAt) {
        throw conflictException(
          "The workspace is scheduled for deletion",
          "workspaceScheduledDeletion",
        )
      }
      if (!process.env.OPENAI_BASE_URL?.includes(AI_ROUTE_PATH)) {
        throw conflictException(
          "OPENAI_BASE_URL does not lead to OfficeActor's AI route",
          "aiRouteMissing",
        )
      }
      for (let attempt = 0; attempt < AI_KEY_ATTEMPTS; attempt++) {
        const state = await this.tryToSaveAiKey(id, apiKey)
        if (state) {
          return { state }
        }
      }
      throw conflictException("The AI key keeps changing", "aiKeyBusy")
    })
  }

  // Null when a member changed the connection meanwhile.
  private async tryToSaveAiKey(
    workspaceId: string,
    apiKey: string,
  ): Promise<OfficeActorAiKeyState | null> {
    const existing = await officeActorRepository.findOpenaiKey(workspaceId)
    if (existing) {
      if (!existing.officeActorKey) {
        return "own"
      }
      if (existing.officeActorKey === apiKey) {
        return "active"
      }
      const isReplaced = await officeActorRepository.replaceOfficeActorAiKey(
        workspaceId,
        apiKey,
      )
      return isReplaced ? "active" : null
    }
    if (await officeActorRepository.hasGeminiKey(workspaceId)) {
      return "own"
    }
    try {
      await connectAiProviderIntegration({
        table: integrationOpenaiModel,
        integrationType: "openai",
        input: { workspaceId, apiKey, ...AI_KEY_DEFAULTS },
        existing: null,
      })
      return "active"
    } catch (err) {
      if (isUniqueViolationError(err)) {
        return null
      }
      throw err
    }
  }

  async addMember(idInput: string, subInput: string) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )
    const sub = parseOfficeActorInput(officeActorSubSchema, subInput, "sub")

    return await this.withUserLock(sub, () =>
      this.withWorkspaceLock(id, async () => {
        const [user, workspace] = await Promise.all([
          officeActorRepository.findUserBySub(sub),
          officeActorRepository.findWorkspace(id),
        ])
        if (!user) {
          throw notFoundException("User not found")
        }
        if (!workspace) {
          throw notFoundException("Workspace not found")
        }
        if (workspace.scheduledDeletionAt) {
          throw conflictException(
            "The workspace is scheduled for deletion",
            "workspaceScheduledDeletion",
          )
        }
        if (!user.activated) {
          throw conflictException("The user is deactivated", "userDeactivated")
        }
        return await this.ensureMember(id, user.userId)
      }),
    )
  }

  async removeMember(idInput: string, subInput: string) {
    const id = parseOfficeActorInput(
      officeActorWorkspaceIdSchema,
      idInput,
      "workspace id",
    )
    const sub = parseOfficeActorInput(officeActorSubSchema, subInput, "sub")
    if (isOfficeActorAdminSub(sub)) {
      throw conflictException(
        "OfficeActor admins stay in every business workspace; deactivate the user instead",
        "officeActorAdmin",
      )
    }

    return await this.withWorkspaceLock(id, async () => {
      const user = await officeActorRepository.findUserBySub(sub)
      if (!user) {
        return { removed: false }
      }
      const memberships = await officeActorRepository.listMemberships({
        workspaceId: id,
        userId: user.userId,
      })
      if (memberships.some((membership) => isOwnerRole(membership.role))) {
        throw conflictException(
          "The owner cannot be removed from the workspace",
          "workspaceOwner",
        )
      }
      for (const membership of memberships) {
        await workspaceMemberService.delete({
          id: membership.id,
          workspaceId: id,
        })
      }
      // Without a workspace a user has nothing to do in ChatbotX, and
      // OfficeActor's login lets nobody in without one; ChatbotX would
      // otherwise give a signed-in user a workspace of their own.
      if (
        memberships.length > 0 &&
        (await officeActorRepository.listMembershipsOfUser(user.userId))
          .length === 0
      ) {
        await this.endSessions(user.userId)
      }
      return { removed: memberships.length > 0 }
    })
  }

  // The caller holds the workspace lock.
  private async ensureMember(workspaceId: string, userId: string) {
    const memberships = await officeActorRepository.listMemberships({
      workspaceId,
      userId,
    })
    const existing =
      memberships.find((membership) => isOwnerRole(membership.role)) ??
      memberships[0]
    if (existing) {
      return { role: existing.role, added: false }
    }

    await workspaceMemberService.create({
      data: {
        id: createId(),
        workspaceId,
        userId,
        role: workspaceMemberRoles.enum.agent,
        permissions: { ...FULL_WORKSPACE_MEMBER_PERMISSIONS },
        notificationTypes: MEMBER_NOTIFICATION_TYPES,
        notificationChannels: MEMBER_NOTIFICATION_CHANNELS,
      },
    })
    // As after accepting an invitation: the workspace shows up in the
    // member's list and the roster at once.
    await this.invalidateCacheTags([
      workspaceMemberCacheTag(userId),
      workspaceRosterCacheTag(workspaceId),
    ])
    return { role: workspaceMemberRoles.enum.agent, added: true }
  }

  // Removes every membership but ownership (a business keeps its workspace)
  // and closes the realtime connections of the kept ones.
  private async removeMemberships(userId: string) {
    const owned = new Set<string>()
    for (let pass = 0; pass < MEMBERSHIP_REMOVAL_PASSES; pass++) {
      const memberships =
        await officeActorRepository.listMembershipsOfUser(userId)
      const removable = new Set<string>()
      for (const membership of memberships) {
        if (isOwnerRole(membership.role)) {
          owned.add(membership.workspaceId)
        } else {
          removable.add(membership.workspaceId)
        }
      }
      if (removable.size === 0) {
        break
      }
      for (const workspaceId of removable) {
        await this.withWorkspaceLock(workspaceId, async () => {
          const rows = await officeActorRepository.listMemberships({
            workspaceId,
            userId,
          })
          for (const row of rows) {
            if (!isOwnerRole(row.role)) {
              // Also closes the member's realtime connections.
              await workspaceMemberService.delete({ id: row.id, workspaceId })
            }
          }
        })
      }
    }

    for (const workspaceId of owned) {
      await tryRevokeWorkspaceMemberRealtimeConnections({
        workspaceId,
        userId,
        reason: "deleted",
        errorMessage:
          "Failed to revoke a deactivated OfficeActor owner's realtime connections",
      })
    }
  }
}

export const officeActorBridgeService = new OfficeActorBridgeService()
