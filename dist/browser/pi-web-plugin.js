// reply-offer-model.ts
var REPLY_OFFER_TYPE = "ask-user-reply-offer";
var REPLY_OFFER_MAX_REPLIES = 4;
var REPLY_OFFER_MAX_REPLY_LENGTH = 500;
function normalizeReply(text) {
  return text.replace(/\s+/g, " ").trim();
}
function normalizeReplies(raw) {
  const seen = new Set;
  const replies = [];
  for (const entry of raw) {
    if (typeof entry !== "string")
      continue;
    const reply = normalizeReply(entry);
    if (reply === "" || reply.length > REPLY_OFFER_MAX_REPLY_LENGTH || seen.has(reply))
      continue;
    seen.add(reply);
    replies.push(reply);
  }
  return replies.slice(0, REPLY_OFFER_MAX_REPLIES);
}
function readReplyOffer(payload) {
  if (payload === null || typeof payload !== "object")
    return;
  const record = payload;
  const rawReplies = record["replies"];
  if (!Array.isArray(rawReplies))
    return;
  const replies = normalizeReplies(rawReplies);
  if (replies.length === 0)
    return;
  const rawPrompt = record["prompt"];
  const prompt = typeof rawPrompt === "string" && rawPrompt.trim() !== "" ? rawPrompt.trim() : undefined;
  return { prompt, replies };
}
function replyOfferState(offer, followingUserTexts, pending) {
  const [first] = followingUserTexts;
  if (first !== undefined) {
    const said = normalizeReply(first);
    const reply = offer.replies.find((candidate) => candidate === said);
    return reply === undefined ? { kind: "superseded" } : { kind: "sent", reply };
  }
  if (pending !== undefined)
    return { kind: "sending", reply: pending };
  return { kind: "open" };
}

// web/pi-web-plugin.ts
function replyActionOf(view) {
  if (view.sendMessage !== undefined)
    return { verb: "send", run: view.sendMessage };
  if (view.insertIntoComposer !== undefined)
    return { verb: "insert", run: view.insertIntoComposer };
  return;
}
function offerKey(view, offer) {
  return JSON.stringify([view.sessionId, offer.prompt ?? null, offer.replies]);
}
function createReplyOfferRenderer(context) {
  const { html, ui } = context;
  const pending = new Map;
  function button(label, primary, disabled, run) {
    if (ui?.renderButton !== undefined)
      return ui.renderButton({ label, primary, disabled, run });
    return html`<button type="button" ?disabled=${disabled} @click=${run}>${label}</button>`;
  }
  function press(key, reply, action) {
    if (action.verb === "insert") {
      action.run(reply);
      return;
    }
    if (pending.has(key))
      return;
    pending.set(key, reply);
    Promise.resolve().then(() => action.run(reply)).catch(() => pending.delete(key));
  }
  function buttons(offer, key, action, state) {
    if (action === undefined) {
      return html`<p class="reply-offer-note">Reply with: ${offer.replies.map((reply) => html`<code>${reply}</code> `)}</p>`;
    }
    const busy = state.kind === "sending";
    return html`<div class="reply-offer-buttons" style="display:flex;flex-wrap:wrap;gap:8px">
         ${offer.replies.map((reply, index) => button(reply, index === 0, busy, () => press(key, reply, action)))}
      </div>`;
  }
  const settledWords = {
    open: () => {
      return;
    },
    sending: (state) => state.kind === "sending" ? `Sending "${state.reply}"…` : undefined,
    sent: (state) => state.kind === "sent" ? `Sent "${state.reply}"` : undefined,
    superseded: () => "Answered with another message"
  };
  return (view) => {
    const offer = readReplyOffer(view.payload);
    if (offer === undefined)
      return html`<p>This reply offer could not be read.</p>`;
    const key = offerKey(view, offer);
    const state = replyOfferState(offer, view.followingUserTexts ?? [], pending.get(key));
    if (state.kind === "sent" || state.kind === "superseded")
      pending.delete(key);
    const settled = state.kind === "sent" || state.kind === "superseded";
    const words = settledWords[state.kind](state);
    return html`<div class="reply-offer" style="display:flex;flex-direction:column;gap:8px">
         ${offer.prompt === undefined ? null : html`<p class="reply-offer-prompt" style="margin:0">${offer.prompt}</p>`}
         ${settled ? null : buttons(offer, key, replyActionOf(view), state)}
         ${words === undefined ? null : html`<small class="reply-offer-status">${words}</small>`}
      </div>`;
  };
}
var plugin = {
  apiVersion: 2,
  name: "Ask User",
  activate: (context) => ({
    contributions: {
      messageRenderers: [{ id: "reply-offer", tag: REPLY_OFFER_TYPE, render: createReplyOfferRenderer(context) }]
    }
  })
};
var pi_web_plugin_default = plugin;
export {
  pi_web_plugin_default as default,
  createReplyOfferRenderer
};
