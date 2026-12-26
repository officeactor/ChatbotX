import { aiIntegrationService } from "@chatbotx.io/ai/server"
import { officeActorBridgeService } from "@chatbotx.io/business"
import type { NextRequest } from "next/server"
import {
  decodePathSegment,
  handleOfficeActorBridge,
  readJsonBody,
} from "@/lib/officeactor/bridge-route"

// Bridge for OfficeActor's backend (OFFICEACTOR-CHANGES.md): OfficeActor's
// substitute key for its AI route as the workspace's OpenAI key. GET names
// whose key the workspace uses, never the key. Answers are never cached.
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ id: string }> }

export const GET = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () =>
    officeActorBridgeService.getAiKey(
      decodePathSegment((await context.params).id),
    ),
  )

export const PUT = async (request: NextRequest, context: RouteContext) =>
  await handleOfficeActorBridge(request, async () => {
    const id = decodePathSegment((await context.params).id)
    const result = await officeActorBridgeService.saveAiKey(
      id,
      await readJsonBody(request),
    )
    // The worker reads the connection through this cache. Cleared after every
    // call, so a repeated one also mends an earlier failure. Here and not in
    // the service: the ai package depends on the business package.
    await aiIntegrationService.invalidateCache(id, "openai")
    return result
  })
