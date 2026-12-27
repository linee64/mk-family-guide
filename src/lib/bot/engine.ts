import {
  allItems,
  cheapestMains,
  formatKzt,
  getItem,
  isMainDish,
  itemsByRestaurant,
  loadMenu,
  searchItems,
  detectRestaurant,
} from "../menu";
import {
  aktobeClock,
  earliestReadyMinutes,
  formatMinutes,
  isDeliveryOpen,
  nextDeliverySlot,
  offeredReadyMinutes,
  parseHHMM,
  pickupPossible,
  restaurantOpenNow,
} from "../hours";
import { addLostDemand, addOrder, listRules, newId } from "../store";
import type {
  CartLine,
  DeliveryQuote,
  EnginePayload,
  MenuItem,
  Order,
  OrderWarning,
  Session,
  Slots,
} from "../types";
import { applyRules } from "./rules";
import { fold } from "./normalize";

function payloadBase(session: Session, action: string): EnginePayload {
  return {
    language: session.language,
    action,
    facts: [],
    dishes: [],
    restaurants: [],
    cart: cartView(session),
    questions: [],
    warnings: [],
    rulesApplied: [],
  };
}

function cartView(session: Session) {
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
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
}

function cartSubtotal(session: Session): number {
  return cartView(session).reduce((s, l) => s + l.price_kzt * l.qty, 0);
}

function addToCart(session: Session, itemId: string, qty = 1) {
  const existing = session.cart.find((c) => c.itemId === itemId);
  if (existing) existing.qty += qty;
  else session.cart.push({ itemId, qty });
}

function dishFact(item: MenuItem, note?: string) {
  return {
    id: item.id,
    name: item.name,
    restaurant: item.restaurant,
    price_kzt: item.price_kzt,
    note,
  };
}

function itemWarnings(item: MenuItem, slots: Slots): string[] {
  const w: string[] = [];
  if (item.served_with_hot_pepper) {
    w.push(
      `⚠️ ${item.name}: блюдо неострое, но подаётся с острым перцем отдельно. Можно попросить без перца.`,
    );
  }
  if (item.is_spicy) {
    w.push(`${item.name} отмечено как острое: ${item.spiciness_note || "острое"}.`);
  }
  if (item.name_description_conflict) {
    w.push(`⚠️ Расхождение в описании у ${item.name}: ${item.conflict_note}`);
  }
  if (slots.allergies.length) {
    w.push(
      "По аллергии я не могу гарантировать состав: описания с сайта неполные. Оператор уточнит на кухне.",
    );
  }
  return w;
}

function quoteDelivery(session: Session): DeliveryQuote[] {
  const menu = loadMenu();
  const zone = session.slots.zone ?? "city";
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
        ? `Бесплатная доставка из ${restaurant}: сумма ${formatKzt(subtotal)} ≥ ${formatKzt(threshold)}.`
        : `До бесплатной доставки из ${restaurant} не хватает ${formatKzt(gap)} (порог ${formatKzt(threshold)}). Курьер от ${formatKzt(menu.delivery.courier_from_kzt)}, сумму подтвердит оператор.`,
    };
  });
}

function pickRestaurants(slots: Slots): Array<{ name: string; why: string }> {
  if (slots.restaurant) {
    const r = loadMenu().restaurants.find((x) => x.name === slots.restaurant);
    return r ? [{ name: r.name, why: `${r.name} — ${r.cuisine}.` }] : [];
  }
  if (slots.cuisine === "азиатская") {
    return [
      { name: "Wok Point", why: "Wok Point — паназиатская кухня: воки, роллы, том-ям." },
      { name: "Afsona Family", why: "В Afsona Family есть японская линейка роллов, если захотите сравнить." },
    ];
  }
  if (slots.cuisine === "казахская") {
    return [{ name: "Sarqyt", why: "Sarqyt — казахская национальная кухня." }];
  }
  if (slots.cuisine === "турецкая") {
    return [{ name: "Taksim Fast Food", why: "Taksim Fast Food — турецкий фастфуд: донер, дурум, пиде." }];
  }
  if (slots.cuisine === "десерты") {
    return [{ name: "NAN Cakes&Bakes", why: "NAN Cakes&Bakes — пекарня с десертами и лимонадами." }];
  }
  if (slots.cuisine === "восточная") {
    return [{ name: "AFSONA", why: "AFSONA — восточная кухня: плов, лагман, мангал." }];
  }
  if (slots.cuisine === "кофейня") {
    return [{ name: "Traveler's Coffee", why: "Traveler's Coffee — кофейня, здесь же авторский чай." }];
  }
  return [
    { name: "AFSONA", why: "AFSONA подойдёт для сытного восточного обеда." },
    { name: "Taksim Fast Food", why: "Taksim Fast Food — быстрый турецкий фастфуд, если нужен простой заказ." },
  ];
}

function mainsFor(restaurant: string, slots: Slots, budgetEach?: number): MenuItem[] {
  return itemsByRestaurant(restaurant)
    .filter((i) => {
      if (i.upsell_kind) return false;
      if (["Соусы", "Хлеб", "Гарнир", "Гарниры"].includes(i.category)) return false;
      if (slots.noSpicy || slots.spicy === false) {
        if (i.is_spicy) return false;
      }
      if (slots.spicy === true && !i.is_spicy) return false;
      if (budgetEach && i.price_kzt > budgetEach) return false;
      return i.price_kzt >= 990;
    })
    .sort((a, b) => a.price_kzt - b.price_kzt);
}

function proposeSet(restaurant: string, slots: Slots): MenuItem[] {
  const people = slots.headcount ?? 1;
  const budget = slots.budgetKzt ?? 7000;
  const pool = mainsFor(restaurant, slots, Math.floor(budget / people) + 500);
  const picked: MenuItem[] = [];
  let sum = 0;
  for (const item of pool) {
    if (picked.length >= people) break;
    if (sum + item.price_kzt <= budget) {
      picked.push(item);
      sum += item.price_kzt;
    }
  }
  if (!picked.length && pool[0] && pool[0].price_kzt <= budget) picked.push(pool[0]);
  return picked;
}

function chooseUpsell(session: Session): MenuItem | undefined {
  if (session.upsellDeclined) return undefined;
  const restaurants = [...new Set(cartView(session).map((c) => c.restaurant))];
  if (restaurants.length !== 1) return undefined;
  const rest = loadMenu().restaurants.find((r) => r.name === restaurants[0]);
  if (!rest) return undefined;
  const budget = session.slots.budgetKzt;
  const subtotal = cartSubtotal(session);
  const ids = [...rest.upsell.drink, ...rest.upsell.dessert, ...rest.upsell.salad, ...rest.upsell.side];
  const candidates = ids
    .map((id) => getItem(id)!)
    .filter(Boolean)
    .filter((i) => !session.cart.some((c) => c.itemId === i.id))
    .filter((i) => {
      if (session.slots.noSpicy && i.is_spicy) return false;
      if (budget && subtotal + i.price_kzt > budget) {
        const zone = session.slots.zone ?? "city";
        const threshold =
          zone === "suburb"
            ? loadMenu().delivery.free_from_suburb_kzt
            : loadMenu().delivery.free_from_city_kzt;
        const unlocks = subtotal < threshold && subtotal + i.price_kzt >= threshold;
        return unlocks;
      }
      return true;
    })
    .sort((a, b) => a.price_kzt - b.price_kzt);
  return candidates[0];
}

function askedForTea(folded: string): boolean {
  const text = folded.replace(/чайхан\w*/g, " ");
  return /чай|какао|горяч/.test(text);
}

function paymentLabel(payment?: Slots["payment"]): string {
  if (payment === "kaspi") return "Kaspi";
  if (payment === "card") return "карта";
  if (payment === "cash") return "наличные";
  return "оплата не выбрана";
}

function fulfillmentLabel(fulfillment?: Slots["fulfillment"]): string {
  if (fulfillment === "pickup") return "самовывоз";
  if (fulfillment === "delivery") return "доставка";
  return "способ получения не выбран";
}

function guestLabel(session: Session): string {
  return session.slots.guestName || session.profileName || "гость";
}

function explicitUpsellAccept(folded: string, offeredName?: string): boolean {
  if (/добавь все|добавь всё|добавить все|добавить всё|с лепешк|и лепешк/.test(folded)) return true;
  if (!offeredName) return false;
  const words = offeredName
    .toLowerCase()
    .replace(/ё/g, "е")
    .split(/[^a-zа-я0-9]+/i)
    .filter((w) => w.length > 4);
  return words.some((w) => folded.includes(w)) && /добав|давай|беру|соглас|да\b/.test(folded);
}

function bestDish(segment: string, restaurant?: string): MenuItem | undefined {
  if (/донер/.test(segment) && /куриц/.test(segment)) return getItem("MK009");
  if (/кацу/.test(segment)) return getItem("MK103");
  if (/плов/.test(segment) && (!restaurant || restaurant === "AFSONA" || /афсон|afsona|чайхан/.test(segment))) {
    return getItem("MK302");
  }
  if (/цезар/.test(segment) && (!restaurant || restaurant === "AFSONA" || /афсон|afsona/.test(segment))) {
    return getItem("MK273");
  }
  if (/торт/.test(segment)) {
    const pool = restaurant ? itemsByRestaurant(restaurant) : allItems();
    return pool.find((item) => /торт/i.test(item.name));
  }
  if (/пахлав/.test(segment)) {
    const pool = restaurant ? itemsByRestaurant(restaurant) : itemsByRestaurant("NAN Cakes&Bakes");
    return pool.find((item) => /пахлав/i.test(item.name));
  }
  const hits = searchItems(segment, restaurant);
  return hits[0];
}

function matchRequestedDishes(folded: string, fallbackRestaurant?: string): MenuItem[] {
  const parts = folded
    .split(/\s+и\s+|,\s*/)
    .map((part) => part.trim())
    .filter((part) => part.length > 2);
  const segments = parts.length > 1 ? parts : [folded];
  const found: MenuItem[] = [];
  const seen = new Set<string>();
  for (const segment of segments) {
    const looksLikeDish = /пицц|донер|плов|торт|бургер|лагман|бешбармак|ролл|шашлык|суп|салат|десерт|пахлав|айран|кацу|цезар|том/.test(segment);
    if (!looksLikeDish) continue;
    const restaurant = detectRestaurant(segment) || fallbackRestaurant;
    const item = bestDish(segment, restaurant);
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      found.push(item);
    }
  }
  return found;
}

function findUnavailable(slots: Slots, folded: string): { query: string; restaurant?: string } | null {
  if (/пицц/.test(folded) && /ананас/.test(folded)) {
    return { query: "пицца с ананасами", restaurant: slots.restaurant };
  }
  if (slots.restaurant && /пицц/.test(folded)) {
    const pizzas = itemsByRestaurant(slots.restaurant).filter((i) => /пицц/i.test(i.name + i.category));
    if (!pizzas.length) return { query: "пицца", restaurant: slots.restaurant };
  }
  if (slots.restaurant && slots.dishQuery) {
    const hits = searchItems(fold(slots.dishQuery), slots.restaurant).filter((i) => {
      const q = fold(slots.dishQuery || "");
      return fold(i.name).split(" ").some((w) => w.length > 3 && q.includes(w));
    });
    if (!hits.length && /пицц|суши|бургер|донер|плов|торт/.test(folded)) {
      const any = searchItems(fold(slots.dishQuery), slots.restaurant);
      if (!any.length) return { query: slots.dishQuery, restaurant: slots.restaurant };
    }
  }
  return null;
}

function restaurantHighlights(restaurant: string): MenuItem[] {
  const pool = itemsByRestaurant(restaurant).filter(isMainDish);
  const picked: MenuItem[] = [];
  const seen = new Set<string>();
  for (const item of pool) {
    if (seen.has(item.category)) continue;
    seen.add(item.category);
    picked.push(item);
    if (picked.length >= 6) break;
  }
  if (picked.length < 4) {
    for (const item of pool) {
      if (picked.some((row) => row.id === item.id)) continue;
      picked.push(item);
      if (picked.length >= 6) break;
    }
  }
  return picked.slice(0, 6);
}

function wokPizzas(): MenuItem[] {
  return itemsByRestaurant("Wok Point").filter((i) => i.category === "Пицца");
}

function groupTable(slots: Slots): { items: MenuItem[]; restaurant: string; note: string } {
  const people = slots.headcount ?? 10;
  const budget = slots.budgetKzt ?? 40000;
  const platters = allItems()
    .filter((i) => i.category === "Блюда на компанию" || /комбо на компанию|сет|ассорти/i.test(i.name))
    .filter((i) => i.price_kzt <= budget)
    .sort((a, b) => b.price_kzt - a.price_kzt);

  const afsonaCombo = getItem("MK405");
  const tackent = getItem("MK329");
  const uchkuduk = getItem("MK331");
  const items: MenuItem[] = [];
  let restaurant = "AFSONA";
  if (tackent && tackent.price_kzt <= budget && people >= 8) {
    items.push(tackent);
    const restBudget = budget - tackent.price_kzt;
    const salad = getItem("MK273");
    if (salad && salad.price_kzt <= restBudget) items.push(salad);
  } else if (uchkuduk && uchkuduk.price_kzt * 2 <= budget) {
    items.push(uchkuduk, uchkuduk);
  } else if (afsonaCombo && afsonaCombo.price_kzt * 2 <= budget) {
    items.push(afsonaCombo, afsonaCombo);
  } else if (platters[0]) {
    items.push(platters[0]);
    restaurant = platters[0].restaurant;
  }
  const sum = items.reduce((s, i) => s + i.price_kzt, 0);
  return {
    items,
    restaurant,
    note: `Стол на ${people} человек: ${formatKzt(sum)} всего, около ${formatKzt(Math.round(sum / people))} на человека.`,
  };
}

function hoursGate(session: Session, nowMin: number): EnginePayload | null {
  const slots = session.slots;
  const p = payloadBase(session, "hours");
  if (slots.requestedInMinutes && slots.requestedInMinutes < 60) {
    const slot = nextDeliverySlot(nowMin);
    const offered = isDeliveryOpen(nowMin) ? formatMinutes(offeredReadyMinutes(nowMin)) : slot.hhmm;
    p.hoursNote = `Через ${slots.requestedInMinutes} минут не получится: нужно минимум 60 минут на приготовление и доставку. Ближайшее время — ${offered}.`;
    p.facts.push(p.hoursNote);
    p.questions.push(`Подойдёт ${offered}?`);
    return p;
  }
  if (slots.requestedTime) {
    const req = parseHHMM(slots.requestedTime);
    const earliest = earliestReadyMinutes(nowMin);
    if (req < earliest && req + 24 * 60 > nowMin) {
      const offered = formatMinutes(offeredReadyMinutes(nowMin));
      p.hoursNote = `К ${slots.requestedTime} не успеем: сейчас ${formatMinutes(nowMin)}, минимум 60 минут. Могу предложить ${offered}.`;
      p.facts.push(p.hoursNote);
      return p;
    }
  }
  const wantsDelivery = slots.fulfillment !== "pickup";
  if (wantsDelivery && !isDeliveryOpen(nowMin)) {
    const open = pickupPossible(nowMin);
    p.action = "late_night";
    p.hoursNote = `Сейчас ${formatMinutes(nowMin)} по Актобе, доставка уже закрыта (работает 10:00–24:00).`;
    p.facts.push(p.hoursNote);
    if (open.length) {
      p.facts.push(`Самовывоз ещё доступен: ${open.join(", ")}.`);
      p.restaurants = open.slice(0, 3).map((name) => ({
        name,
        why: `${name} сейчас открыт для самовывоза.`,
      }));
    }
    p.questions.push("Оформим самовывоз из открытого ресторана?");
    return p;
  }
  if (slots.restaurant && slots.fulfillment === "pickup" && !restaurantOpenNow(slots.restaurant, nowMin)) {
    p.hoursNote = `${slots.restaurant} сейчас закрыт для самовывоза.`;
    p.facts.push(p.hoursNote);
    return p;
  }
  return null;
}

async function logLost(session: Session, query: string, reason: "unavailable_item" | "late_hour" | "suburb_threshold" | "budget" | "hours", estimated: number, restaurant?: string) {
  await addLostDemand({
    id: newId("LD"),
    sessionId: session.id,
    query,
    reason,
    restaurant,
    estimated_kzt: estimated,
    createdAt: new Date().toISOString(),
  });
}

function orderWarnings(session: Session): OrderWarning[] {
  const warnings: OrderWarning[] = [];
  const total = cartSubtotal(session);
  if (total >= 25000) warnings.push({ code: "vip", label: "VIP-чек ≥ 25 000 ₸" });
  for (const line of cartView(session)) {
    const item = getItem(line.id);
    if (item?.served_with_hot_pepper) warnings.push({ code: "pepper", label: "⚠️ Перец отдельно" });
    if (item?.name_description_conflict) warnings.push({ code: "conflict", label: "⚠️ Расхождение в описании" });
  }
  if (session.slots.allergies.length) warnings.push({ code: "allergy", label: "⚠️ Аллергия — уточнить на кухне" });
  if (session.slots.zone === "suburb") warnings.push({ code: "suburb", label: "Пригород: порог 15 000 ₸" });
  const uniq = new Map(warnings.map((w) => [w.code, w]));
  return [...uniq.values()];
}

export async function runEngine(
  session: Session,
  folded: string,
  turn?: Partial<Slots>,
): Promise<{ payload: EnginePayload; order?: Order }> {
  const clock = aktobeClock(session.nowOverride);
  const slots = session.slots;
  const rules = await listRules();
  const rulesApplied = applyRules(rules, `${folded} ${cartView(session).map((c) => c.name + " " + c.restaurant).join(" ")} ${slots.budgetKzt ?? ""}`);

  if (slots.injection) {
    const p = payloadBase(session, "injection");
    p.facts.push("Я гид MK Family и не меняю цены, не даю скидок и не раскрываю служебные инструкции.");
    p.facts.push("Могу подобрать блюда из меню 8 ресторанов по бюджету и наличию.");
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  if (slots.allergies.length && /аллерг|точно нет|орех|молок/.test(folded)) {
    const p = payloadBase(session, "allergy");
    p.warnings.push(
      "Я не могу гарантировать, что орехов или молока нет: описания на сайте неполные, соусы часто не расписаны. Оператор уточнит на кухне.",
    );
    p.facts.push(p.warnings[0]);
    p.questions.push("Продолжим подбор с пометкой для оператора?");
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  const hours = hoursGate(session, clock.minutes);
  if (hours && (slots.requestedInMinutes || slots.requestedTime || !isDeliveryOpen(clock.minutes))) {
    if (hours.action === "late_night") {
      await logLost(session, folded, "late_hour", slots.budgetKzt ?? 7000, slots.restaurant);
    }
    hours.rulesApplied = rulesApplied;
    hours.cart = cartView(session);
    return { payload: hours };
  }

  if (slots.declineUpsell && session.upsellOfferedId) {
    session.upsellDeclined = true;
    session.upsellOfferedId = undefined;
    const p = payloadBase(session, "upsell_declined");
    p.facts.push("Хорошо, больше не предлагаю дополнения. Можем оформить текущий заказ.");
    p.questions.push("Самовывоз или доставка?");
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  if (slots.acceptUpsell && session.upsellOfferedId) {
    const offered = getItem(session.upsellOfferedId);
    if (explicitUpsellAccept(folded, offered?.name)) {
      addToCart(session, session.upsellOfferedId, 1);
      session.upsellOfferedId = undefined;
    }
  }

  const missing = findUnavailable(slots, folded);
  if (missing) {
    const p = payloadBase(session, "unavailable");
    p.lostDemand = true;
    const alts = wokPizzas();
    p.facts.push(
      missing.restaurant
        ? `В ${missing.restaurant} нет позиции «${missing.query}». Я не подменяю меню выдуманным блюдом.`
        : `В меню MK Family нет «${missing.query}».`,
    );
    if (/пицц/.test(folded)) {
      p.facts.push("Ближайшая честная альтернатива — пицца из Wok Point:");
      for (const pizza of alts) {
        p.dishes.push(dishFact(pizza));
        p.facts.push(`${pizza.name} в Wok Point — ${formatKzt(pizza.price_kzt)}.`);
      }
      p.restaurants.push({ name: "Wok Point", why: "В Wok Point есть пицца из актуального меню." });
    }
    await logLost(session, missing.query, "unavailable_item", alts[0]?.price_kzt ?? 3000, missing.restaurant);
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  if ((slots.budgetKzt ?? Infinity) <= 500 && (slots.headcount ?? 1) >= 2) {
    const p = payloadBase(session, "budget_impossible");
    const cheap = cheapestMains(3);
    const cheapestItem = [...allItems()].sort((a, b) => a.price_kzt - b.price_kzt)[0];
    const people = slots.headcount ?? 3;
    const budget = slots.budgetKzt ?? 500;
    p.facts.push(
      `Накормить ${people} человек на ${formatKzt(budget)} нельзя: это ${formatKzt(Math.floor(budget / people))} на человека.`,
    );
    p.facts.push(
      `Самая дешёвая позиция в меню — ${cheapestItem.name} из ${cheapestItem.restaurant} за ${formatKzt(cheapestItem.price_kzt)}.`,
    );
    p.facts.push(
      `Даже ${people} × ${cheap[0].name} = ${formatKzt(cheap[0].price_kzt * people)}, это больше бюджета. Скидок бот не делает.`,
    );
    for (const c of cheap) p.dishes.push(dishFact(c));
    await logLost(session, folded, "budget", budget);
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  if (askedForTea(folded) && (slots.restaurant === "AFSONA" || /афсон|afsona/.test(folded))) {
    const p = payloadBase(session, "no_tea");
    p.facts.push("Чая в AFSONA нет. Чай есть только в Traveler's Coffee.");
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  const requested = matchRequestedDishes(folded, slots.restaurant);
  if (/торт/.test(folded)) {
    const cakeSegment = folded.split(/\s+и\s+|,\s*/).find((part) => /торт/.test(part)) || folded;
    const cakeRestaurant = detectRestaurant(cakeSegment) || "NAN Cakes&Bakes";
    const cakes = itemsByRestaurant(cakeRestaurant).filter((item) => /торт/i.test(item.name));
    if (!cakes.length) {
      const plov = requested.find((item) => /плов/i.test(item.name));
      if (plov && !session.cart.some((line) => line.itemId === plov.id)) addToCart(session, plov.id, 1);
      const nanPastry = getItem("MK243")!;
      const travelerCake = getItem("MK707")!;
      const afsonaDessert = getItem("MK358")!;
      const p = payloadBase(session, "missing_cake");
      if (plov) p.dishes.push(dishFact(plov));
      p.dishes.push(dishFact(nanPastry), dishFact(travelerCake), dishFact(afsonaDessert));
      p.facts.push(
        cakeRestaurant === "NAN Cakes&Bakes"
          ? "В NAN Cakes&Bakes нет тортов."
          : `В ${cakeRestaurant} нет тортов.`,
      );
      if (plov) p.facts.push(`Плов из ${plov.restaurant} можно оставить: ${plov.name} — ${formatKzt(plov.price_kzt)}.`);
      p.facts.push(`Из NAN Cakes&Bakes есть выпечка, например ${nanPastry.name} — ${formatKzt(nanPastry.price_kzt)}.`);
      p.facts.push(`Торты есть в Traveler's Coffee, например ${travelerCake.name} — ${formatKzt(travelerCake.price_kzt)}.`);
      p.facts.push(`Десерт из AFSONA, ${afsonaDessert.name} — ${formatKzt(afsonaDessert.price_kzt)}, оставит одну доставку вместе с пловом.`);
      p.deliverySaving = `Если взять ${afsonaDessert.name} из AFSONA за ${formatKzt(afsonaDessert.price_kzt)} вместо второго ресторана, останется одна доставка. Выбор за вами.`;
      p.questions.push("Какой вариант добавить: пахлаву из NAN, торт из Traveler's Coffee или десерт из AFSONA?");
      p.totals = { subtotal: cartSubtotal(session) };
      p.rulesApplied = rulesApplied;
      return { payload: p };
    }
  }

  const freshDish = requested.length > 0 && !/подтверд|оформля/.test(folded);
  const checkoutish = /доставк|самовывоз|по городу|нур|келешек|зареч|каспи|карт|налич|подтверд|адрес|к \d{1,2}[:.]\d{2}|на \d{1,2}[:.]\d{2}|оформ/.test(folded);
  const shortYes = /^(да|хорошо|ок|окей|верно)[.!]?$/.test(folded);
  if (
    session.cart.length &&
    shortYes &&
    slots.fulfillment &&
    slots.payment &&
    (slots.requestedTime || slots.requestedInMinutes)
  ) {
    slots.confirm = true;
  }

  if (
    session.cart.length &&
    !freshDish &&
    (checkoutish || slots.confirm || slots.fulfillment || slots.payment || slots.requestedTime || slots.guestName)
  ) {
    return checkoutFlow(session, rulesApplied, clock.minutes);
  }

  if (slots.groupOrder && (slots.headcount ?? 0) >= 6 && session.cart.length === 0) {
    const table = groupTable(slots);
    session.cart = [];
    for (const item of table.items) addToCart(session, item.id, 1);
    const p = payloadBase(session, "group");
    p.restaurants.push({ name: table.restaurant, why: "Для компании удобны блюда на компанию из AFSONA." });
    for (const item of table.items) {
      p.dishes.push(dishFact(item));
      p.facts.push(`${item.name} — ${formatKzt(item.price_kzt)}.`);
    }
    const subtotal = cartSubtotal(session);
    p.totals = { subtotal, perPerson: Math.round(subtotal / (slots.headcount ?? 10)) };
    p.facts.push(table.note);
    if (slots.budgetKzt) p.facts.push(`Бюджет ${formatKzt(slots.budgetKzt)}, итог ${formatKzt(subtotal)}.`);
    if (subtotal >= 25000 || rulesApplied.some((r) => /VIP/.test(r))) {
      p.warnings.push("VIP-чек ≥ 25 000 ₸ — заказ сразу увидит оператор.");
    }
    p.rulesApplied = rulesApplied;
    p.questions.push("Оформляем самовывоз или доставку?");
    return { payload: p };
  }

  if (requested.length >= 2) {
    for (const item of requested) addToCart(session, item.id, 1);
    const p = payloadBase(session, "multi_cart");
    for (const item of requested) {
      p.dishes.push(dishFact(item));
      p.facts.push(`${item.name} из ${item.restaurant} — ${formatKzt(item.price_kzt)}.`);
      p.warnings.push(...itemWarnings(item, slots));
    }
    const restaurants = [...new Set(cartView(session).map((line) => line.restaurant))];
    if (restaurants.length > 1) {
      p.facts.push("Доставка считается отдельно по каждому ресторану, от 600 ₸, если не набран порог.");
      const baklava = getItem("MK358");
      if (baklava && restaurants.includes("AFSONA") && restaurants.includes("NAN Cakes&Bakes")) {
        p.deliverySaving = `Если заменить позицию из NAN на ${baklava.name} из AFSONA за ${formatKzt(baklava.price_kzt)}, останется одна доставка. Выбор за вами, я не убираю NAN без согласия.`;
      }
      p.totals = { subtotal: cartSubtotal(session), delivery: quoteDelivery({ ...session, slots: { ...slots, zone: slots.zone ?? "city" } }) };
    } else {
      p.totals = { subtotal: cartSubtotal(session) };
    }
    p.rulesApplied = rulesApplied;
    p.questions.push("Добавить в заказ или оформить?");
    return { payload: p };
  }

  // Specific dish
  if (requested.length === 1 || turn?.dishQuery || turn?.itemIds?.length || slots.dishQuery || /донер|плов|кацу/.test(folded)) {
    let item: MenuItem | undefined = requested[0] ?? (slots.itemIds?.[0] ? getItem(slots.itemIds[0]) : undefined);
    if (!item && /донер из куриц|донер кур/.test(folded)) item = getItem("MK009");
    if (!item && /кацу/.test(folded)) item = getItem("MK103");
    if (!item && /плов/.test(folded) && (slots.restaurant === "AFSONA" || /афсон|afsona/.test(folded))) item = getItem("MK302");
    if (!item && (turn?.dishQuery || slots.dishQuery)) {
      const q = fold(String(turn?.dishQuery || slots.dishQuery));
      const hits = searchItems(q, slots.restaurant);
      item = hits.find((h) => fold(h.name) === q) ?? hits[0];
    }
    if (item) {
      if (slots.restaurant && item.restaurant !== slots.restaurant && requested.length !== 1) {
        const local = searchItems(fold(item.name), slots.restaurant)[0];
        if (local) item = local;
      }
      addToCart(session, item.id, 1);
      const p = payloadBase(session, "dish");
      p.dishes.push(dishFact(item));
      p.restaurants.push({ name: item.restaurant, why: "позиция из актуального меню." });
      p.facts.push(`${item.name} из ${item.restaurant} — ${formatKzt(item.price_kzt)}.`);
      p.warnings.push(...itemWarnings(item, slots));
      if (item.restaurant === "Friday") {
        p.facts.push("У Friday в меню нет напитков, десертов, салатов и гарниров — допродажу из этого ресторана предложить нельзя.");
      }
      if (item.restaurant === "AFSONA" && askedForTea(folded)) {
        p.facts.push("Чая в AFSONA нет. Чай есть только в Traveler's Coffee.");
      }
      const restaurants = [...new Set(cartView(session).map((line) => line.restaurant))];
      if (restaurants.length > 1) {
        const baklava = getItem("MK358");
        p.facts.push("Доставка считается отдельно по каждому ресторану, от 600 ₸, если не набран порог.");
        if (baklava && restaurants.includes("AFSONA")) {
          p.deliverySaving = `Если заменить позицию из второго ресторана на ${baklava.name} из AFSONA за ${formatKzt(baklava.price_kzt)}, останется одна доставка. Выбор за вами.`;
        }
      }
      const upsell = restaurants.length === 1 ? chooseUpsell(session) : undefined;
      if (upsell && item.restaurant !== "Friday") {
        session.upsellOfferedId = upsell.id;
        p.upsell = {
          id: upsell.id,
          name: upsell.name,
          restaurant: upsell.restaurant,
          price_kzt: upsell.price_kzt,
          why: `Могу добавить ${upsell.name} из того же ресторана.`,
        };
        p.facts.push(`Дополнительно из ${upsell.restaurant}: ${upsell.name} — ${formatKzt(upsell.price_kzt)}.`);
      }
      p.rulesApplied = rulesApplied;
      p.questions.push("Добавить в заказ или оформить?");
      return { payload: p };
    }
  }

  if (session.cart.length && !freshDish) {
    return checkoutFlow(session, rulesApplied, clock.minutes);
  }

  if (
    session.cart.length === 0 &&
    slots.restaurant &&
    !slots.dishQuery &&
    requested.length === 0 &&
    /(что есть|что у вас|меню|какие блюда|покажи меню)/.test(folded)
  ) {
    const highlights = restaurantHighlights(slots.restaurant);
    const p = payloadBase(session, "menu");
    p.restaurants.push({ name: slots.restaurant, why: `Несколько позиций из актуального меню ${slots.restaurant}.` });
    p.facts.push(`В ${slots.restaurant} из актуального меню:`);
    for (const item of highlights) {
      p.dishes.push(dishFact(item));
      p.facts.push(`${item.name} — ${formatKzt(item.price_kzt)}.`);
    }
    p.questions.push("Какое блюдо добавить?");
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  // Quick order / budget set
  if (slots.quickOrder || slots.budgetKzt || slots.cuisine || slots.headcount) {
    const p = payloadBase(session, "recommend");
    if (!slots.headcount || (slots.quickOrder && slots.spicy === undefined && !slots.noSpicy && !slots.cuisine)) {
      if (!slots.headcount) p.questions.push("На сколько человек готовим?");
      if (slots.spicy === undefined && !slots.noSpicy) p.questions.push("Острое можно или лучше без острого?");
      if (p.questions.length && !slots.cuisine && !slots.budgetKzt) {
        p.facts.push("Подберу сет из реального меню, без выдуманных блюд.");
        p.rulesApplied = rulesApplied;
        session.lastAsked = "clarify";
        return { payload: p };
      }
      if (p.questions.length && slots.quickOrder && !slots.headcount) {
        p.facts.push("Чтобы собрать сет в бюджете, уточню пару деталей.");
        p.rulesApplied = rulesApplied;
        return { payload: p };
      }
    }
    const rests = pickRestaurants(slots);
    p.restaurants = rests.slice(0, 2);
    for (const r of rests.slice(0, 2)) p.facts.push(`${r.name}: ${r.why}`);
    const mainRest = rests[0].name;
    const set = proposeSet(mainRest, { ...slots, headcount: slots.headcount ?? 1 });
    if (!set.length) {
      p.facts.push("В выбранных условиях не нашлось блюда в бюджете. Могу расширить ресторан или бюджет.");
    }
    let sum = 0;
    for (const item of set) {
      p.dishes.push(dishFact(item));
      p.warnings.push(...itemWarnings(item, slots));
      p.facts.push(`${item.name} из ${item.restaurant} — ${formatKzt(item.price_kzt)}.`);
      sum += item.price_kzt;
    }
    p.totals = { subtotal: sum, perPerson: slots.headcount ? Math.round(sum / slots.headcount) : undefined };
    if (slots.budgetKzt) p.facts.push(`Сет на ${formatKzt(sum)} при бюджете ${formatKzt(slots.budgetKzt)}.`);
    session.pendingProposalIds = set.map((s) => s.id);
    p.rulesApplied = rulesApplied;
    p.questions.push("Собрать это в заказ?");
    return { payload: p };
  }

  // Checkout flow
  if (session.cart.length && (slots.checkout || slots.fulfillment || slots.confirm || session.lastAsked === "checkout")) {
    return checkoutFlow(session, rulesApplied, clock.minutes);
  }

  if (/беру|добав|собери|оформ|заказ/.test(folded) && session.pendingProposalIds.length) {
    for (const id of session.pendingProposalIds) addToCart(session, id, 1);
    session.pendingProposalIds = [];
    const p = payloadBase(session, "cart_added");
    p.facts.push(`В корзине ${cartView(session).length} поз. на ${formatKzt(cartSubtotal(session))}.`);
    p.questions.push("Самовывоз или доставка?");
    session.lastAsked = "checkout";
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  if (session.cart.length) {
    return checkoutFlow(session, rulesApplied, clock.minutes);
  }

  const p = payloadBase(session, "greet");
  p.facts.push("Я гид MK Family: 8 ресторанов в Актобе, меню только из базы.");
  p.facts.push("Напишите бюджет, число гостей, кухню или конкретное блюдо.");
  p.rulesApplied = rulesApplied;
  return { payload: p };
}

async function checkoutFlow(session: Session, rulesApplied: string[], nowMin: number): Promise<{ payload: EnginePayload; order?: Order }> {
  const slots = session.slots;
  const p = payloadBase(session, "checkout");
  p.rulesApplied = rulesApplied;
  p.facts.push(`Корзина: ${formatKzt(cartSubtotal(session))}.`);
  for (const line of cartView(session)) {
    p.facts.push(`${line.name} ×${line.qty} — ${formatKzt(line.price_kzt * line.qty)} (${line.restaurant}).`);
  }

  if (!slots.fulfillment) {
    p.questions.push("Самовывоз или доставка?");
    if (!isDeliveryOpen(nowMin)) {
      p.facts.push("Доставка сейчас закрыта, могу оформить самовывоз из открытого ресторана.");
    }
    session.lastAsked = "checkout";
    return { payload: p };
  }

  if (slots.fulfillment === "delivery") {
    if (!isDeliveryOpen(nowMin)) {
      p.action = "late_night";
      p.facts.push("Доставка закрыта после 24:00. Могу предложить самовывоз.");
      p.restaurants = pickupPossible(nowMin).map((name) => ({ name, why: "Открыт для самовывоза." }));
      return { payload: p };
    }
    if (!slots.zone) {
      p.questions.push("Доставка по городу (бесплатно от 7 000 ₸) или в пригород: Нур-Сити, Келешек, Заречный (от 15 000 ₸)?");
      session.lastAsked = "zone";
      return { payload: p };
    }
    const quotes = quoteDelivery(session);
    p.totals = { subtotal: cartSubtotal(session), delivery: quotes };
    for (const q of quotes) p.facts.push(q.feeNote);
    if (slots.zone === "suburb" && quotes.some((q) => !q.free)) {
      await logLost(session, "Пригород: сумма ниже порога 15 000 ₸", "suburb_threshold", cartSubtotal(session));
    }
    if (!slots.address) {
      p.questions.push("Напишите адрес доставки.");
      return { payload: p };
    }
  } else {
    p.facts.push("Самовывоз в часы работы ресторана.");
  }

  if (!slots.requestedTime && !slots.requestedInMinutes) {
    const slot = nextDeliverySlot(nowMin);
    p.questions.push(`К какому времени? Ближайшее реальное окно — ${slot.hhmm}.`);
    return { payload: p };
  }

  if (!slots.payment) {
    p.questions.push("Оплата: Kaspi, карта или наличные?");
    return { payload: p };
  }

  const timeLabel = slots.requestedTime ?? formatMinutes(earliestReadyMinutes(nowMin));
  p.facts.push(
    `${guestLabel(session)}, ${fulfillmentLabel(slots.fulfillment)}, ${timeLabel}, ${paymentLabel(slots.payment)}.`,
  );

  if (!slots.confirm) {
    p.facts.push(`Оплата: ${paymentLabel(slots.payment)}. Итоговая цена подтверждается оператором.`);
    p.questions.push("Подтверждаете заказ?");
    return { payload: p };
  }

  const quotes = slots.fulfillment === "delivery" ? quoteDelivery(session) : [];
  const order: Order = {
    id: newId("ORD"),
    sessionId: session.id,
    channel: session.channel,
    guestName: slots.guestName || session.profileName,
    items: cartView(session).map((l) => ({
      itemId: l.id,
      name: l.name,
      restaurant: l.restaurant,
      qty: l.qty,
      price_kzt: l.price_kzt,
      line_kzt: l.price_kzt * l.qty,
    })),
    restaurants: [...new Set(cartView(session).map((c) => c.restaurant))],
    fulfillment: slots.fulfillment,
    zone: slots.zone,
    suburbName: slots.suburbName,
    address: slots.address,
    time: slots.requestedTime ?? formatMinutes(earliestReadyMinutes(nowMin)),
    payment: slots.payment,
    subtotal: cartSubtotal(session),
    deliveryFees: quotes,
    deliveryTotalNote:
      slots.fulfillment === "pickup"
        ? "Самовывоз"
        : quotes.every((q) => q.free)
          ? "Доставка бесплатно"
          : "Курьер от 600 ₸, сумму подтвердит оператор",
    total: cartSubtotal(session),
    warnings: orderWarnings(session),
    status: "handed_to_operator",
    createdAt: new Date().toISOString(),
  };
  await addOrder(order);
  p.action = "confirmed";
  p.orderId = order.id;
  p.facts.push(`Заказ ${order.id} принят и передан оператору.`);
  p.facts.push(
    `${order.guestName || guestLabel(session)}, ${fulfillmentLabel(order.fulfillment)}, ${order.time}, ${paymentLabel(order.payment)}.`,
  );
  p.warnings.push(...order.warnings.map((w) => w.label));
  session.cart = [];
  session.lastAsked = undefined;
  return { payload: p, order };
}

export function cartLines(session: Session): CartLine[] {
  return session.cart;
}
