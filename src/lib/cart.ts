import { getItem, loadMenu } from "./menu";
import type { DeliveryQuote, Session, Zone } from "./types";

export type CartViewLine = {
  id: string;
  name: string;
  restaurant: string;
  qty: number;
  price_kzt: number;
  served_with_hot_pepper: boolean;
  is_spicy: boolean;
};

export function cartView(session: Session): CartViewLine[] {
  return session.cart
    .map((line) => {
      const item = getItem(line.itemId);
      if (!item) return null;
      return {
        id: item.id,
        name: item.name,
        restaurant: item.restaurant,
        qty: line.qty,
        price_kzt: item.price_kzt,
        served_with_hot_pepper: item.served_with_hot_pepper,
        is_spicy: item.is_spicy,
      };
    })
    .filter((x): x is CartViewLine => Boolean(x));
}

export function cartSubtotal(session: Session): number {
  return cartView(session).reduce((s, l) => s + l.price_kzt * l.qty, 0);
}

export function quoteDelivery(session: Session, zone: Zone = session.slots.zone ?? "city"): DeliveryQuote[] {
  const menu = loadMenu();
  const threshold = zone === "suburb" ? menu.delivery.free_from_suburb_kzt : menu.delivery.free_from_city_kzt;
  const byRest = new Map<string, number>();
  for (const line of cartView(session)) {
    byRest.set(line.restaurant, (byRest.get(line.restaurant) ?? 0) + line.price_kzt * line.qty);
  }
  return [...byRest.entries()].map(([restaurant, subtotal]) => {
    const free = subtotal >= threshold;
    const gap = Math.max(0, threshold - subtotal);
    return {
      restaurant,
      subtotal,
      threshold,
      free,
      gap,
      feeFrom: menu.delivery.courier_from_kzt,
      feeNote: free
        ? `Бесплатная доставка из ${restaurant}: сумма ${subtotal} ≥ ${threshold}.`
        : `До бесплатной доставки из ${restaurant} не хватает ${gap} (порог ${threshold}). Курьер от ${menu.delivery.courier_from_kzt} ₸, сумму подтвердит оператор.`,
    };
  });
}

export function deliveryRules() {
  const menu = loadMenu();
  return {
    hours: menu.delivery.hours,
    opens: menu.delivery.opens,
    closes: menu.delivery.closes,
    courier_from_kzt: menu.delivery.courier_from_kzt,
    free_from_city_kzt: menu.delivery.free_from_city_kzt,
    free_from_suburb_kzt: menu.delivery.free_from_suburb_kzt,
    suburb: menu.delivery.suburb,
    min_minutes: menu.delivery.min_minutes,
    pickup: menu.delivery.pickup,
    final_price: menu.delivery.final_price ?? "итоговую цену уточняет оператор",
  };
}

export function setCartQty(session: Session, itemId: string, qty: number): boolean {
  const item = getItem(itemId);
  if (!item) return false;
  const next = Math.max(0, Math.min(20, Math.round(qty)));
  const idx = session.cart.findIndex((line) => line.itemId === itemId);
  if (next === 0) {
    if (idx >= 0) session.cart.splice(idx, 1);
    return true;
  }
  if (idx >= 0) session.cart[idx].qty = next;
  else session.cart.push({ itemId, qty: next });
  return true;
}

export function cartSnapshot(session: Session) {
  const zone = session.slots.zone ?? "city";
  return {
    cart: cartView(session),
    subtotal: cartSubtotal(session),
    zone,
    delivery: quoteDelivery(session, zone),
    deliveryCity: quoteDelivery(session, "city"),
    deliverySuburb: quoteDelivery(session, "suburb"),
    rules: deliveryRules(),
  };
}
