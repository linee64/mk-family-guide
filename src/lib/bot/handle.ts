import { getSession, putSession } from "../store";
import type { Session, Slots, TurnResult } from "../types";
import { composeDeterministic } from "./compose";
import { runEngine } from "./engine";
import { llmCompose, llmParse } from "./llm";
import { detectLanguage, fold } from "./normalize";
import { mergeSlots, parseRules } from "./parse";
import { validateReply } from "./validate";

export function toWhatsAppText(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "*$1*");
}

export function stripInternalIds(text: string): string {
  return text
    .replace(/\s*\(MK\d{3}\)/gi, "")
    .replace(/\bid\s*MK\d{3}\b/gi, "")
    .replace(/\bMK\d{3}\b/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +\n/g, "\n")
    .trim();
}

function blankSlots(): Slots {
  return {
    allergies: [],
    noSpicy: false,
    quickOrder: false,
    groupOrder: false,
    checkout: false,
    confirm: false,
    declineUpsell: false,
    acceptUpsell: false,
    injection: false,
    greet: false,
    reset: false,
  };
}

export function createSession(id: string, channel: "web" | "whatsapp", profileName?: string): Session {
  const now = new Date().toISOString();
  return {
    id,
    channel,
    profileName,
    language: "ru",
    slots: blankSlots(),
    cart: [],
    messages: [],
    upsellDeclined: false,
    pendingProposalIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function handleTurn(opts: {
  sessionId: string;
  message: string;
  channel?: "web" | "whatsapp";
  profileName?: string;
  nowOverride?: string;
}): Promise<TurnResult> {
  const channel = opts.channel ?? "web";
  let session = (await getSession(opts.sessionId)) ?? createSession(opts.sessionId, channel, opts.profileName);
  if (opts.nowOverride) session.nowOverride = opts.nowOverride;
  if (opts.profileName) session.profileName = opts.profileName;

  const parsed = parseRules(opts.message);
  const llmSlots = await llmParse(opts.message);
  if (llmSlots) {
    parsed.slots = { ...llmSlots, ...parsed.slots };
  }
  session.language = parsed.language || detectLanguage(opts.message);
  if (parsed.slots.guestName) session.profileName = parsed.slots.guestName;
  if (parsed.slots.reset) {
    session = createSession(opts.sessionId, channel, opts.profileName);
    if (opts.nowOverride) session.nowOverride = opts.nowOverride;
  }
  session.slots = mergeSlots(session, parsed);

  const { payload, order } = await runEngine(session, parsed.folded || fold(opts.message), parsed.slots);
  payload.language = session.language;
  payload.cart = session.cart
    .map((line) => {
      const found = payload.cart.find((c) => c.id === line.itemId);
      return found;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  let reply = composeDeterministic(payload, session.language);
  const llmText = await llmCompose(payload, session.language);
  if (llmText) {
    const checked = validateReply(llmText, payload);
    if (checked.ok) reply = llmText;
  }
  const finalCheck = validateReply(reply, payload);
  if (!finalCheck.ok) reply = composeDeterministic(payload, session.language);
  reply = stripInternalIds(toWhatsAppText(reply));

  const at = new Date().toISOString();
  session.messages.push({ role: "user", text: opts.message, at });
  session.messages.push({ role: "assistant", text: reply, at });
  session.updatedAt = at;
  await putSession(session);
  return { reply, session, payload, order };
}
