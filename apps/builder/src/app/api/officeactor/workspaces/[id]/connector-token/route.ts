import { officeActorBridgeService } from "@chatbotx.io/business"
import type { NextRequest } from "next/server"
import {
  decodePathSegment,
  handleOfficeActorBridge,
} from "@/lib/officeactor/bridge-route"

// Bridge for OfficeActor's backend (OFFICEACTOR-CHANGES.md): the workspace's
// default API token, with which OfficeActor's connector gateway calls the
// public API (/api/v1) for this workspace. Answers are never cached.
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ id: string }> }

export const GET = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.getConnectorToken(
      decodePathSegment((await context.params).id),
    ),
  )
