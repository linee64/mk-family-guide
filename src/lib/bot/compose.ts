import { formatKzt } from "../menu";
import type { EnginePayload, Lang } from "../types";

export function composeDeterministic(payload: EnginePayload, language: Lang): string {
  const lines: string[] = [];
  if (language === "kz") {
    lines.push("MK Family гиді.");
  }
  for (const r of payload.restaurants) {
    lines.push(`${r.name}: ${r.why}`);
  }
  for (const f of payload.facts) {
    if (!lines.includes(f)) lines.push(f);
  }
  if (payload.dishes.length && payload.action !== "unavailable") {
    for (const d of payload.dishes) {
      const row = `• ${d.name} — ${d.restaurant}, ${formatKzt(d.price_kzt)}`;
      if (!lines.some((l) => l.includes(d.name) && l.includes(d.restaurant))) lines.push(row);
    }
  }
  if (payload.totals?.subtotal != null) {
    lines.push(`Итого: ${formatKzt(payload.totals.subtotal)}.`);
    if (payload.totals.perPerson) lines.push(`На человека: ${formatKzt(payload.totals.perPerson)}.`);
  }
  if (payload.upsell) {
    lines.push(
      `Могу добавить ${payload.upsell.name} из ${payload.upsell.restaurant} за ${formatKzt(payload.upsell.price_kzt)}. Если не нужно — напишите «нет, спасибо».`,
    );
  }
  if (payload.deliverySaving && !lines.includes(payload.deliverySaving)) lines.push(payload.deliverySaving);
  for (const w of payload.warnings) {
    if (!lines.includes(w)) lines.push(w);
  }
  for (const r of payload.rulesApplied) lines.push(r);
  for (const q of payload.questions) lines.push(q);
  if (payload.orderId) lines.push(`Номер заказа: ${payload.orderId}. Оператор свяжется для подтверждения.`);
  return lines.filter(Boolean).join("\n");
}
