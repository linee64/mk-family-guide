import { formatKzt } from "../menu";
import type { EnginePayload, Lang } from "../types";

const KZ_PHRASES: Array<[RegExp, string]> = [
  [/^Самовывоз или доставка\?$/i, "Алып кету ме, әлде жеткізу ме? (Самовывоз или доставка?)"],
  [/^Собрать это в заказ\?$/i, "Себетке қосайын ба?"],
  [/^Добавить в заказ или оформить\?$/i, "Себетке қосайын ба, әлде рәсімдейміз бе?"],
  [/^Оформляем\?$/i, "Рәсімдейміз бе?"],
  [/^Оформляем самовывоз или доставку\?$/i, "Алып кету ме, әлде жеткізу ме? (Самовывоз или доставка?)"],
  [/^Подтверждаете заказ\?$/i, "Тапсырысты растайсыз ба?"],
  [/^Напишите адрес доставки\.$/i, "Жеткізу мекенжайын жазыңыз."],
  [/^Оплата: Kaspi, карта или наличные\?$/i, "Төлем: Kaspi, карта немесе қолма-қол ақша?"],
  [/^На сколько человек готовим\?$/i, "Неше адамға дайындаймыз?"],
  [/^Острое можно или лучше без острого\?$/i, "Ащы бола ма, әлде ащы емес пе?"],
];

function kzQuestion(q: string): string {
  for (const [re, kz] of KZ_PHRASES) if (re.test(q.trim())) return kz;
  return q;
}

export function composeDeterministic(payload: EnginePayload, language: Lang): string {
  const kz = language === "kz";
  const lines: string[] = [];
  if (kz) {
    lines.push("Мен Арман — MK Family мейрамханаларының AI-гидімін.");
    if (payload.dishes.length && payload.action !== "unavailable") lines.push("Ұсыныс:");
  }
  for (const r of payload.restaurants) {
    lines.push(r.name + ": " + r.why);
  }
  for (const f of payload.facts) {
    if (!lines.includes(f)) lines.push(f);
  }
  if (payload.dishes.length && payload.action !== "unavailable") {
    if (kz) lines.push("Тағамдар:");
    for (const d of payload.dishes) {
      const row = "• " + d.name + " — " + d.restaurant + ", " + formatKzt(d.price_kzt);
      if (!lines.some((l) => l.includes(d.name) && l.includes(d.restaurant))) lines.push(row);
    }
  }
  if (payload.totals?.subtotal != null) {
    lines.push((kz ? "Жалпы сомасы: " : "Итого: ") + formatKzt(payload.totals.subtotal) + ".");
    if (payload.totals.perPerson) lines.push((kz ? "Бір адамға: " : "На человека: ") + formatKzt(payload.totals.perPerson) + ".");
  }
  if (payload.upsell) {
    lines.push(
      kz
        ? payload.upsell.name + " (" + payload.upsell.restaurant + ", " + formatKzt(payload.upsell.price_kzt) + ") қосайын ба? Керек болмаса — «жоқ» деп жазыңыз."
        : "Могу добавить " + payload.upsell.name + " из " + payload.upsell.restaurant + " за " + formatKzt(payload.upsell.price_kzt) + ". Если не нужно — напишите «нет, спасибо».",
    );
  }
  if (payload.deliverySaving && !lines.includes(payload.deliverySaving)) lines.push(payload.deliverySaving);
  for (const w of payload.warnings) {
    const line = kz && !/^Ескерту/.test(w) ? "Ескерту: " + w : w;
    if (!lines.includes(line)) lines.push(line);
  }
  for (const r of payload.rulesApplied) lines.push(r);
  for (const q of payload.questions) lines.push(kz ? kzQuestion(q) : q);
  if (payload.orderId) {
    lines.push(
      kz
        ? "Тапсырыс нөмірі: " + payload.orderId + ". Растау үшін оператор хабарласады."
        : "Номер заказа: " + payload.orderId + ". Оператор свяжется для подтверждения.",
    );
  }
  return lines.filter(Boolean).join("\n");
}
