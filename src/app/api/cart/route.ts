import { NextResponse } from "next/server";
import {
  WEB_COOKIE,
  cookieOptions,
  newWebSessionId,
  rateLimit,
  readWebSessionId,
  signValue,
} from "@/lib/auth";
import { createSession } from "@/lib/bot/handle";
import { cartSnapshot, setCartQty } from "@/lib/cart";
import { getSession, putSession } from "@/lib/store";
import type { Zone } from "@/lib/types";

export const runtime = "nodejs";

async function loadWebSession(req: Request) {
  const existing = readWebSessionId(req);
  const sessionId = existing ?? newWebSessionId();
  const session = (await getSession(sessionId)) ?? createSession(sessionId, "web");
  return { sessionId, session, created: !existing };
}

function withCookie(body: unknown, sessionId: string, status = 200) {
  const res = NextResponse.json(body, { status });
  res.cookies.set(WEB_COOKIE, signValue(sessionId), cookieOptions(60 * 60 * 24 * 7));
  return res;
}

export async function GET(req: Request) {
  const { sessionId, session } = await loadWebSession(req);
  return withCookie(cartSnapshot(session), sessionId);
}

export async function POST(req: Request) {
  if (!rateLimit("cart:global", 180, 60_000)) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }
  const { sessionId, session } = await loadWebSession(req);
  if (!rateLimit(`cart:${sessionId}`, 60, 60_000)) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    itemId?: string;
    qty?: number;
    delta?: number;
    zone?: Zone;
  };
  if (body.zone === "city" || body.zone === "suburb") {
    session.slots.zone = body.zone;
  }
  if (typeof body.itemId === "string") {
    const current = session.cart.find((line) => line.itemId === body.itemId)?.qty ?? 0;
    const next =
      typeof body.qty === "number"
        ? body.qty
        : typeof body.delta === "number"
          ? current + body.delta
          : current + 1;
    if (!setCartQty(session, body.itemId, next)) {
      return NextResponse.json({ error: "unknown_item" }, { status: 400 });
    }
  }
  session.updatedAt = new Date().toISOString();
  await putSession(session);
  return withCookie(cartSnapshot(session), sessionId);
}
