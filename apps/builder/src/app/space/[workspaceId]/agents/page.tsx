import {
  quotaEnforcementService,
  workspaceService,
} from "@chatbotx.io/business"
import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import type { SearchParams } from "nuqs/server"
import { Suspense } from "react"
import { listWorkspaceMembers } from "@/features/workspace-members/queries"
import { getWorkspaceMembersSearchParamsCache } from "@/features/workspace-members/schema/query"
import { WorkspaceMembersTable } from "@/features/workspace-members/workspace-members-table"
import { assertCurrentUserCanAccessChatbot } from "@/lib/auth/utils"
// OfficeActor: OfficeActor decides the members, so no invitations.
import { isOfficeActorLoginEnabled } from "@/lib/officeactor/proxy"

export default async function AgentsPage(props: {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<SearchParams>
}) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  const searchParams = await props.searchParams
  const search = getWorkspaceMembersSearchParamsCache.parse(searchParams)

  await assertCurrentUserCanAccessChatbot(workspaceId)

  const promises = Promise.all([
    listWorkspaceMembers({
      ...search,
      workspaceId,
    }),
  ])

  const workspace = await workspaceService.findById({ id: workspaceId })
  const teamMembersAtLimit = await quotaEnforcementService.hasReachedLimit({
    userId: workspace.ownerId,
    metric: "teamMembers",
  })

  return (
    <Suspense>
      <WorkspaceMembersTable
        // OfficeActor: hides the invite button.
        hideInvitations={isOfficeActorLoginEnabled()}
        promises={promises}
        teamMembersAtLimit={teamMembersAtLimit}
      />
    </Suspense>
  )
}
