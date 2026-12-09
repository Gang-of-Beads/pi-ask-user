/**
 * offer_reply: put exact replies in front of the person as buttons, without answering for them.
 *
 * ask_user returns the choice to the agent as a tool result. A gate that only trusts what the
 * person typed (an authorization phrase checked against the transcript) refuses that, by design.
 * offer_reply records the replies as a custom entry and returns at once; PI WEB draws the entry
 * as buttons that send the chosen reply as the reader's own message, and a terminal shows the
 * phrase to type. The agent then ends its turn and reads the person's next message.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "@sinclair/typebox";
import {
   normalizeReplies,
   readReplyOffer,
   REPLY_OFFER_MAX_REPLIES,
   REPLY_OFFER_MAX_REPLY_LENGTH,
   REPLY_OFFER_TYPE,
   type ReplyOffer,
} from "./reply-offer-model";

export interface ReplyOfferParams {
   prompt?: string;
   replies: string[];
}

export function replyOfferFromParams(params: ReplyOfferParams): ReplyOffer {
   const replies = normalizeReplies(Array.isArray(params.replies) ? params.replies : []);
   if (replies.length === 0) {
      throw new Error(
         `offer_reply needs 1-${REPLY_OFFER_MAX_REPLIES} non-empty replies of at most ${REPLY_OFFER_MAX_REPLY_LENGTH} characters, each the exact message the user would send.`,
      );
   }
   const prompt = typeof params.prompt === "string" && params.prompt.trim() !== "" ? params.prompt.trim() : undefined;
   return { prompt, replies };
}

export function replyOfferResultText(offer: ReplyOffer): string {
   const listed = offer.replies.map((reply) => `"${reply}"`).join(", ");
   return `Offered to the user as one-click replies: ${listed}. Nothing has been sent or approved yet. End your turn now and act only on the user's next message.`;
}

export function replyOfferLines(offer: ReplyOffer): string[] {
   const lines = offer.prompt === undefined ? [] : [offer.prompt];
   if (offer.replies.length === 1) return [...lines, `Reply with: ${offer.replies[0]}`];
   return [...lines, "Reply with one of:", ...offer.replies.map((reply) => `  ${reply}`)];
}

type EntryTheme = { fg: (color: "accent", text: string) => string };
type EntryRendererHost = {
   registerEntryRenderer?: (customType: string, renderer: (entry: { data?: unknown }, options: unknown, theme: EntryTheme) => Text | undefined) => void;
};

/** Pi draws custom entries, and PI WEB shows them, only when one has a renderer; hosts before entry renderers keep the tool result alone. */
function registerOfferEntryRenderer(host: EntryRendererHost): void {
   if (typeof host.registerEntryRenderer !== "function") return;
   host.registerEntryRenderer(REPLY_OFFER_TYPE, (entry, _options, theme) => {
      const offer = readReplyOffer(entry.data);
      if (offer === undefined) return undefined;
      return new Text(replyOfferLines(offer).map((line) => theme.fg("accent", line)).join("\n"), 0, 0);
   });
}

export function registerReplyOffer(pi: ExtensionAPI): void {
   const modelOnly: Record<string, unknown> = { exposure: "model-only" };
   pi.registerTool({
      ...modelOnly,
      name: "offer_reply",
      label: "Offer Reply",
      description:
         "Show the user exact replies as one-click buttons that send the chosen text as the user's own message. Use it when the user must reply with an exact phrase, such as an approval like 'approve deploy <id>', instead of asking them to copy and type it. It returns immediately and never answers for the user: end your turn afterwards and act on the user's next message.",
      promptSnippet: "Offer the user exact replies (such as an authorization phrase) as one-click buttons sent as their own message",
      promptGuidelines: [
         "When the user must reply with an exact phrase (an approval or authorization phrase such as 'approve deploy <id>'), call offer_reply with that phrase instead of asking them to copy it.",
         "Each offer_reply reply is the exact, complete message that will be sent; do not add punctuation, quotes or explanations to it.",
         "After offer_reply, end your turn. Treat nothing as approved until the user's next message says so.",
      ],
      executionMode: "sequential",
      parameters: Type.Object({
         prompt: Type.Optional(Type.String({ description: "One short line shown above the buttons, e.g. what the reply approves" })),
         replies: Type.Array(Type.String({ description: "The exact message sent when this button is pressed" }), {
            minItems: 1,
            maxItems: REPLY_OFFER_MAX_REPLIES,
            description: "1-4 exact replies, each sent verbatim as the user's message",
         }),
      }),

      async execute(_toolCallId, params) {
         const offer = replyOfferFromParams(params as ReplyOfferParams);
         pi.appendEntry(REPLY_OFFER_TYPE, offer);
         return {
            content: [{ type: "text", text: replyOfferResultText(offer) }],
            details: offer,
         };
      },

      renderCall(args, theme) {
         const replies = Array.isArray(args.replies) ? normalizeReplies(args.replies) : [];
         return new Text(theme.fg("toolTitle", theme.bold("offer_reply ")) + theme.fg("muted", replies.join(" | ")), 0, 0);
      },

      renderResult(result, _options, theme, context) {
         if (context?.isError) {
            const message = result.content?.map((part) => (part.type === "text" ? part.text : "")).join("\n").trim();
            return new Text(theme.fg("error", `✗ ${message || "offer_reply failed"}`), 0, 0);
         }
         return new Text(theme.fg("dim", "Waiting for the user's reply"), 0, 0);
      },
   });

   registerOfferEntryRenderer(pi as unknown as EntryRendererHost);
}
