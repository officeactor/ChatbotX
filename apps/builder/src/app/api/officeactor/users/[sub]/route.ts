import { officeActorBridgeService } from "@chatbotx.io/business"
import type { NextRequest } from "next/server"
import {
  decodePathSegment,
  handleOfficeActorBridge,
  readJsonBody,
} from "@/lib/officeactor/bridge-route"

// Bridge for OfficeActor's backend (OFFICEACTOR-CHANGES.md): users by
// OfficeActor's `sub`.
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ sub: string }> }

const subOf = async (context: RouteContext) =>
  decodePathSegment((await context.params).sub)

export const GET = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.getUser(await subOf(context)),
  )

export const PUT = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.upsertUser(
      await subOf(context),
      await readJsonBody(request),
    ),
  )

export const DELETE = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.deactivateUser(await subOf(context)),
  )
