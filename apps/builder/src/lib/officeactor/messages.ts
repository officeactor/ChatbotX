import {
  isOfficeActorBrandingEnabled,
  OFFICEACTOR_PRODUCT_NAME,
} from "./branding"

const CHATBOTX = /ChatbotX/g

const renameIn = (messages: Record<string, unknown>) => {
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "string") {
      messages[key] = value.replace(CHATBOTX, OFFICEACTOR_PRODUCT_NAME)
    } else if (typeof value === "object" && value !== null) {
      renameIn(value as Record<string, unknown>)
    }
  }
}

/**
 * Calls ChatbotX "Chatbot" in every language's messages, in place, so that
 * texts a release adds are renamed as well and the 21 upstream message files
 * stay untouched. Nothing while the branding is off.
 */
export const renameChatbotX = (
  messagesByLocale: Record<string, Record<string, unknown>>,
): void => {
  if (!isOfficeActorBrandingEnabled()) {
    return
  }
  for (const messages of Object.values(messagesByLocale)) {
    renameIn(messages)
  }
}
