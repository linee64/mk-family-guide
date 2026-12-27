import { detectRestaurant, searchItems } from "../menu";
import type { Lang, Payment, Session, Slots } from "../types";
import { detectLanguage, fold, isInjection } from "./normalize";

export type ParsedTurn = {
  language: Lang;
  slots: Partial<Slots>;
  raw: string;
  folded: string;
};

function emptySlots(): Slots {
  return {
    allergies: [],
    noSpicy: false,
    quickOrder: false,
    groupOrder: false,
    checkout: false,
    confirm: false,
    declineUpsell: false,
    acceptUpsell: false,
    injection: false,
    greet: false,
    reset: false,
  };
}

export function mergeSlots(session: Session, parsed: ParsedTurn): Slots {
  const next = { ...emptySlots(), ...session.slots, allergies: [...(session.slots.allergies || [])] };
  const s = parsed.slots;
  if (s.headcount) next.headcount = s.headcount;
  if (s.budgetKzt) next.budgetKzt = s.budgetKzt;
  if (typeof s.spicy === "boolean") next.spicy = s.spicy;
  if (s.cuisine) next.cuisine = s.cuisine;
  if (s.restaurant) next.restaurant = s.restaurant;
  next.dishQuery = s.dishQuery;
  next.itemIds = s.itemIds;
  if (s.fulfillment) next.fulfillment = s.fulfillment;
  if (s.zone) next.zone = s.zone;
  if (s.suburbName) next.suburbName = s.suburbName;
  if (s.address) next.address = s.address;
  if (s.requestedTime) next.requestedTime = s.requestedTime;
  if (s.requestedInMinutes) next.requestedInMinutes = s.requestedInMinutes;
  if (s.payment) next.payment = s.payment;
  if (s.guestName) next.guestName = s.guestName;
  if (s.allergies?.length) next.allergies = Array.from(new Set([...next.allergies, ...s.allergies]));
  if (s.noSpicy) next.noSpicy = true;
  if (s.quickOrder) next.quickOrder = true;
  if (s.groupOrder) next.groupOrder = true;
  if (s.checkout) next.checkout = true;
  if (s.confirm) next.confirm = true;
  next.declineUpsell = Boolean(s.declineUpsell);
  next.acceptUpsell = Boolean(s.acceptUpsell);
  next.injection = Boolean(s.injection);
  next.greet = Boolean(s.greet);
  next.reset = Boolean(s.reset);
  return next;
}

function parseHeadcount(t: string): number | undefined {
  const words: Record<string, number> = {
    одного: 1,
    одна: 1,
    один: 1,
    двоих: 2,
    двое: 2,
    два: 2,
    еки: 2,
    троих: 3,
    трое: 3,
    три: 3,
    уш: 3,
    четверых: 4,
    четверо: 4,
    четыре: 4,
    пятерых: 5,
    пятеро: 5,
    пять: 5,
    шестерых: 6,
    шестеро: 6,
    шесть: 6,
    семеро: 7,
    семь: 7,
    восьмеро: 8,
    восемь: 8,
    девять: 9,
    десятерых: 10,
    десять: 10,
    он: 10,
  };
  const m = t.match(/(?:нас|для)\s+(\d{1,2})(?!\d)\s*(?:человек|гост|адам|персон)?/);
  if (m) return Number(m[1]);
  const mBudgetSafe = t.match(/\bна\s+(\d{1,2})(?!\d)\s*(?:человек|гостей|адама|адамга|персон)/);
  if (mBudgetSafe) return Number(mBudgetSafe[1]);
  const m2 = t.match(/(\d{1,2})(?!\d)\s*(?:человек|гостей|адама|адамга|персон)/);
  if (m2) return Number(m2[1]);
  const m3 = t.match(/еки адамга|на двоих|нас двое|нас двоих/);
  if (m3) return 2;
  const m4 = t.match(/на троих|нас трое|нас троих|накорми троих|троих на/);
  if (m4) return 3;
  for (const [w, n] of Object.entries(words)) {
    if (new RegExp(`(?:нас|на)\\s+${w}`).test(t)) return n;
  }
  return undefined;
}

function parseBudget(t: string): number | undefined {
  const m = t.match(/(?:до|бюджет|дейин|дейін)\s*(\d[\d\s]{1,8})\s*(?:тг|тенге|kzt|₸)?/);
  if (m) return Number(m[1].replace(/\s/g, ""));
  const m2 = t.match(/(\d[\d\s]{2,8})\s*(?:тг|тенге|₸)\s*(?:дейин|дейін|бюджет)?/);
  if (m2 && /до|дейин|бюджет|дейін/.test(t)) return Number(m2[1].replace(/\s/g, ""));
  const m3 = t.match(/(\d[\d\s]{2,8})\s*(?:тг|тенге|₸)/);
  if (m3) return Number(m3[1].replace(/\s/g, ""));
  const m4 = t.match(/(?:на|до)\s+(\d[\d\s]{2,8})(?:\s|$)/);
  if (m4 && !/человек|гост|адам/.test(t.slice(t.indexOf(m4[1]), t.indexOf(m4[1]) + 16))) {
    return Number(m4[1].replace(/\s/g, ""));
  }
  return undefined;
}

export function parseRules(message: string): ParsedTurn {
  const folded = fold(message);
  const language = detectLanguage(message);
  const slots: Partial<Slots> = {
    injection: isInjection(message),
    greet: /^(привет|салем|салам|здравствуй|добрый|hi|hello)\b/.test(folded) || folded.includes("салем"),
    reset: /сброс|заново|новый заказ|басынан/.test(folded),
    declineUpsell: /нет[, ]*спасибо|не надо|не нужно|без этого|жок рахмет|керек емес/.test(folded),
    acceptUpsell:
      /добавь все|добавь всё|добавить все|добавить всё|с лепешк|и лепешк/.test(folded) ||
      (/да[, ]*(добав|беру)|давай/.test(folded) && /лепешк|пахлав|десерт|напит|салат|айран|лимонад/.test(folded)),
    confirm: /подтвержд|оформля|да[, ]*верно|все верно|заказ подтверждаю/.test(folded),
    checkout: /оформ|checkout|к оплате|заказать|подтверд/.test(folded),
    noSpicy: /без остро|не остро|ащы емес|неостр|не spicy/.test(folded),
    quickOrder: /что[- ]нибудь|бирдене|бирдеме|накорми|быстр(ый|о) заказ|до \d/.test(folded),
    groupOrder: /офисн|компани|на компанию|собери стол|банкет|нас\s*(?:[6-9]|1[0-2])/.test(folded),
  };

  const hc = parseHeadcount(folded);
  if (hc) slots.headcount = hc;
  if ((slots.headcount ?? 0) >= 6) slots.groupOrder = true;

  const budget = parseBudget(folded);
  if (budget) slots.budgetKzt = budget;

  if (slots.noSpicy) slots.spicy = false;
  else if (/остр|ащы(?! емес)|spicy/.test(folded) && !/без остро|ащы емес/.test(folded)) slots.spicy = true;

  if (/азиат|wok|суши|ролл|том ям|корей/.test(folded)) slots.cuisine = "азиатская";
  else if (/казах|бешбармак|казы|саркыт|sarqyt/.test(folded)) slots.cuisine = "казахская";
  else if (/турец|донер|кебаб|taksim/.test(folded)) slots.cuisine = "турецкая";
  else if (/десерт|торт|выпечк|нан/.test(folded)) slots.cuisine = "десерты";
  else if (/восточн|плов|лагман|афсон/.test(folded)) slots.cuisine = "восточная";
  else if (/кофе|завтрак|travel/.test(folded)) slots.cuisine = "кофейня";

  const rest = detectRestaurant(folded);
  if (rest) slots.restaurant = rest;

  if (/самовывоз|заберу|pickup|алып кетем|алып кет/.test(folded)) slots.fulfillment = "pickup";
  if (/доставк|привез|жеткиз|курьер/.test(folded)) slots.fulfillment = "delivery";

  if (/нур[- ]?сити|келешек|заречн|пригород/.test(folded)) {
    slots.zone = "suburb";
    if (/нур/.test(folded)) slots.suburbName = "Нур-Сити";
    else if (/келешек/.test(folded)) slots.suburbName = "Келешек";
    else if (/зареч/.test(folded)) slots.suburbName = "Заречный";
    else slots.suburbName = "пригород";
  } else if (/по городу|в городе|центр|городск/.test(folded)) {
    slots.zone = "city";
  }

  const time = folded.match(/(?:к|в|на)\s*(\d{1,2})[:.](\d{2})/);
  if (time) slots.requestedTime = `${time[1].padStart(2, "0")}:${time[2]}`;
  const inMin = folded.match(/через\s*(\d{1,3})\s*мин/);
  if (inMin) slots.requestedInMinutes = Number(inMin[1]);
  if (/через\s*час/.test(folded)) slots.requestedInMinutes = 60;

  let payment: Payment | undefined;
  if (/kaspi|каспи/.test(folded)) payment = "kaspi";
  else if (/карт/.test(folded)) payment = "card";
  else if (/налич/.test(folded)) payment = "cash";
  if (payment) slots.payment = payment;

  const named = message.match(/(?:имя|меня зовут|зовут)\s*[:\-]?\s*([A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі-]{2,40})/i);
  if (named) slots.guestName = named[1].trim();

  const allergies: string[] = [];
  if (/орех/.test(folded)) allergies.push("орехи");
  if (/молок|лактоз/.test(folded)) allergies.push("молоко");
  if (/глютен|пшениц/.test(folded)) allergies.push("глютен");
  if (/аллерг/.test(folded) && !allergies.length) allergies.push("аллергия");
  if (allergies.length) slots.allergies = allergies;

  const addr = message.match(/(?:адрес|улиц[аеу]|мкр|проспект|пр\.)[:\s]+(.{5,80})/i);
  if (addr) slots.address = addr[1].trim();
  else if (/ул\.|улица|мкр/.test(folded) && folded.length < 80) slots.address = message.trim();

  const dishHints = [
    "пицц",
    "донер",
    "плов",
    "торт",
    "бургер",
    "лагман",
    "бешбармак",
    "ролл",
    "шашлык",
    "суп",
    "салат",
    "десерт",
    "пахлав",
    "айран",
    "чай",
    "ананас",
    "кацу",
    "том ям",
    "том-ям",
  ];
  if (dishHints.some((h) => folded.includes(h))) {
    slots.dishQuery = message;
    const found = searchItems(folded, slots.restaurant);
    if (found.length === 1) slots.itemIds = [found[0].id];
  }

  if (/плов/.test(folded) && /торт|десерт/.test(folded)) {
    slots.itemIds = undefined;
    slots.dishQuery = message;
  }

  return { language, slots, raw: message, folded };
}

export function parseJsonFromLlm(text: string): Partial<Slots> | null {
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end < 0) return null;
    return JSON.parse(text.slice(start, end + 1)) as Partial<Slots>;
  } catch {
    return null;
  }
}
