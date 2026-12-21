import { platformCredentialService } from "@chatbotx.io/business"
import { availableInstagramLoginTypes } from "@chatbotx.io/integration-instagram/apis/login-type"
import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import { InstagramManage } from "@/features/integration-instagram/components/instagram-manage"
import { listIntegrationInstagrams } from "@/features/integration-instagram/queries"
import { requireVisibleChannel } from "@/lib/workspace/require-visible-channel"
import { resolveChannelCreatable } from "@/lib/workspace/resolve-channel-creatable"

export default async function SettingChannelInstagramPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const params = await props.params

  const workspaceId = getIdFromParams(params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  const policy = await requireVisibleChannel(workspaceId, "instagram")
  const credential = await platformCredentialService.resolveForOwner({
    ownerId: policy.ownerId,
    type: "instagram",
  })
  // OfficeActor: without an Instagram Login app (Meta offers none to new apps)
  // the Facebook card stands in, so accounts connected through their Page stay
  // listed and can be added or disconnected (OFFICEACTOR-CHANGES.md → Instagram).
  const officeActorFacebookCard = credential
    ? null
    : await platformCredentialService.resolveForOwner({
        ownerId: policy.ownerId,
        type: "instagramFacebook",
      })
  const officeActorProps: Partial<Parameters<typeof InstagramManage>[0]> =
    officeActorFacebookCard
      ? { publicConfig: officeActorFacebookCard.publicConfig }
      : {}
  const promises = Promise.all([
    listIntegrationInstagrams({
      workspaceId: params.workspaceId,
    }),
  ])
  const canCreate = await resolveChannelCreatable(workspaceId, "instagram")

  return (
    <InstagramManage
      canCreate={canCreate}
      loginTypes={
        credential ? availableInstagramLoginTypes(credential.config) : []
      }
      promises={promises}
      publicConfig={credential?.publicConfig ?? null}
      {...officeActorProps}
      workspaceId={workspaceId}
    />
  )
}
