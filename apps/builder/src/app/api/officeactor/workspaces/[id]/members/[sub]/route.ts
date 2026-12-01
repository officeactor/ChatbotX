import { officeActorBridgeService } from "@chatbotx.io/business"
import type { NextRequest } from "next/server"
import {
  decodePathSegment,
  handleOfficeActorBridge,
} from "@/lib/officeactor/bridge-route"

// Bridge for OfficeActor's backend (OFFICEACTOR-CHANGES.md): memberships of
// creators and admins in a business's workspace.
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ id: string; sub: string }> }

const paramsOf = async (context: RouteContext) => {
  const { id, sub } = await context.params
  return { id: decodePathSegment(id), sub: decodePathSegment(sub) }
}

export const PUT = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () => {
    const { id, sub } = await paramsOf(context)
    return await officeActorBridgeService.addMember(id, sub)
  })

export const DELETE = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () => {
    const { id, sub } = await paramsOf(context)
    return await officeActorBridgeService.removeMember(id, sub)
  })
