import type { ChannelType } from "@chatbotx.io/database/partials"
import { clientEnv } from "@/lib/client-env"

/**
 * Channels OfficeActor does not offer (OFFICEACTOR-CHANGES.md → Personal
 * TikTok accounts). TikTok blocks automatic replies from personal accounts, so
 * a chatbot on that channel would look connected and answer nobody.
 */
const HIDDEN_CHANNELS: readonly ChannelType[] = ["tiktokPersonal"]

/**
 * OFFICEACTOR_WEB_URL, the switch of the Google Sheets hook as well. Read from
 * window.__ENV in the browser (the PublicEnvScript hook adds it) and from
 * process.env on the server, so this file is safe in client components.
 */
export const isOfficeActorHidingChannels = (): boolean =>
  Boolean(clientEnv("OFFICEACTOR_WEB_URL")?.trim())

/** Whether OfficeActor hides this channel from everybody, admins included. */
export const isHiddenByOfficeActor = (channel: string): boolean =>
  isOfficeActorHidingChannels() &&
  HIDDEN_CHANNELS.some((hidden) => hidden === channel)
