"use server"

import { integrationGoogleSheetService } from "@chatbotx.io/business"
import type { GoogleSheetsAuthValue } from "@chatbotx.io/integration-google-sheets"
import {
  type WorkspaceIdRequestParams,
  workspaceIdrequestParams,
} from "@/features/common/schema"
import { workspaceActionClient } from "@/lib/safe-action"

export type GoogleSheetPickerSettings = {
  apiKey: string
  /** The Cloud project number: Google gives the chosen file to this app. */
  appId: string
  clientId: string
  /** The connected Google account: only its choices reach the Chatbot. */
  email: string | undefined
}

/**
 * OfficeActor: what the browser needs to open Google's picker, or null without
 * an API key or a connected account. The stored tokens stay on the server: with
 * them every member could list the Drive of whoever connected the account. The
 * browser asks Google for a token of its own instead.
 */
export const getGoogleSheetPickerSettingsAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .action(
    async ({
      bindArgsParsedInputs: [workspaceId],
    }: {
      bindArgsParsedInputs: WorkspaceIdRequestParams
    }): Promise<GoogleSheetPickerSettings | null> => {
      const apiKey = process.env.OFFICEACTOR_GOOGLE_PICKER_API_KEY?.trim()
      const integration =
        await integrationGoogleSheetService.findByWorkspaceId(workspaceId)
      if (!(apiKey && integration)) {
        return null
      }
      const { clientId, metadata } = integration.auth as GoogleSheetsAuthValue
      return {
        apiKey,
        // "<project number>-<random>.apps.googleusercontent.com"
        appId: clientId.split("-")[0] ?? "",
        clientId,
        email: metadata?.email,
      }
    },
  )
