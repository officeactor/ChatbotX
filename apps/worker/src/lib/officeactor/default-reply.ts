import { triggerDefaultReplyFlow } from "../../integration/handlers/automated-response/default-reply"
import type {
  ReplyAIProvider,
  ReplyByAIProps,
} from "../../integration/handlers/automated-response/replies"

/**
 * The default reply of a rich-response agent that used a tool and then got no
 * usable answer (OFFICEACTOR-CHANGES.md → OfficeActor's AI). Since v2.4.0
 * upstream throws there, so that no second model repeats the tool, and the
 * customer reads nothing. An agent without rich response sends the default reply
 * itself at this point; this does the same with the same tracking.
 *
 * False when no default reply can run: upstream's error stays. The Global Router
 * passes none, so nothing changes there. A default reply limited to once per
 * period counts as handled within it, as the business set it.
 */
export const sendOfficeActorDefaultReply = async ({
  props,
  provider,
  startTime,
}: {
  props: ReplyByAIProps
  provider: ReplyAIProvider
  startTime: number
}): Promise<boolean> => {
  const { conversation, triggerMessageId } = props
  const result = await triggerDefaultReplyFlow({
    workspaceId: conversation.workspaceId,
    defaultReplyFlowId: props.defaultReplyFlowId,
    defaultReplyFrequency: props.defaultReplyFrequency,
    conversation,
    contactInbox: props.contactInbox,
    triggerMessageId,
    triggerMessageCreatedAt: props.triggerMessageCreatedAt,
    trackingContext: triggerMessageId
      ? {
          aiProvider: provider,
          conversationId: conversation.id,
          messageId: triggerMessageId,
          responseType: "flow",
          startTime,
          triggerType:
            props.trackingTriggerType ??
            "bot_response_ai_agent_default_reply_flow",
          workspaceId: conversation.workspaceId,
        }
      : undefined,
  })
  return result !== "skipped"
}
