import { timingSafeEqual } from "node:crypto";
import { rateLimit } from "@/lib/auth";
import { handleTurn } from "@/lib/bot/handle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;

function json(body: Json, status = 200): Response {
  return Response.json(body, { status });
}

function asObject(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function str(value: unknown): string {
  return value === undefined || value === null ? "" : String(value).trim();
}

function tokenMatches(header: string | null, expected: string): boolean {
  const raw = (header ?? "").trim();
  const m = /^Bearer\s+(.+)$/i.exec(raw);
  const provided = m ? m[1].trim() : "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    timingSafeEqual(b, b);
    return false;
  }
  return timingSafeEqual(a, b);
}

// In-memory deduplication of Green-API message IDs (per serverless instance).
const DEDUP_TTL_MS = 10 * 60_000;
const DEDUP_MAX = 500;
const seen = new Map<string, number>();

function pruneSeen(now: number) {
  for (const [id, at] of seen) {
    if (now - at > DEDUP_TTL_MS) seen.delete(id);
  }
  while (seen.size > DEDUP_MAX) {
    const oldest = seen.keys().next().value;
    if (oldest === undefined) break;
    seen.delete(oldest);
  }
}

function isDuplicate(id: string): boolean {
  if (!id) return false;
  const now = Date.now();
  pruneSeen(now);
  const at = seen.get(id);
  if (at !== undefined && now - at <= DEDUP_TTL_MS) return true;
  seen.delete(id);
  seen.set(id, now);
  pruneSeen(now);
  return false;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

function isAllowedChat(chatId: string, allowedRaw: string): boolean {
  const entries = allowedRaw
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  if (entries.length === 0) return true;
  const chatDigits = digitsOnly(chatId.split("@")[0] ?? "");
  return entries.some((entry) => {
    if (entry === chatId) return true;
    const d = digitsOnly(entry.split("@")[0] ?? "");
    return d.length > 0 && d === chatDigits;
  });
}

function extractText(messageData: Json): string {
  const type = str(messageData.typeMessage);
  if (type === "textMessage") {
    return str(asObject(messageData.textMessageData).textMessage);
  }
  if (type === "extendedTextMessage" || type === "quotedMessage") {
    return str(asObject(messageData.extendedTextMessageData).text);
  }
  return "";
}

export async function GET() {
  return json({ ok: true, service: "mk-family-green-api" });
}

export async function POST(req: Request) {
  if (!rateLimit("green-api:global", 120, 60_000)) {
    return json({ ok: false, error: "rate-limited" }, 429);
  }

  const webhookToken = process.env.GREEN_API_WEBHOOK_TOKEN?.trim();
  if (webhookToken && !tokenMatches(req.headers.get("authorization"), webhookToken)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  let payload: Json;
  try {
    const parsed: unknown = JSON.parse(await req.text());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ ok: false, error: "invalid-json" }, 400);
    }
    payload = parsed as Json;
  } catch {
    return json({ ok: false, error: "invalid-json" }, 400);
  }

  const typeWebhook = payload.typeWebhook;
  if (typeWebhook !== "incomingMessageReceived") {
    return json({ ok: true, ignored: typeof typeWebhook === "string" ? typeWebhook : "unknown" });
  }

  const senderData = asObject(payload.senderData);
  const chatId = str(senderData.chatId);
  const senderName = str(senderData.senderName) || str(senderData.chatName);
  const idMessage = str(payload.idMessage);

  if (!chatId || !chatId.endsWith("@c.us")) {
    return json({ ok: true, ignored: "non-private-chat" });
  }

  const allowed = process.env.GREEN_API_ALLOWED_CHATS?.trim();
  if (allowed && !isAllowedChat(chatId, allowed)) {
    return json({ ok: true, ignored: "not-allowed" });
  }

  const text = extractText(asObject(payload.messageData));
  if (!text) {
    return json({ ok: true, ignored: "non-text" });
  }

  if (isDuplicate(idMessage)) {
    return json({ ok: true, ignored: "duplicate" });
  }

  if (!rateLimit("green-api:" + chatId, 30, 60_000)) {
    return json({ ok: false, error: "rate-limited" }, 429);
  }

  let reply: string;
  try {
    reply = (
      await handleTurn({
        sessionId: "wa:" + chatId,
        message: text.slice(0, 2000),
        channel: "whatsapp",
        profileName: senderName,
      })
    ).reply;
  } catch (err) {
    if (idMessage) seen.delete(idMessage);
    console.error("[green-api] handleTurn failed", err instanceof Error ? err.message : "unknown error");
    return json({ ok: false, error: "handle-failed" }, 500);
  }

  const apiUrl = (process.env.GREEN_API_URL ?? "").trim().replace(/\/$/, "");
  const idInstance = (process.env.GREEN_API_ID_INSTANCE ?? "").trim();
  const apiToken = (process.env.GREEN_API_API_TOKEN_INSTANCE ?? "").trim();
  if (!apiUrl || !idInstance || !apiToken) {
    console.warn("[green-api] not configured", {
      hasUrl: Boolean(apiUrl),
      hasIdInstance: Boolean(idInstance),
      hasToken: Boolean(apiToken),
    });
    return json({ ok: false, error: "green-api-not-configured" });
  }

  let res: Response;
  try {
    res = await fetch(`${apiUrl}/waInstance${encodeURIComponent(idInstance)}/sendMessage/${encodeURIComponent(apiToken)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId, message: reply }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    if (idMessage) seen.delete(idMessage);
    console.error("[green-api] sendMessage request failed", err instanceof Error ? err.name : "unknown error");
    return json({ ok: false, status: 0 }, 502);
  }

  if (!res.ok) {
    if (idMessage) seen.delete(idMessage);
    let body = "";
    try {
      body = (await res.text()).slice(0, 300);
      if (apiToken) body = body.split(apiToken).join("[redacted]");
    } catch {
      body = "";
    }
    console.error("[green-api] sendMessage failed", { status: res.status, body });
    return json({ ok: false, status: res.status }, 502);
  }

  return json({ ok: true, sent: true });
}
