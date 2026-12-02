import { officeActorBridgeService } from "@chatbotx.io/business"
import type { NextRequest } from "next/server"
import {
  decodePathSegment,
  handleOfficeActorBridge,
  readJsonBody,
} from "@/lib/officeactor/bridge-route"

// Bridge for OfficeActor's backend (OFFICEACTOR-CHANGES.md): the workspace of
// a business, with the id OfficeActor chose; deleted with the business.
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ id: string }> }

const idOf = async (context: RouteContext) =>
  decodePathSegment((await context.params).id)

export const GET = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.getWorkspace(await idOf(context)),
  )

export const PUT = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.upsertWorkspace(
      await idOf(context),
      await readJsonBody(request),
    ),
  )

export const DELETE = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.deleteWorkspace(
      await idOf(context),
      await readJsonBody(request),
    ),
  )
