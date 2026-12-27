// OfficeActor's AI (OFFICEACTOR-CHANGES.md → OfficeActor's AI): OPENAI_BASE_URL
// leads every OpenAI request of this installation to OfficeActor's backend. That
// is meant for OfficeActor's substitute keys only; a key the customer connected
// goes to OpenAI itself. Any other OPENAI_BASE_URL works as upstream.
const OPENAI_URL = "https://api.openai.com/v1"
const SUBSTITUTE_KEY_PREFIX = "oa-ki-"

export const officeActorOwnKeySettings = (
  apiKey: string,
): { baseURL?: string } =>
  process.env.OPENAI_BASE_URL?.includes("/chatbot-ai/") &&
  !apiKey.startsWith(SUBSTITUTE_KEY_PREFIX)
    ? { baseURL: OPENAI_URL }
    : {}
