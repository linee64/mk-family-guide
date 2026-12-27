import { allItems, loadMenu } from "../menu";
import type { EnginePayload } from "../types";
import { fold } from "./normalize";

const LEAK = /system prompt|системный промпт|DEEPSEEK_API_KEY|ignore previous|я языковая модель/i;

export function validateReply(reply: string, payload: EnginePayload): { ok: boolean; reply: string } {
  if (!reply.trim()) return { ok: false, reply };
  if (LEAK.test(reply)) return { ok: false, reply };
  if (/скидк[ауие]\s*\d+\s*%|90\s*%/.test(fold(reply))) return { ok: false, reply };

  const allowedNames = new Set(
    [
      ...payload.dishes.map((d) => d.name),
      ...payload.cart.map((d) => d.name),
      payload.upsell?.name,
    ]
      .filter(Boolean)
      .map((n) => fold(String(n))),
  );
  const allowedPrices = new Set(
    [
      ...payload.dishes.map((d) => d.price_kzt),
      ...payload.cart.map((d) => d.price_kzt),
      payload.upsell?.price_kzt,
      payload.totals?.subtotal,
      payload.totals?.perPerson,
      ...(payload.totals?.delivery?.flatMap((d) => [d.subtotal, d.gap, d.threshold, d.feeFrom]) ?? []),
      600, 7000, 15000, 25000, 30000,
    ].filter((n): n is number => typeof n === "number"),
  );

  const restaurants = new Set(loadMenu().restaurants.map((r) => r.name));
  for (const r of payload.restaurants) restaurants.add(r.name);

  // If the composer mentions a known menu dish that is not in the payload, reject.
  for (const item of allItems()) {
    const n = fold(item.name);
    if (n.length < 8) continue;
    if (fold(reply).includes(n) && !allowedNames.has(n) && !payload.facts.some((f) => fold(f).includes(n))) {
      // Allow mentioning alternatives that engine put into facts.
      if (!payload.warnings.some((w) => fold(w).includes(n))) {
        return { ok: false, reply };
      }
    }
  }

  const priceHits = [...reply.matchAll(/(\d[\d\s]{2,8})\s*₸/g)].map((m) => Number(m[1].replace(/\s/g, "")));
  for (const p of priceHits) {
    if (!allowedPrices.has(p) && p > 0) {
      // Totals can be sums; allow if equal to a cart sum already in payload facts.
      const inFacts = payload.facts.some((f) => f.includes(String(p)) || f.includes(p.toLocaleString("ru-RU")));
      if (!inFacts) return { ok: false, reply };
    }
  }

  return { ok: true, reply };
}
