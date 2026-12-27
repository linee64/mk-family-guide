import { NextResponse } from "next/server";
import {
  WEB_COOKIE,
  cookieOptions,
  newWebSessionId,
  rateLimit,
  readWebSessionId,
  signValue,
} from "@/lib/auth";
import { handleTurn } from "@/lib/bot/handle";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!rateLimit("chat:global", 180, 60_000)) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }
  const body = (await req.json()) as { message?: string; profileName?: string };
  const message = (body.message ?? "").trim();
  if (!message) return NextResponse.json({ error: "empty" }, { status: 400 });
  if (message.length > 2000) return NextResponse.json({ error: "too_long" }, { status: 400 });

  const sessionId = readWebSessionId(req) ?? newWebSessionId();
  if (!rateLimit(`chat:${sessionId}`, 30, 60_000)) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }
  const result = await handleTurn({
    sessionId,
    message,
    channel: "web",
    profileName: body.profileName,
  });
  const res = NextResponse.json({
    reply: result.reply,
    cart: result.payload.cart,
    language: result.session.language,
    order: result.order
      ? { id: result.order.id, total: result.order.total, status: result.order.status }
      : null,
  });
  res.cookies.set(WEB_COOKIE, signValue(sessionId), cookieOptions(60 * 60 * 24 * 7));
  return res;
}
