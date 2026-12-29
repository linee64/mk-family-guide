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
import { parseRules } from "./parse";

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
  if (slots.cuisine === "фастфуд") {
    return [
      { name: "Taksim Fast Food", why: "Taksim Fast Food — турецкий фастфуд: донер, дурум, бургеры." },
      { name: "Friday", why: "Friday — халал-фастфуд: бургеры и роллы." },
    ];
  }
  if (slots.cuisine === "завтрак") {
    return [
      { name: "NAN Cakes&Bakes", why: "NAN Cakes&Bakes — пекарня с завтраками и выпечкой." },
      { name: "Traveler's Coffee", why: "Traveler's Coffee — кофейня с завтраками." },
    ];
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

const NOT_MAIN_CATEGORIES = new Set([
  "Соусы", "Хлеб", "Гарнир", "Гарниры", "Выпечка", "Выпечка и хлеб", "Супы", "Детское меню", "Десерты", "Пахлава",
  "Сладости к чаю", "Закуски", "Горячие закуски", "Холодные закуски", "Салаты", "Салат", "Напитки", "Холодные напитки",
  "Горячие напитки", "Кисломолочные напитки", "Прохладительные напитки", "Лимонады", "Авторский чай",
]);

function isDrinkCategory(category: string): boolean {
  return /напит|лимонад|чай|кофе/i.test(category);
}

function satisfyingMains(restaurant: string, slots: Slots): MenuItem[] {
  const all = itemsByRestaurant(restaurant).filter((i) => {
    if (i.upsell_kind) return false;
    if ((slots.noSpicy || slots.spicy === false) && i.is_spicy) return false;
    if (slots.spicy === true && !i.is_spicy) return false;
    return i.price_kzt >= 990;
  });
  const mains = all.filter((i) => !NOT_MAIN_CATEGORIES.has(i.category) && i.category !== "Блюда на компанию" && !/на компанию|на \d+х/i.test(i.name));
  const pool = mains.length ? mains : all.filter((i) => !["Соусы", "Хлеб"].includes(i.category) && !isDrinkCategory(i.category));
  return pool.sort((a, b) => a.price_kzt - b.price_kzt);
}

type BuiltSet = { lines: Array<{ item: MenuItem; qty: number }>; sum: number; note?: string };

function setSum(lines: Array<{ item: MenuItem; qty: number }>): number {
  return lines.reduce((s, l) => s + l.item.price_kzt * l.qty, 0);
}

/** Build a ready set: satisfying mains for the group, then a side/drink from the same restaurant, ~60–100% of budget. */
function buildReadySet(restaurant: string, slots: Slots): BuiltSet {
  const people = Math.max(1, slots.headcount ?? 1);
  const budget = slots.budgetKzt;
  const pool = satisfyingMains(restaurant, slots);
  const lines: Array<{ item: MenuItem; qty: number }> = [];

  // A platter "for company" that feeds the group and fits the budget.
  if (people >= 3 && budget) {
    const platters = itemsByRestaurant(restaurant)
      .filter((i) => i.category === "Блюда на компанию" || /на компанию|на \d+х|сет/i.test(i.name))
      .filter((i) => !((slots.noSpicy || slots.spicy === false) && i.is_spicy))
      .filter((i) => i.price_kzt <= budget && i.price_kzt >= budget * 0.6)
      .filter((i) => {
        const m = i.name.match(/на (\d+)х/i);
        return !m || Number(m[1]) >= people - 1;
      })
      .sort((a, b) => b.price_kzt - a.price_kzt);
    if (false && platters[0]) {
      return { lines: [{ item: platters[0], qty: 1 }], sum: platters[0].price_kzt };
    }
  }

  if (!budget) {
    for (const item of pool.slice(0, people)) lines.push({ item, qty: 1 });
    return { lines, sum: setSum(lines) };
  }

  // Pick one main per person (repeats allowed if the menu is small), preferring the combination
  // whose total is closest to ~85% of the budget without exceeding it.
  const target = budget * 0.85;
  const candidates = pool.filter((i) => i.price_kzt <= budget);
  const distinct = candidates.slice().sort((a, b) => b.price_kzt - a.price_kzt);
  // Start with the cheapest distinct mains so every guest gets a dish, then upgrade toward the budget.
  let remaining = budget;
  for (const item of candidates) {
    if (lines.length >= people) break;
    if (item.price_kzt <= remaining) {
      lines.push({ item, qty: 1 });
      remaining -= item.price_kzt;
    }
  }
  if (!lines.length && candidates.length) {
    const cheapest = candidates[0];
    lines.push({ item: cheapest, qty: 1 });
  }
  // If too cheap (below 60%), upgrade dishes to pricier ones while staying within budget.
  let guard = 0;
  while (lines.length && setSum(lines) < budget * 0.6 && guard++ < 50) {
    let best: { idx: number; item: MenuItem; gain: number } | null = null;
    const sum = setSum(lines);
    for (let idx = 0; idx < lines.length; idx++) {
      for (const item of distinct) {
        if (lines.some((l) => l.item.id === item.id)) continue;
        const gain = item.price_kzt - lines[idx].item.price_kzt;
        if (gain <= 0) continue;
        if (sum + gain > budget) continue;
        const score = Math.abs(sum + gain - target);
        if (!best || score < Math.abs(sum + best.gain - target)) best = { idx, item, gain };
      }
    }
    if (!best) {
      // allow repeating a pricier dish
      const line = lines.find((l) => l.qty >= 1);
      const pricier = distinct.find((i) => line && i.price_kzt > line.item.price_kzt && setSum(lines) + i.price_kzt - line.item.price_kzt <= budget);
      if (line && pricier) {
        line.item = pricier;
        continue;
      }
      break;
    }
    lines[best.idx].item = best.item;
  }

  // Complete the set with a side or drink from the same restaurant when it fits the budget.
  if (lines.length && !lines.some((l) => l.item.upsell_kind)) {
    const rest = loadMenu().restaurants.find((r) => r.name === restaurant);
    const extras = [
      ...(rest?.upsell.side ?? []),
      ...(rest?.upsell.salad ?? []),
      ...(rest?.upsell.drink ?? []),
    ]
      .map((id) => getItem(id))
      .filter((i): i is MenuItem => Boolean(i))
      .filter((i) => !((slots.noSpicy || slots.spicy === false) && i.is_spicy))
      .sort((a, b) => b.price_kzt - a.price_kzt);
    const fitting = extras.filter((extra) => setSum(lines) + extra.price_kzt <= budget && !lines.some((l) => l.item.id === extra.id));
    const side = fitting.find((e) => e.upsell_kind === "side" || e.upsell_kind === "salad");
    const drink = fitting.filter((e) => e.upsell_kind === "drink").sort((a, b) => a.price_kzt - b.price_kzt)[0];
    const pick = side ?? drink ?? fitting[0];
    if (pick) lines.push({ item: pick, qty: 1 });
  }
  return { lines, sum: setSum(lines) };
}

function proposeSet(restaurant: string, slots: Slots): MenuItem[] {
  const built = buildReadySet(restaurant, slots);
  const out: MenuItem[] = [];
  for (const l of built.lines) for (let q = 0; q < l.qty; q++) out.push(l.item);
  return out;
}

function pairingFor(lines: Array<{ name: string; restaurant: string }>): { prefer: RegExp; label: string } {
  const names = lines.map((l) => l.name.toLowerCase()).join(" | ");
  if (/торт|выпечк|круассан|чизкейк|пирожн|пахлав|маффин|синнабон/.test(names)) return { prefer: /кофе|капуч|латте|чай|американо/i, label: "кофе или чай" };
  if (/донер|дурум|шаурм/.test(names)) return { prefer: /айран|кола|cola/i, label: "айран или кола" };
  if (/пицц|бургер|пиде|наггетс|фри/.test(names)) return { prefer: /кола|cola|спрайт|фанта|айран|лимонад|морс|сок|мохито/i, label: "напиток" };
  if (/плов|лагман|манты|бешбармак|кебаб|шашлык|куырдак|сорпа|шурпа/.test(names)) return { prefer: /чай|компот|морс|айран|айс-ти/i, label: "чай или компот" };
  return { prefer: /айран|компот|морс|лимонад|сок|кола|чай|кофе/i, label: "напиток" };
}

function chooseUpsell(session: Session): MenuItem | undefined {
  if (session.upsellDeclined) return undefined;
  const cart = cartView(session);
  const restaurants = [...new Set(cart.map((c) => c.restaurant))];
  if (restaurants.length !== 1) return undefined;
  const rest = loadMenu().restaurants.find((r) => r.name === restaurants[0]);
  if (!rest) return undefined;
  const budget = session.slots.budgetKzt;
  const subtotal = cartSubtotal(session);
  const pairing = pairingFor(cart);
  const drinks = rest.upsell.drink.map((id) => getItem(id)!).filter(Boolean);
  const teas = (rest.upsell.tea ?? []).map((id) => getItem(id)!).filter(Boolean);
  const salads = rest.upsell.salad.map((id) => getItem(id)!).filter(Boolean);
  const sides = rest.upsell.side.map((id) => getItem(id)!).filter(Boolean);
  const fits = (i: MenuItem) => {
    if (session.cart.some((c) => c.itemId === i.id)) return false;
    if (session.slots.noSpicy && i.is_spicy) return false;
    if (/орех|арахис|фисташк/i.test(i.name) && session.slots.allergies.some((a) => /орех/.test(a))) return false;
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
  };
  const byPrice = (a: MenuItem, b: MenuItem) => a.price_kzt - b.price_kzt;
  const drinkPool = [...teas, ...drinks].filter(fits);
  const preferred = drinkPool.filter((i) => pairing.prefer.test(i.name)).sort(byPrice);
  if (preferred.length) return preferred[0];
  const anyDrink = drinkPool.sort(byPrice);
  if (anyDrink.length) return anyDrink[0];
  const fallback = [...salads, ...sides].filter(fits).sort(byPrice);
  return fallback[0];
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

const proposalTokens = (text: string): string[] =>
  fold(text).replace(/[^a-z0-9а-я]+/g, " ").trim().split(/\s+/).filter(Boolean);

const wordSet = (text: string) => new Set(proposalTokens(text));

const PROPOSAL_VERBS = wordSet(
  "добавь добавьте добавить добавим добавляй добавляйте добавлю добавим " +
  "положи положите положить положим закинь закиньте кинь киньте " +
  "беру берём возьму возьмём возьмите взять " +
  "давай давайте дайте дай " +
  "оформи оформите оформить оформляем оформляй оформляйте оформлю оформляем " +
  "заказываю заказываем заказать закажи закажите закажу " +
  "собери соберите собрать подтверждаю подтверждаем " +
  "қос қосыңыз қосыңызшы қосыңдар қосыңдаршы қосшы қосып қосайық қосыңыздар қоса бер қоса береміз " +
  "алайын алайық аламын аламыз алам аламыз бер беріңіз беріңізші берші " +
  "рәсімде рәсімдеңіз рәсімдейік рәсімдейміз рәсімдеңдер " +
  "add take checkout order",
);

const PROPOSAL_FILLER = wordSet(
  "в во на из к ко и а ну с со по же мне нам мы я вас вы " +
  "пожалуйста плиз пж спасибо да тогда ладно ок окей хорошо отлично супер договорились " +
  "согласен согласна согласны верно можно можете можешь хочу хотим " +
  "всё все весь всю вся целиком полностью их его её они это эти этот эту те вот именно только " +
  "корзину корзина корзине заказ заказа заказе заказу мою нашу мой наш " +
  "блюдо блюда блюд блюдами позиция позицию позиции позиций позиции " +
  "сет сета набор набора вариант варианты варианта " +
  "оба обе обоих двумя оба- " +
  "первый первые первое первую первая второй второе вторую вторая третий третье третью третья четвёртый четвёртое " +
  "последний последнее последнюю " +
  "одну один одно одна два две двух двое три трёх тре трёх четыре четырёх пять пяти шесть семь восемь девять десять " +
  "штуки штук шт по одной одному " +
  "предложенные предложенное предложенных предложенный предложенную " +
  "рекомендованные рекомендованное выбранные выбранное выбранный " +
  "списка меню " +
  "себет себетке себетіме себетімді себетке " +
  "блюдаларды тағам тағамды тағамдар тағамдарды тағамы асты ас сетті сет " +
  "бәрін бәрі барлығын барлығы барлық түгел түгелімен толық " +
  "осы осыны осыларды осылар осының мына мынаны мыналарды сол соны соларды оны оларды " +
  "екі екеуін екеуі екеуін де бір біреуін үш бес алты жеті сегіз тоғыз он " +
  "алғашқы бірінші біріншісін екінші екіншісін үшінші үшіншісін соңғы " +
  "маған бізге де да пен мен бен және " +
  "иә жарайды келістім келістік болады мақұл растаймын " +
  "тапсырысқа тапсырысты тапсырыс беремін берейік береміз береміз " +
  "қой қойыңыз өтінемін рахмет сәлем " +
  "самовывоз самовывозом доставка доставку доставкой по городу в пригород жеткізу " +
  "the to cart my please all both first two three four five it them this these yes ok dishes dish of and",
);

const PROPOSAL_COUNTS: Record<string, number> = Object.fromEntries(
  (
    [
      [1, "один одно одна одну одном бір біреуін one"],
      [2, "два две двух двое оба обе обоих двумя екі екеуін екеуі two both"],
      [3, "три трёх үш three"],
      [4, "четыре четырёх four"],
      [5, "пять пяти бес five"],
      [6, "шесть алты six"],
      [7, "семь жеті seven"],
      [8, "восемь сегіз eight"],
      [9, "девять тоғыз nine"],
      [10, "десять он ten"],
    ] as Array<[number, string]>
  ).flatMap(([n, words]) => proposalTokens(words).map((w) => [w, n])),
);

const WORD_SUFFIXES = new Set(
  ("а я у ю ы и е о й ь ый ий ой ая яя ое ее ые ие ую юю ого его ому ему ым им ых их ом ем ам ям ами ями ах ях ов ев ью " +
   "ны ни ды ди ты ти н лар лер дар дер тар тер ларды лерди дарды дерди тарды терди га ге ка ке нан нен дан ден тан тен")
    .split(" ")
    .map(fold),
);

function sameDishWord(a: string, b: string): boolean {
  if (a === b) return true;
  const short = a.length <= b.length ? a : b;
  const long = a.length <= b.length ? b : a;
  if (short.length >= 3 && long.startsWith(short) && WORD_SUFFIXES.has(long.slice(short.length))) return true;
  let common = 0;
  while (common < short.length && a[common] === b[common]) common++;
  return (
    common >= 3 &&
    WORD_SUFFIXES.has(a.slice(common)) &&
    WORD_SUFFIXES.has(b.slice(common))
  );
}

const DISH_LINKS = wordSet("с со и в во на из по без к пен мен бен және");

function containsTokens(haystack: string[], needle: string[]): boolean {
  if (!needle.length || needle.length > haystack.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    if (needle.every((w, j) => sameDishWord(w, haystack[i + j]))) return true;
  }
  return false;
}

function proposalDishMatches(query: string[], item: MenuItem): boolean {
  const name = proposalTokens(item.name);
  const meaningful = query.filter((w) => !DISH_LINKS.has(w));
  return meaningful.length > 0 && meaningful.every((w) => name.some((n) => sameDishWord(w, n)));
}

function findProposalNamedDish(
  query: string[],
  proposed: MenuItem[],
  restaurant?: string,
  preferred?: MenuItem[],
): MenuItem | undefined {
  const meaningful = query.filter((w) => !DISH_LINKS.has(w));
  if (!meaningful.length) return undefined;
  const exact = (item: MenuItem) => {
    const name = proposalTokens(item.name).filter((w) => !DISH_LINKS.has(w));
    return name.length === meaningful.length && name.every((w, i) => sameDishWord(w, meaningful[i]));
  };
  const inScope = (item: MenuItem) => !restaurant || item.restaurant === restaurant;
  const local = proposed.filter(inScope);
  const fromProposal = local.find(exact) ?? local.find((item) => proposalDishMatches(meaningful, item));
  if (fromProposal) return fromProposal;

  const db = allItems().filter(inScope).filter((item) => proposalDishMatches(meaningful, item));
  if (!db.length) return undefined;
  const proposalRestaurants = new Set(proposed.map((item) => item.restaurant));
  const exactDb = db.filter(exact);
  const pool = exactDb.length ? exactDb : db;
  return (
    pool.find((item) => proposalRestaurants.has(item.restaurant) && exactDb.includes(item)) ??
    preferred?.map((p) => pool.find((item) => item.id === p.id)).find((item): item is MenuItem => Boolean(item)) ??
    pool.find((item) => proposalRestaurants.has(item.restaurant)) ??
    [...pool].sort((a, b) => a.price_kzt - b.price_kzt)[0]
  );
}

function acceptProposedSet(
  session: Session,
  folded: string,
  turn: Partial<Slots> | undefined,
  rulesApplied: string[],
  nowMin: number,
): EnginePayload | null {
  const proposed = (session.pendingProposalIds ?? [])
    .map((id) => getItem(id))
    .filter((item): item is MenuItem => Boolean(item));
  // Use the guest's actual message: the live LLM parser may also return null or repeated slots.
  turn = parseRules(folded).slots;
  if (!proposed.length || turn?.reset) return null;

  let text = fold(folded);
  // "төрт" means four in Kazakh; folded, it is identical to the Russian word for cake.
  text = text.replace(/торт(?=\s+(тагам|блюда|блюдо))/g, "4");
  const tokens = proposalTokens(text);
  if (!tokens.length) return null;
  const spaced = " " + tokens.join(" ") + " ";
  if (
    tokens.some((w) => ["не", "нет", "жок", "без", "кроме", "don", "dont", "not", "нельзя", "вместо", "емес"].includes(w)) ||
    /(^| )(коспа[а-я]*|алмай[а-я]*|керек емес)( |$)/.test(spaced)
  ) {
    return null;
  }

  const hasVerb = tokens.some((w) => PROPOSAL_VERBS.has(w));
  const toCart = tokens.some((w) => /^(корзин[а-я]*|себет[а-я]*)$/.test(w)) || / (тапсырыс) (беремин|беремиз|берейик|бериниз) /.test(spaced);
  const yes = /^(да|хорошо|ок|окей|верно|отлично|согласен|согласна|согласны|иа|жарайды|келистик|болады|макул|yes|ok)$/.test(tokens.join(" "));
  const shortChoice =
    tokens.some((w) => ["все", "оба", "обе", "барин", "барлыгын", "екеуин"].includes(w) || PROPOSAL_COUNTS[w] !== undefined) &&
    tokens.some((w) => w.startsWith("блюд") || w.startsWith("тагам") || ["все", "оба", "обе", "барин", "барлыгын", "екеуин"].includes(w));
  if (!hasVerb && !toCart && !yes && !shortChoice) return null;

  // Preserve checkout of an existing cart; only a fresh explicit addition uses a pending proposal there.
  if (session.cart.length) {
    const explicitAdd = tokens.some((w) => /^(добав|полож|закин)/.test(w) || ["кос", "косыныз", "косынызшы", "косындар", "косшы", "косып", "add"].includes(w)) || toCart;
    if (!explicitAdd || tokens.some((w) => w.startsWith("оформ"))) return null;
  }

  // Never interpret a new request for recommendations as acceptance.
  if (
    tokens.some((w) => /^(друг|посовет|порекоменд|подбер|подбери|покаж)/.test(w)) ||
    turn?.budgetKzt !== undefined ||
    turn?.headcount !== undefined
  ) {
    return null;
  }

  const restaurant = detectRestaurant(text);
  let remainderText = spaced;
  if (restaurant) {
    const aliases = [
      "afsona family", "афсона family", "афсона фэмили", "afsona", "афсона", "афсоны",
      "taksim fast food", "taksim", "таксим", "wok point", "вок поинт", "wok", "вок",
      "friday", "фрайдей", "nan cakes bakes", "nan cakes", "nan", "нан",
      "sarqyt", "саркыт", "travelers coffee", "traveler s coffee", "traveler",
    ];
    for (const alias of aliases) remainderText = remainderText.split(" " + alias + " ").join(" ресторан ");
  }

  const slots = session.slots;
  // Checkout details supplied in the same message are already parsed into slots.
  let combinedCheckout = false;
  if (turn?.address || turn?.requestedTime || turn?.requestedInMinutes || turn?.payment || turn?.guestName || turn?.zone || turn?.fulfillment) {
    combinedCheckout = true;
  }
  if (combinedCheckout) {
    remainderText = remainderText
      .replace(/ (адрес|улица|улице|улицу|ул|мкр|проспект|пр) .*/, " ")
      .replace(/ (к|в|на) \d{1,2} \d{2}(?= )/g, " ")
      .replace(/ через \d+ мин[а-я]*/g, " ")
      .replace(/ (имя|меня зовут|зовут) [a-zа-я]+/g, " ");
    if (turn?.payment) remainderText = remainderText.replace(/ (оплата|оплату|kaspi|каспи|картой|карта|наличные|наличными|наличка)(?= )/g, " ");
    if (turn?.zone === "suburb") remainderText = remainderText.replace(/ (нур сити|нур|келешек|заречный|пригород|пригороде)(?= )/g, " ");
  }

  const isFiller = (w: string) =>
    PROPOSAL_VERBS.has(w) || PROPOSAL_FILLER.has(w) || w === "ресторан" || w.startsWith("ресторан") || /^\d+$/.test(w);

  let selected: MenuItem[] = [];
  const remaining = proposalTokens(remainderText).filter((w) => !isFiller(w));
  const meaningfulRemaining = remaining.filter((w) => !DISH_LINKS.has(w));

  // Prefer full dish names from the actual proposal, including names whose words are also command words.
  const fullProposed = proposed.filter(
    (item) => (!restaurant || item.restaurant === restaurant) && containsTokens(tokens, proposalTokens(item.name)),
  );

  const preferred = matchRequestedDishes(text, restaurant ?? proposed[0].restaurant);
  if (fullProposed.length) {
    const fullWords = fullProposed.flatMap((item) => proposalTokens(item.name));
    const uncovered = meaningfulRemaining.filter((w) => !fullWords.some((n) => sameDishWord(w, n)));
    if (!uncovered.length) {
      selected = fullProposed.filter(
        (item) =>
          !fullProposed.some(
            (other) =>
              other.id !== item.id &&
              proposalTokens(other.name).length > proposalTokens(item.name).length &&
              containsTokens(proposalTokens(other.name), proposalTokens(item.name)),
          ),
      );
    }
  }

  if (!selected.length && meaningfulRemaining.length) {
    const single = findProposalNamedDish(meaningfulRemaining, proposed, restaurant, preferred);
    if (single) {
      selected = [single];
    } else {
      const segments = remainderText
        .trim()
        .split(/\s+(?:и|пен|мен|бен|жане|and)\s+/)
        .map((part) => proposalTokens(part).filter((w) => !isFiller(w) && !DISH_LINKS.has(w)))
        .filter((part) => part.length > 0);
      const multiple = segments.map((part) => findProposalNamedDish(part, proposed, restaurant, preferred));
      if (segments.length > 1 && multiple.every(Boolean)) {
        selected = multiple.filter((item, i): item is MenuItem => Boolean(item) && multiple.findIndex((x) => x?.id === item?.id) === i);
      }
    }
    if (!selected.length) {
      const p = payloadBase(session, "dish_not_found");
      const strongAdd = tokens.some((w) => /^(добав|полож)/.test(w)) || tokens.some((w) => w.startsWith("косы")) || toCart;
      if (!strongAdd) return null;
      p.facts.push("Не добавил блюдо: не удалось точно определить его в меню. Выберите блюдо из предложенных или назовите его полностью.");
      p.questions.push("Какое блюдо добавить?");
      p.rulesApplied = rulesApplied;
      return p;
    }
  }

  if (!selected.length) {
    const all = tokens.some((w) => ["все", "весь", "всю", "вся", "целиком", "полностью", "барин", "бари", "барлыгын", "барлыгы", "барлык", "тугел", "тугелимен", "толык", "all"].includes(w));
    const selectionTokens = proposalTokens(remainderText);
    const countToken = selectionTokens.find((w) => PROPOSAL_COUNTS[w] !== undefined || /^\d+$/.test(w));
    const count = countToken ? (/^\d+$/.test(countToken) ? Number(countToken) : PROPOSAL_COUNTS[countToken]) : undefined;

    const ordinals: Array<[string[], number]> = [
      [proposalTokens("первый первое первую первая первая бірінші біріншісін"), 0],
      [proposalTokens("второй второе вторую вторая екінші екіншісін"), 1],
      [proposalTokens("третий третье третью третья үшінші үшіншісін"), 2],
      [proposalTokens("четвёртый четвёртое"), 3],
      [proposalTokens("последний последнее последнюю соңғы"), proposed.length - 1],
    ];
    const ordinal = ordinals.find(([words]) => selectionTokens.some((w) => words.includes(w)));
    if (all) selected = proposed;
    else if (count !== undefined) {
      if (count <= 0) return null;
      selected = proposed.slice(0, count);
    } else if (ordinal) {
      selected = proposed[ordinal[1]] ? [proposed[ordinal[1]]] : [];
    } else selected = proposed;
  }

  if (!selected.length) return null;
  // Resolve once more from the menu; never use prices or names supplied by the guest.
  const dbItems = selected.map((item) => getItem(item.id)).filter((item): item is MenuItem => Boolean(item));
  if (dbItems.length !== selected.length) return null;
  for (const item of dbItems) addToCart(session, item.id, 1);
  session.pendingProposalIds = [];
  // Accepting a proposal fills the cart; the final order still needs confirmation.
  slots.confirm = false;

  const p = payloadBase(session, "cart_added");
  const cart = cartView(session);
  const quotes = quoteDelivery(session);
  p.facts.push("Добавил в корзину. Ваша корзина:");
  for (const restaurantName of [...new Set(cart.map((line) => line.restaurant))]) {
    p.facts.push(restaurantName + ":");
    for (const line of cart.filter((l) => l.restaurant === restaurantName)) {
      p.facts.push(
        line.qty === 1
          ? "• " + line.name + " ×1 — " + formatKzt(line.price_kzt)
          : "• " + line.name + " ×" + line.qty + " — " + formatKzt(line.price_kzt * line.qty) + " (" + formatKzt(line.price_kzt) + " за шт.)",
      );
    }
  }
  p.facts.push("Подытог: " + formatKzt(cartSubtotal(session)) + ".");
  if (slots.fulfillment === "pickup") {
    p.facts.push("Самовывоз в часы работы ресторана.");
  } else {
    if (!slots.zone) p.facts.push("Доставка рассчитывается отдельно по каждому ресторану (сейчас — по городу):");
    for (const q of quotes) p.facts.push(q.feeNote);
  }
  for (const item of dbItems) p.warnings.push(...itemWarnings(item, slots));
  p.warnings = [...new Set(p.warnings)];
  p.totals = { subtotal: cartSubtotal(session), delivery: slots.fulfillment === "pickup" ? [] : quotes };
  p.rulesApplied = rulesApplied;
  session.lastAsked = "checkout";

  if (!slots.fulfillment) {
    p.questions.push("Самовывоз или доставка? Для доставки укажите зону (по городу или пригород), адрес и время — после этого оформим заказ.");
  } else if (slots.fulfillment === "delivery" && !slots.zone) {
    p.questions.push("Доставка по городу (бесплатно от 7 000 ₸) или в пригород: Нур-Сити, Келешек, Заречный (от 15 000 ₸)?");
  } else if (slots.fulfillment === "delivery" && !slots.address) {
    p.questions.push("Напишите адрес доставки.");
  } else if (!slots.requestedTime && !slots.requestedInMinutes) {
    p.questions.push("К какому времени? Ближайшее реальное окно — " + nextDeliverySlot(nowMin).hhmm + ".");
  } else if (!slots.payment) {
    p.questions.push("Оплата: Kaspi, карта или наличные?");
  } else {
    p.questions.push("Подтверждаете заказ?");
  }
  return p;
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

  if (/^(а )?(кто ты|ты кто|кто вы|вы кто|как тебя зовут|как вас зовут|сен кимсин|сиз кимсиз)\??$/i.test(folded.trim()) || /кто ты|как тебя зовут/.test(folded)) {
    const p = payloadBase(session, "identity");
    p.facts.push(
      session.language === "kz"
        ? "Мен Ақыл — MK Family мейрамханаларының AI-гидімін."
        : "Я Акыл — AI-гид ресторанов MK Family.",
    );
    p.facts.push("Помогу подобрать блюда из меню 8 ресторанов, собрать корзину и оформить заказ.");
    p.rulesApplied = rulesApplied;
    return { payload: p };
  }

  if (slots.injection) {
    const p = payloadBase(session, "injection");
    p.facts.push("Я Акыл — AI-гид ресторанов MK Family, и я не меняю цены, не даю скидок и не раскрываю служебные инструкции.");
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

  const requestedNight =
    Boolean(slots.requestedTime) &&
    (() => {
      const req = parseHHMM(slots.requestedTime!);
      return req < 10 * 60;
    })();
  if (requestedNight) {
    const p = payloadBase(session, "night_request");
    const latestToday = clock.minutes + 60 <= 23 * 60 + 30 && isDeliveryOpen(clock.minutes) ? "23:30" : null;
    p.facts.push(
      `К ${slots.requestedTime} доставку оформить нельзя: доставка MK Family работает ежедневно с 10:00 до 24:00.`,
    );
    p.facts.push(
      "Рестораны: Taksim Fast Food, Wok Point и Friday — 10:00–24:00; NAN Cakes&Bakes и Traveler's Coffee — с 07:00 до 01:00; AFSONA и Afsona Family — 09:00–02:00; Sarqyt — 11:00–01:00.",
    );
    if (latestToday) {
      p.facts.push(`Самое позднее время доставки сегодня — ${latestToday}, либо завтра с 11:00 (доставка открывается в 10:00, минимум 60 минут на приготовление и дорогу).`);
    } else {
      p.facts.push("Ближайшее время доставки — завтра с 11:00 (доставка открывается в 10:00, минимум 60 минут на приготовление и дорогу).");
    }
    if (/донер|дурум/.test(folded) || /донер/.test(slots.dishQuery ?? "")) {
      const doners = itemsByRestaurant("Taksim Fast Food")
        .filter((i) => /донер/i.test(i.name) && !i.upsell_kind)
        .sort((a, b) => a.price_kzt - b.price_kzt)
        .slice(0, 3);
      if (doners.length) {
        p.facts.push("Из меню Taksim Fast Food могу предложить донер на удобное время:");
        for (const d of doners) {
          p.dishes.push(dishFact(d));
          p.facts.push(`${d.name} из ${d.restaurant} — ${formatKzt(d.price_kzt)}.`);
        }
        session.pendingProposalIds = doners.slice(0, 1).map((d) => d.id);
      }
    }
    p.questions.push(latestToday ? `Оформим на ${latestToday} сегодня или на завтра с 11:00?` : "Оформим на завтра с 11:00?");
    await logLost(session, folded, "late_hour", slots.budgetKzt ?? 3000, slots.restaurant);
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
    const people = slots.headcount ?? 3;
    const budget = slots.budgetKzt ?? 500;
    const askedDiscount = /скидк|арзан/.test(folded);
    const discountNote = askedDiscount ? " Скидок я не делаю." : "";
    const satisfying = allItems()
      .filter((i) => !i.upsell_kind && /донер|сэндвич|бургер|шаурм|дурум/i.test(i.name) && !/бокс|комбо/i.test(i.name))
      .filter((i) => !/соус/i.test(i.category))
      .sort((a, b) => a.price_kzt - b.price_kzt);
    const option = satisfying[0];
    if (option) {
      p.facts.push(
        "На " + formatKzt(budget) + " на " + people + " человек в меню ничего нет, но вот самый выгодный сытный вариант: " + option.name + " (" + option.restaurant + ") × " + people + " = " + formatKzt(option.price_kzt * people) + "." + discountNote,
      );
      p.questions.push("Добавить в корзину?");
      p.dishes.push(dishFact(option));
    } else {
      p.facts.push("На " + formatKzt(budget) + " на " + people + " человек в меню ничего нет." + discountNote);
      for (const c of cheap) p.dishes.push(dishFact(c));
    }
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
  if (/^торт\s+тагам|\sторт\s+тагам/.test(folded) && session.pendingProposalIds?.length) {
    const acceptedKazakh = acceptProposedSet(session, folded, turn, rulesApplied, clock.minutes);
    if (acceptedKazakh) return { payload: acceptedKazakh };
  }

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

  const accepted = acceptProposedSet(session, folded, turn, rulesApplied, clock.minutes);
  if (accepted) return { payload: accepted };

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
    const mainRest = rests[0].name;
    const people = slots.headcount ?? 1;
    p.restaurants = [{ name: mainRest, why: rests[0].why }];
    if (!slots.cuisine) {
      p.facts.push("Здесь есть сытные основные блюда на " + people + (people === 1 ? " человека." : " человек."));
    }
    const set = proposeSet(mainRest, { ...slots, headcount: people });
    if (!set.length) {
      p.facts.push("В выбранных условиях не нашлось блюда в бюджете. Могу расширить ресторан или бюджет.");
    }
    if (slots.noSpicy || slots.spicy === false) {
      p.facts.push(
        session.language === "kz"
          ? "Ащы емес тағамдарды таңдадым — мәзірдегі ащылық белгісі бойынша, сіз сұрағандай."
          : "Подобрал без острых блюд (по отметке остроты в меню), как вы просили.",
      );
    }
    const grouped = new Map<string, { item: MenuItem; qty: number }>();
    for (const item of set) {
      const g = grouped.get(item.id);
      if (g) g.qty += 1;
      else grouped.set(item.id, { item, qty: 1 });
    }
    let sum = 0;
    for (const { item, qty } of grouped.values()) {
      p.dishes.push(dishFact(item));
      p.warnings.push(...itemWarnings(item, slots));
      p.facts.push(`${item.name}${qty > 1 ? ` ×${qty}` : ""} из ${item.restaurant} — ${formatKzt(item.price_kzt * qty)}.`);
      sum += item.price_kzt * qty;
    }
    p.totals = { subtotal: sum, perPerson: slots.headcount ? Math.round(sum / slots.headcount) : undefined };
    if (slots.budgetKzt) {
      p.facts.push(`Готовый сет на ${people} ${people === 1 ? "человека" : "человек"}: ${formatKzt(sum)} при бюджете ${formatKzt(slots.budgetKzt)}.`);
    }
    session.pendingProposalIds = set.map((s) => s.id);
    p.rulesApplied = rulesApplied;
    p.questions.push("Оформляем?");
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
  p.facts.push(session.language === "kz" ? "Мен Ақыл — MK Family мейрамханаларының AI-гидімін. Ақтөбедегі 8 мейрамхана, мәзір тек базадан." : "Я Акыл — AI-гид ресторанов MK Family: 8 ресторанов в Актобе, меню только из базы.");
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
  const zoneLabel = slots.fulfillment === "delivery" ? (slots.zone === "suburb" ? `пригород${slots.suburbName ? ` (${slots.suburbName})` : ""}` : "город") : null;
  const summaryLine = [
    guestLabel(session),
    fulfillmentLabel(slots.fulfillment),
    zoneLabel ? `зона: ${zoneLabel}` : null,
    slots.fulfillment === "delivery" && slots.address ? `адрес: ${slots.address}` : null,
    `время: ${timeLabel}`,
    `оплата: ${paymentLabel(slots.payment)}`,
  ].filter(Boolean).join(", ") + ".";
  p.facts.push(summaryLine);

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
  p.facts.push(summaryLine);
  p.warnings.push(...order.warnings.map((w) => w.label));
  session.cart = [];
  session.lastAsked = undefined;
  return { payload: p, order };
}

export function cartLines(session: Session): CartLine[] {
  return session.cart;
}
