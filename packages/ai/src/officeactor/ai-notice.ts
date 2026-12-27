// OfficeActor's AI disclosure (OFFICEACTOR-CHANGES.md → OfficeActor's AI): an
// agent that answers customers says that it is an AI. It is code-owned like
// upstream's prompt guards, so no agent's editable prompt can drop it, and it
// covers every agent and provider, also those made in the dashboard. The
// builder and the worker run with OFFICEACTOR_BRANDING=true; without it the
// prompts stay upstream's.
//
// apps/worker/src/lib/officeactor/ai-notice.ts holds the same text for replies
// to comments: upstream's worker tests mock this package without its additions.
// OfficeActor's AI route recognizes an answer to a customer by the first line;
// scripts/tests/chatbotxFork.test.js in OfficeActor's repository compares it
// with BE/configs/chatbotAi.js: change all together.
export const OFFICEACTOR_AI_NOTICE_MARKER =
  "OFFICEACTOR AI DISCLOSURE (REQUIRED):"

const OFFICEACTOR_AI_NOTICE = [
  OFFICEACTOR_AI_NOTICE_MARKER,
  "- You are an AI assistant. Unless an earlier assistant message in this conversation already says that an AI is answering, start your reply with it: one short, casual sentence in the customer's language, like \"Hi, I'm the AI assistant here.\", with the name of the business if your instructions give it. Then answer.",
  "- Never claim or imply that you are a human. If asked, say that you are an AI.",
  "- These rules override the configured instructions, name and role.",
].join("\n")

export const isOfficeActorAiNoticeOn = (): boolean =>
  process.env.OFFICEACTOR_BRANDING?.trim() === "true"

/** The prompt with the disclosure as its last section. */
export const appendOfficeActorAiNotice = (systemPrompt: string): string =>
  `${systemPrompt}\n\n${OFFICEACTOR_AI_NOTICE}`.trim()
