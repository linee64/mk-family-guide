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
import { cartSnapshot } from "@/lib/cart";
import { getItem } from "@/lib/menu";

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
  const snapshot = cartSnapshot(result.session);
  const res = NextResponse.json({
    reply: result.reply,
    cart: result.payload.cart,
    language: result.session.language,
    order: result.order
      ? { id: result.order.id, total: result.order.total, status: result.order.status }
      : null,
    dishes: result.payload.dishes.map((dish) => {
      const item = getItem(dish.id);
      return {
        id: dish.id,
        name: dish.name,
        restaurant: dish.restaurant,
        price_kzt: dish.price_kzt,
        note: dish.note,
        served_with_hot_pepper: item?.served_with_hot_pepper ?? false,
        is_spicy: item?.is_spicy ?? false,
      };
    }),
    delivery: snapshot.delivery,
    deliverySaving: result.payload.deliverySaving ?? null,
    warnings: result.payload.warnings,
    zone: snapshot.zone,
    rules: snapshot.rules,
  });
  res.cookies.set(WEB_COOKIE, signValue(sessionId), cookieOptions(60 * 60 * 24 * 7));
  return res;
}
