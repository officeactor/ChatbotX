import {
  and,
  asc,
  type DatabaseClient,
  db,
  eq,
  inArray,
  isNull,
  like,
  sql,
} from "../../client"
import { ROOT_TENANT_ID } from "../../partials/shared"
import {
  accountModel,
  userModel,
  workspaceDeletionRecordModel,
  workspaceMemberModel,
  workspaceModel,
} from "../../schema"

// OfficeActor (officeactor.de) manages these accounts through its bridge
// (`packages/business/src/officeactor`). The Account row is the identity: its
// accountId holds OfficeActor's subject ("business:<id>", "creator:<id>",
// "admin:<id>"), the value OfficeActor's login returns as `sub`. A deactivated
// account keeps its row under a second providerId, so the link to the user
// survives without a schema change and no sign-in can use it.
export const OFFICEACTOR_PROVIDER_ID = "officeactor"
export const OFFICEACTOR_DEACTIVATED_PROVIDER_ID = "officeactor-deactivated"
const OFFICEACTOR_PROVIDER_IDS = [
  OFFICEACTOR_PROVIDER_ID,
  OFFICEACTOR_DEACTIVATED_PROVIDER_ID,
]

export type OfficeActorUserRow = {
  userId: string
  sub: string
  email: string
  name: string | null
  activated: boolean
}

export type OfficeActorWorkspaceRow = {
  id: string
  name: string
  ownerId: string
  scheduledDeletionAt: Date | null
}

export type OfficeActorMemberRow = {
  id: string
  userId: string
  role: string
  email: string
  sub: string | null
  activated: boolean
}

const officeActorAccountWhere = (sub: string) =>
  and(
    eq(accountModel.accountId, sub),
    inArray(accountModel.providerId, OFFICEACTOR_PROVIDER_IDS),
    eq(accountModel.tenantId, ROOT_TENANT_ID),
  )

const userIdsWithSubPrefix = (prefix: string, providerIds: string[]) =>
  db
    .select({ userId: accountModel.userId })
    .from(accountModel)
    .where(
      and(
        inArray(accountModel.providerId, providerIds),
        like(accountModel.accountId, `${prefix}%`),
      ),
    )

class OfficeActorRepository {
  // The Account table has no unique index, so always pick the oldest row
  // should a race ever have created two.
  async findUserBySub(
    sub: string,
    tx: DatabaseClient = db,
  ): Promise<OfficeActorUserRow | undefined> {
    const [row] = await tx
      .select({
        userId: accountModel.userId,
        sub: accountModel.accountId,
        providerId: accountModel.providerId,
        email: userModel.email,
        name: userModel.name,
      })
      .from(accountModel)
      .innerJoin(userModel, eq(userModel.id, accountModel.userId))
      .where(officeActorAccountWhere(sub))
      .orderBy(asc(accountModel.createdAt))
      .limit(1)
    if (!row) {
      return
    }
    const { providerId, ...user } = row
    return { ...user, activated: providerId === OFFICEACTOR_PROVIDER_ID }
  }

  // Emails are unique per tenant (`User_email_tenant_key`); better-auth stores
  // them lowercased, the comparison ignores case anyway.
  async findUserIdByEmail(
    email: string,
    tx: DatabaseClient = db,
  ): Promise<string | undefined> {
    const [row] = await tx
      .select({ id: userModel.id })
      .from(userModel)
      .where(
        and(
          eq(sql`lower(${userModel.email})`, email.toLowerCase()),
          eq(userModel.tenantId, ROOT_TENANT_ID),
        ),
      )
      .limit(1)
    return row?.id
  }

  // No password: OfficeActor users sign in through OfficeActor only. The
  // email counts as verified, otherwise better-auth's first sign-in would
  // revoke the user's accounts and sessions (revokeUnprovenAccountAccess).
  async insertUser(props: {
    sub: string
    email: string
    name: string
  }): Promise<string> {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(userModel)
        .values({
          email: props.email,
          name: props.name,
          emailVerified: true,
          tenantId: ROOT_TENANT_ID,
        })
        .returning({ id: userModel.id })
      if (!user) {
        throw new Error("Failed to create the OfficeActor user")
      }
      await tx.insert(accountModel).values({
        accountId: props.sub,
        providerId: OFFICEACTOR_PROVIDER_ID,
        userId: user.id,
        tenantId: ROOT_TENANT_ID,
      })
      return user.id
    })
  }

  async updateUser(
    userId: string,
    props: { email: string; name: string },
  ): Promise<void> {
    await db
      .update(userModel)
      .set({ email: props.email, name: props.name, emailVerified: true })
      .where(eq(userModel.id, userId))
  }

  async setActivated(
    userId: string,
    sub: string,
    activated: boolean,
  ): Promise<void> {
    await db
      .update(accountModel)
      .set({
        providerId: activated
          ? OFFICEACTOR_PROVIDER_ID
          : OFFICEACTOR_DEACTIVATED_PROVIDER_ID,
      })
      .where(and(eq(accountModel.userId, userId), officeActorAccountWhere(sub)))
  }

  async isDeactivated(userId: string): Promise<boolean> {
    const [row] = await db
      .select({ id: accountModel.id })
      .from(accountModel)
      .where(
        and(
          eq(accountModel.userId, userId),
          eq(accountModel.providerId, OFFICEACTOR_DEACTIVATED_PROVIDER_ID),
        ),
      )
      .limit(1)
    return Boolean(row)
  }

  // Whether any of the users is an OfficeActor user, active or deactivated.
  async hasOfficeActorAccount(userIds: string[]): Promise<boolean> {
    if (userIds.length === 0) {
      return false
    }
    const [row] = await db
      .select({ id: accountModel.id })
      .from(accountModel)
      .where(
        and(
          inArray(accountModel.userId, userIds),
          inArray(accountModel.providerId, OFFICEACTOR_PROVIDER_IDS),
        ),
      )
      .limit(1)
    return Boolean(row)
  }

  async listActiveAdminUserIds(): Promise<string[]> {
    const rows = await userIdsWithSubPrefix("admin:", [OFFICEACTOR_PROVIDER_ID])
    return [...new Set(rows.map((row) => row.userId))]
  }

  // The workspaces of OfficeActor's businesses (active or deactivated), the
  // only ones OfficeActor's admins join, unless scheduled for deletion.
  async listBusinessWorkspaceIds(): Promise<string[]> {
    const rows = await db
      .select({ id: workspaceModel.id })
      .from(workspaceModel)
      .where(
        and(
          inArray(
            workspaceModel.ownerId,
            userIdsWithSubPrefix("business:", OFFICEACTOR_PROVIDER_IDS),
          ),
          isNull(workspaceModel.scheduledDeletionAt),
        ),
      )
      .orderBy(asc(workspaceModel.id))
    return rows.map((row) => row.id)
  }

  async findWorkspace(
    id: string,
  ): Promise<OfficeActorWorkspaceRow | undefined> {
    const [row] = await db
      .select({
        id: workspaceModel.id,
        name: workspaceModel.name,
        ownerId: workspaceModel.ownerId,
        scheduledDeletionAt: workspaceModel.scheduledDeletionAt,
      })
      .from(workspaceModel)
      .where(eq(workspaceModel.id, id))
      .limit(1)
    return row
  }

  // Also counts workspaces awaiting purge, as the community limit does.
  async countWorkspacesOwnedBy(userId: string): Promise<number> {
    return await db.$count(workspaceModel, eq(workspaceModel.ownerId, userId))
  }

  // A purged workspace leaves this record behind; its id is never reused.
  async hasDeletionRecord(workspaceId: string): Promise<boolean> {
    const [row] = await db
      .select({ id: workspaceDeletionRecordModel.id })
      .from(workspaceDeletionRecordModel)
      .where(eq(workspaceDeletionRecordModel.workspaceId, workspaceId))
      .limit(1)
    return Boolean(row)
  }

  // WorkspaceMember has no unique (workspaceId, userId) index; callers hold
  // the bridge's workspace lock and handle every row of the pair.
  async listMemberships(props: {
    workspaceId: string
    userId: string
  }): Promise<Array<{ id: string; role: string }>> {
    return await db
      .select({ id: workspaceMemberModel.id, role: workspaceMemberModel.role })
      .from(workspaceMemberModel)
      .where(
        and(
          eq(workspaceMemberModel.workspaceId, props.workspaceId),
          eq(workspaceMemberModel.userId, props.userId),
        ),
      )
      .orderBy(asc(workspaceMemberModel.createdAt))
  }

  async listMembershipsOfUser(
    userId: string,
  ): Promise<Array<{ id: string; workspaceId: string; role: string }>> {
    return await db
      .select({
        id: workspaceMemberModel.id,
        workspaceId: workspaceMemberModel.workspaceId,
        role: workspaceMemberModel.role,
      })
      .from(workspaceMemberModel)
      .where(eq(workspaceMemberModel.userId, userId))
      .orderBy(asc(workspaceMemberModel.createdAt))
  }

  // The workspaces the user can open: not scheduled for deletion.
  async countOpenMemberships(userId: string): Promise<number> {
    const [row] = await db
      .select({
        count: sql<number>`count(distinct ${workspaceMemberModel.workspaceId})::int`,
      })
      .from(workspaceMemberModel)
      .innerJoin(
        workspaceModel,
        eq(workspaceModel.id, workspaceMemberModel.workspaceId),
      )
      .where(
        and(
          eq(workspaceMemberModel.userId, userId),
          isNull(workspaceModel.scheduledDeletionAt),
        ),
      )
    return row?.count ?? 0
  }

  async listWorkspaceMembers(
    workspaceId: string,
  ): Promise<OfficeActorMemberRow[]> {
    const rows = await db
      .select({
        id: workspaceMemberModel.id,
        userId: workspaceMemberModel.userId,
        role: workspaceMemberModel.role,
        email: userModel.email,
        sub: accountModel.accountId,
        providerId: accountModel.providerId,
      })
      .from(workspaceMemberModel)
      .innerJoin(userModel, eq(userModel.id, workspaceMemberModel.userId))
      .leftJoin(
        accountModel,
        and(
          eq(accountModel.userId, workspaceMemberModel.userId),
          inArray(accountModel.providerId, OFFICEACTOR_PROVIDER_IDS),
        ),
      )
      .where(eq(workspaceMemberModel.workspaceId, workspaceId))
      .orderBy(asc(workspaceMemberModel.createdAt))
    return rows.map(({ providerId, ...member }) => ({
      ...member,
      // Users outside OfficeActor, such as ChatbotX's demo account, have no
      // sub and count as active.
      activated: providerId !== OFFICEACTOR_DEACTIVATED_PROVIDER_ID,
    }))
  }
}

export const officeActorRepository = new OfficeActorRepository()
