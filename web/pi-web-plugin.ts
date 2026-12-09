import type { MessageRendererViewModel, PiWebPlugin, PluginActivationContext } from "@gang-of-beads/pi-web-plugin-api/plugin-api";
import type { TemplateResult } from "lit";
import { readReplyOffer, REPLY_OFFER_TYPE, replyOfferState, type ReplyOffer, type ReplyOfferState } from "../reply-offer-model";

/**
 * Draws offer_reply's entries as buttons. A press sends the reply through the host's
 * `sendMessage`, the same path as typing it, so the message carries the reader's identity and a
 * gate that checks the transcript for a human message accepts it. Whether the offer is settled is
 * read from the transcript (`followingUserTexts`), so every page and every reload agrees.
 */

type SendAction = (text: string) => void | Promise<void>;

interface ReplyAction {
   readonly verb: "send" | "insert";
   readonly run: SendAction;
}

function replyActionOf(view: MessageRendererViewModel): ReplyAction | undefined {
   if (view.sendMessage !== undefined) return { verb: "send", run: view.sendMessage };
   if (view.insertIntoComposer !== undefined) return { verb: "insert", run: view.insertIntoComposer };
   return undefined;
}

function offerKey(view: MessageRendererViewModel, offer: ReplyOffer): string {
   return JSON.stringify([view.sessionId, offer.prompt ?? null, offer.replies]);
}

export function createReplyOfferRenderer(context: Pick<PluginActivationContext, "html" | "ui">) {
   const { html, ui } = context;
   const pending = new Map<string, string>();

   function button(label: string, primary: boolean, disabled: boolean, run: () => void): TemplateResult {
      if (ui?.renderButton !== undefined) return ui.renderButton({ label, primary, disabled, run });
      return html`<button type="button" ?disabled=${disabled} @click=${run}>${label}</button>`;
   }

   function press(key: string, reply: string, action: ReplyAction): void {
      if (action.verb === "insert") {
         void action.run(reply);
         return;
      }
      if (pending.has(key)) return;
      pending.set(key, reply);
      Promise.resolve()
         .then(() => action.run(reply))
         .catch(() => pending.delete(key));
   }

   function buttons(offer: ReplyOffer, key: string, action: ReplyAction | undefined, state: ReplyOfferState): TemplateResult {
      if (action === undefined) {
         return html`<p class="reply-offer-note">Reply with: ${offer.replies.map((reply) => html`<code>${reply}</code> `)}</p>`;
      }
      const busy = state.kind === "sending";
      return html`<div class="reply-offer-buttons" style="display:flex;flex-wrap:wrap;gap:8px">
         ${offer.replies.map((reply, index) => button(reply, index === 0, busy, () => press(key, reply, action)))}
      </div>`;
   }

   const settledWords: Record<ReplyOfferState["kind"], (state: ReplyOfferState) => string | undefined> = {
      open: () => undefined,
      sending: (state) => (state.kind === "sending" ? `Sending "${state.reply}"…` : undefined),
      sent: (state) => (state.kind === "sent" ? `Sent "${state.reply}"` : undefined),
      superseded: () => "Answered with another message",
   };

   return (view: MessageRendererViewModel): TemplateResult => {
      const offer = readReplyOffer(view.payload);
      if (offer === undefined) return html`<p>This reply offer could not be read.</p>`;
      const key = offerKey(view, offer);
      const state = replyOfferState(offer, view.followingUserTexts ?? [], pending.get(key));
      if (state.kind === "sent" || state.kind === "superseded") pending.delete(key);
      const settled = state.kind === "sent" || state.kind === "superseded";
      const words = settledWords[state.kind](state);
      return html`<div class="reply-offer" style="display:flex;flex-direction:column;gap:8px">
         ${offer.prompt === undefined ? null : html`<p class="reply-offer-prompt" style="margin:0">${offer.prompt}</p>`}
         ${settled ? null : buttons(offer, key, replyActionOf(view), state)}
         ${words === undefined ? null : html`<small class="reply-offer-status">${words}</small>`}
      </div>`;
   };
}

const plugin: PiWebPlugin = {
   apiVersion: 2,
   name: "Ask User",
   activate: (context) => ({
      contributions: {
         messageRenderers: [{ id: "reply-offer", tag: REPLY_OFFER_TYPE, render: createReplyOfferRenderer(context) }],
      },
   }),
};

export default plugin;
