import { NextResponse } from "next/server";
import {
  WEB_COOKIE,
  cookieOptions,
  newWebSessionId,
  readWebSessionId,
  signValue,
} from "@/lib/auth";
import { cartSnapshot } from "@/lib/cart";
import { getSession } from "@/lib/store";

export const runtime = "nodejs";

function publicSession(session: Awaited<ReturnType<typeof getSession>>) {
  if (!session || session.channel !== "web" || !session.id.startsWith("web-")) return null;
  const snapshot = cartSnapshot(session);
  return {
    language: session.language,
    cart: session.cart,
    cartView: snapshot.cart,
    delivery: snapshot.delivery,
    zone: snapshot.zone,
    rules: snapshot.rules,
    messages: session.messages,
  };
}

export async function GET(req: Request) {
  const id = readWebSessionId(req);
  if (!id) return NextResponse.json({ session: null });
  const session = await getSession(id);
  return NextResponse.json({ session: publicSession(session) });
}

export async function POST() {
  const sessionId = newWebSessionId();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(WEB_COOKIE, signValue(sessionId), cookieOptions(60 * 60 * 24 * 7));
  return res;
}
