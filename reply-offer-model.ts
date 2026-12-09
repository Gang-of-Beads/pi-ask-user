/**
 * The reply offer, shared by the pi extension that records it and the PI WEB card that draws it.
 *
 * Some gates accept only a message the person typed (an approval such as
 * "approve deploy <id>" is checked against the transcript as a real user message, never as a
 * tool result). The agent cannot answer for the person, so instead of asking them to copy the
 * phrase it offers the exact replies; PI WEB sends the chosen one as the reader's own message.
 * This module stays free of pi and DOM imports so both halves bundle it.
 */

export const REPLY_OFFER_TYPE = "ask-user-reply-offer";
export const REPLY_OFFER_MAX_REPLIES = 4;
export const REPLY_OFFER_MAX_REPLY_LENGTH = 500;

export interface ReplyOffer {
   readonly prompt: string | undefined;
   readonly replies: readonly string[];
}

export type ReplyOfferState =
   | { readonly kind: "open" }
   | { readonly kind: "sending"; readonly reply: string }
   | { readonly kind: "sent"; readonly reply: string }
   | { readonly kind: "superseded" };

export function normalizeReply(text: string): string {
   return text.replace(/\s+/g, " ").trim();
}

export function normalizeReplies(raw: readonly unknown[]): string[] {
   const seen = new Set<string>();
   const replies: string[] = [];
   for (const entry of raw) {
      if (typeof entry !== "string") continue;
      const reply = normalizeReply(entry);
      if (reply === "" || reply.length > REPLY_OFFER_MAX_REPLY_LENGTH || seen.has(reply)) continue;
      seen.add(reply);
      replies.push(reply);
   }
   return replies.slice(0, REPLY_OFFER_MAX_REPLIES);
}

export function readReplyOffer(payload: unknown): ReplyOffer | undefined {
   if (payload === null || typeof payload !== "object") return undefined;
   const record = payload as Record<string, unknown>;
   const rawReplies = record["replies"];
   if (!Array.isArray(rawReplies)) return undefined;
   const replies = normalizeReplies(rawReplies);
   if (replies.length === 0) return undefined;
   const rawPrompt = record["prompt"];
   const prompt = typeof rawPrompt === "string" && rawPrompt.trim() !== "" ? rawPrompt.trim() : undefined;
   return { prompt, replies };
}

/**
 * Where an offer stands, from what the reader said after it and the send in flight from this page.
 * The transcript decides: the first later message settles the offer, so a reload or another
 * browser sees the same verdict; a pending send only counts until the transcript catches up.
 */
export function replyOfferState(offer: ReplyOffer, followingUserTexts: readonly string[], pending: string | undefined): ReplyOfferState {
   const [first] = followingUserTexts;
   if (first !== undefined) {
      const said = normalizeReply(first);
      const reply = offer.replies.find((candidate) => candidate === said);
      return reply === undefined ? { kind: "superseded" } : { kind: "sent", reply };
   }
   if (pending !== undefined) return { kind: "sending", reply: pending };
   return { kind: "open" };
}
