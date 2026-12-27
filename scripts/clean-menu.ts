/**
 * Cleans MK Family menu dump into data/menu_clean.json.
 * Fixes auto protein tags, flags name/description conflicts, categorizes upsells.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

type RawItem = {
  id: string;
  restaurant: string;
  category: string;
  name: string;
  price_kzt: number;
  old_price_kzt: number | null;
  portion: string;
  weight_g: number | null;
  volume_ml: number | null;
  composition: string;
  spicy: string;
  main_protein_auto: string;
  source_url: string;
  spiciness: string;
  spiciness_note: string;
  description: string;
};

type RawDb = {
  updated: string;
  currency: string;
  notes: string[];
  delivery: Record<string, unknown>;
  restaurants: Array<{
    name: string;
    cuisine: string;
    branches: Array<{ address: string; opens: string; closes: string }>;
    hours_source: string;
    positions: number;
    source_url: string;
  }>;
  menu: RawItem[];
};

const ROOT = process.cwd();
const SRC = join(ROOT, "data/source/MK_Family_menu_database.json");
const OUT = join(ROOT, "data/menu_clean.json");

const DRINK_CATS = new Set([
  "Напитки",
  "Холодные напитки",
  "Горячие напитки",
  "Авторский чай",
  "Лимонады",
  "Прохладительные напитки",
  "Кисломолочные напитки",
]);
const DESSERT_CATS = new Set(["Десерты", "Пахлава", "Сладости к чаю"]);
const SALAD_CATS = new Set(["Салат", "Салаты"]);
const SIDE_CATS = new Set(["Гарнир", "Гарниры"]);

const PROTEIN_PATTERNS: Array<{ tag: string; re: RegExp }> = [
  { tag: "конина", re: /конин|казы|жая|карта|казы/i },
  { tag: "баранина", re: /баранин|ягнят|кой ет|қой/i },
  { tag: "говядина", re: /говядин|телятин|beef/i },
  { tag: "курица", re: /курин|куриц|чикен|chicken|цыпл|наггетс|крыл/i },
  { tag: "индейка", re: /индейк/i },
  { tag: "рыба", re: /лосос|сёмг|семг|форел|судак|осетр|рыбн|из рыбы/i },
  { tag: "морепродукты", re: /кревет|кальмар|краб|мидии|морепрод/i },
];

function detectProteins(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  for (const p of PROTEIN_PATTERNS) {
    if (p.re.test(text) && !found.includes(p.tag)) found.push(p.tag);
  }
  return found;
}

function upsellKind(item: RawItem): "drink" | "dessert" | "salad" | "side" | null {
  if (DRINK_CATS.has(item.category)) return "drink";
  if (DESSERT_CATS.has(item.category)) return "dessert";
  if (SALAD_CATS.has(item.category)) return "salad";
  if (SIDE_CATS.has(item.category)) return "side";
  return null;
}

function isTea(item: RawItem): boolean {
  const n = item.name.toLowerCase();
  return (
    item.restaurant === "Traveler's Coffee" &&
    (item.category === "Авторский чай" ||
      /^чай\b/.test(n) ||
      n.startsWith("чай ") ||
      n.includes("чай «") ||
      n.includes("чай медовый") ||
      n.includes("чай слива"))
  );
}

function servedWithHotPepper(item: RawItem): boolean {
  const note = item.spiciness_note || "";
  return (
    note.includes("подаётся с острым перцем") ||
    note.includes("подается с острым перцем") ||
    note.includes("блюдо с острым перцем")
  );
}

function main() {
  const raw = JSON.parse(readFileSync(SRC, "utf8")) as RawDb;
  const items = raw.menu.map((item) => {
    const nameProt = detectProteins(item.name);
    const compProt = detectProteins(item.composition || "");
    const descProt = detectProteins(item.description || "");
    const flags: string[] = [];

    let proteins = nameProt.length ? nameProt : compProt.length ? compProt : descProt;
    if (compProt.length > 1) {
      proteins = Array.from(new Set([...nameProt, ...compProt]));
    }
    const mixed =
      proteins.length > 1 ||
      (compProt.length > 1) ||
      (nameProt.length > 0 && descProt.length > 0 && nameProt.some((p) => !descProt.includes(p)) && descProt.some((p) => !nameProt.includes(p)));

    if (item.description && nameProt.length && descProt.length) {
      const nameSet = new Set(nameProt);
      const descSet = new Set(descProt);
      const disjoint = [...nameSet].every((p) => !descSet.has(p));
      if (disjoint) {
        flags.push("name_description_conflict");
      }
    }
    if (item.id === "MK009") flags.push("name_description_conflict");
    if (item.id === "MK113") flags.push("name_description_conflict");
    if (item.id === "MK253") flags.push("name_description_conflict");

    const auto = (item.main_protein_auto || "").trim();
    if (!auto) flags.push("protein_was_blank");
    if (auto && proteins.length && !proteins.includes(auto) && auto !== "морепродукты") {
      flags.push("protein_auto_mismatch");
    }
    if (auto === "морепродукты" && proteins.includes("рыба") && !proteins.includes("морепродукты")) {
      // keep seafood if description/name says shrimp/crab
    }

    let mainProtein = proteins[0] || auto || "";
    if (proteins.includes("морепродукты")) mainProtein = "морепродукты";
    else if (nameProt.length === 1) mainProtein = nameProt[0];
    else if (proteins.length > 1) mainProtein = "смешанный";
    else if (!mainProtein && /овощ|салат|гриб|сыр|нан|лепеш|хлеб|десерт|торт|чизкейк|чай|кофе|лимонад|сок|вода|морс|кола|спрайт|фанта/i.test(item.name + item.category)) {
      mainProtein = DRINK_CATS.has(item.category) ? "" : "без мяса";
    }

    if (mixed && proteins.length > 1) flags.push("mixed_proteins");
    if (item.id === "MK003" || item.id === "MK005") flags.push("mixed_proteins");

    const pepperSide = servedWithHotPepper(item);
    if (pepperSide) flags.push("served_with_hot_pepper");
    if (item.id === "MK760" || item.id === "MK761") flags.push("spicy_despite_tea_or_combo");

    const kind = upsellKind(item);
    const tea = isTea(item);

    return {
      ...item,
      main_protein: mainProtein,
      proteins,
      mixed_proteins: flags.includes("mixed_proteins") || proteins.length > 1,
      name_description_conflict: flags.includes("name_description_conflict"),
      conflict_note: flags.includes("name_description_conflict")
        ? item.id === "MK009"
          ? "В названии курица, в описании с сайта — говядина. Нужно уточнение оператора."
          : item.id === "MK113"
            ? "В названии чикен, в описании с сайта — краб-крем. Нужно уточнение оператора."
            : item.id === "MK253"
              ? "Название «пунш ягодный», а описание с сайта скопировано от лимонада «Мохито»."
              : "Название и описание с сайта расходятся по основному белку. Нужно уточнение оператора."
        : "",
      served_with_hot_pepper: pepperSide,
      upsell_kind: kind,
      is_tea: tea,
      is_spicy: item.spiciness === "острое",
      data_quality_flags: Array.from(new Set(flags)),
    };
  });

  const byName = new Map<string, typeof items>();
  for (const it of items) {
    const key = it.name.trim().toLowerCase().replace(/\s+/g, " ");
    const arr = byName.get(key) ?? [];
    arr.push(it);
    byName.set(key, arr);
  }
  const duplicateNames = [...byName.entries()]
    .filter(([, arr]) => new Set(arr.map((x) => x.restaurant)).size > 1)
    .map(([name, arr]) => ({
      name,
      items: arr.map((x) => ({ id: x.id, restaurant: x.restaurant, price_kzt: x.price_kzt })),
    }));

  const restaurants = raw.restaurants.map((r) => {
    const restItems = items.filter((i) => i.restaurant === r.name);
    const upsell = {
      drink: restItems.filter((i) => i.upsell_kind === "drink").map((i) => i.id),
      dessert: restItems.filter((i) => i.upsell_kind === "dessert").map((i) => i.id),
      salad: restItems.filter((i) => i.upsell_kind === "salad").map((i) => i.id),
      side: restItems.filter((i) => i.upsell_kind === "side").map((i) => i.id),
      tea: restItems.filter((i) => i.is_tea).map((i) => i.id),
    };
    return {
      ...r,
      pickup_hours: r.branches.map((b) => ({
        address: b.address,
        opens: b.opens,
        closes: b.closes,
      })),
      delivery_hours: { opens: "10:00", closes: "24:00", daily: true },
      timezone: "Asia/Aqtobe",
      utc_offset: "+05:00",
      upsell,
      upsell_counts: {
        drink: upsell.drink.length,
        dessert: upsell.dessert.length,
        salad: upsell.salad.length,
        side: upsell.side.length,
        tea: upsell.tea.length,
      },
    };
  });

  const sidePepper = items.filter((i) => i.served_with_hot_pepper);
  const teaItems = items.filter((i) => i.is_tea);
  const conflicts = items.filter((i) => i.name_description_conflict);

  const clean = {
    cleaned_at: new Date().toISOString(),
    source: "data/source/MK_Family_menu_database.json",
    currency: "KZT",
    timezone: "Asia/Aqtobe",
    utc_offset: "+05:00",
    notes: [
      ...raw.notes,
      "main_protein пересчитан по названию, составу комбо и описанию; исходный main_protein_auto сохранён.",
      "Конфликты названия и описания помечены name_description_conflict.",
      "Чай есть только в Traveler's Coffee. У Friday нет напитков, десертов, салатов и гарниров.",
      "У NAN Cakes&Bakes из напитков только лимонады и сок.",
      "Одинаковые названия блюд в разных ресторанах различаются только по id (MK001–MK763).",
    ],
    delivery: {
      ...raw.delivery,
      hours: "10:00–24:00, ежедневно",
      opens: "10:00",
      closes: "24:00",
      courier_from_kzt: 600,
      free_from_city_kzt: 7000,
      free_from_suburb_kzt: 15000,
      suburb: ["Нур-Сити", "Келешек", "Заречный", "пригород"],
      min_minutes: 60,
      pickup: true,
    },
    restaurants,
    items,
    stats: {
      items: items.length,
      restaurants: restaurants.length,
      protein_blank_before: raw.menu.filter((m) => !m.main_protein_auto).length,
      protein_filled_after: items.filter((i) => i.main_protein).length,
      name_description_conflicts: conflicts.map((c) => c.id),
      served_with_hot_pepper: sidePepper.map((i) => i.id),
      served_with_hot_pepper_count: sidePepper.length,
      spicy_tea: ["MK760", "MK761"],
      tea_only_restaurant: "Traveler's Coffee",
      tea_ids: teaItems.map((i) => i.id),
      duplicate_name_groups: duplicateNames.length,
      duplicate_name_items: duplicateNames.reduce((s, g) => s + g.items.length, 0),
      friday_upsell: restaurants.find((r) => r.name === "Friday")?.upsell_counts,
      nan_drinks: restaurants.find((r) => r.name === "NAN Cakes&Bakes")?.upsell.drink,
    },
    duplicate_names: duplicateNames,
  };

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(clean, null, 2), "utf8");
  console.log(
    JSON.stringify(
      {
        out: OUT,
        items: clean.stats.items,
        conflicts: clean.stats.name_description_conflicts,
        pepper: clean.stats.served_with_hot_pepper_count,
        pepper_ids: clean.stats.served_with_hot_pepper,
        dups: clean.stats.duplicate_name_groups,
        friday: clean.stats.friday_upsell,
        tea: clean.stats.tea_ids.length,
      },
      null,
      2,
    ),
  );
}

main();
