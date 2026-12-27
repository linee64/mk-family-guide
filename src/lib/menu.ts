import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CleanMenu, MenuItem, Restaurant } from "./types";

let cache: CleanMenu | null = null;

export function loadMenu(): CleanMenu {
  if (cache) return cache;
  const path = join(process.cwd(), "data/menu_clean.json");
  cache = JSON.parse(readFileSync(path, "utf8")) as CleanMenu;
  return cache;
}

export function allItems(): MenuItem[] {
  return loadMenu().items;
}

export function getItem(id: string): MenuItem | undefined {
  return loadMenu().items.find((i) => i.id === id);
}

export function getRestaurant(name: string): Restaurant | undefined {
  return loadMenu().restaurants.find((r) => r.name === name);
}

export function itemsByRestaurant(name: string): MenuItem[] {
  return loadMenu().items.filter((i) => i.restaurant === name);
}

export function formatKzt(n: number): string {
  return `${Math.round(n).toLocaleString("ru-RU")} ₸`;
}

export const RESTAURANT_ALIASES: Array<{ name: string; keys: string[] }> = [
  { name: "Taksim Fast Food", keys: ["taksim", "таксим", "tff"] },
  { name: "Wok Point", keys: ["wok point", "wok", "вок поинт", "вокпоинт", "вок"] },
  { name: "Friday", keys: ["friday", "фрайдей", "фрайдэй", "фрайди"] },
  { name: "NAN Cakes&Bakes", keys: ["nan cakes", "cakes", "нан кейкс", "нан", "nan"] },
  { name: "AFSONA", keys: ["afsona family", "афсона фэмили", "афсона family"] },
  { name: "AFSONA", keys: ["afsona", "афсона", "афсона"] },
  { name: "Afsona Family", keys: ["afsona family", "афсона family", "афсона фэмили", "family"] },
  { name: "Sarqyt", keys: ["sarqyt", "саркыт", "саркыт", "sarkyt", "саркыт"] },
  { name: "Traveler's Coffee", keys: ["traveler", "travelers", "трэвелерс", "тревелерс", "кофейня"] },
];

export function detectRestaurant(text: string): string | undefined {
  const t = text.toLowerCase();
  if (/afsona family|афсона family|афсона фэмили/.test(t)) return "Afsona Family";
  const ordered = [
    { name: "Traveler's Coffee", keys: ["traveler", "travelers", "трэвелерс", "тревелерс"] },
    { name: "NAN Cakes&Bakes", keys: ["nan cakes", "cakes&bakes", "нан кейкс"] },
    { name: "Wok Point", keys: ["wok point", "вок поинт", "вокпоинт"] },
    { name: "Taksim Fast Food", keys: ["taksim", "таксим"] },
    { name: "Friday", keys: ["friday", "фрайдей", "фрайдэй", "фрайди"] },
    { name: "Sarqyt", keys: ["sarqyt", "саркыт", "sarkyt"] },
    { name: "Afsona Family", keys: ["afsona family"] },
    { name: "AFSONA", keys: ["afsona", "афсона"] },
    { name: "Wok Point", keys: ["wok", "вок"] },
    { name: "NAN Cakes&Bakes", keys: ["нан", " nan"] },
  ];
  for (const row of ordered) {
    if (row.keys.some((k) => t.includes(k))) return row.name;
  }
  return undefined;
}

export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»""„]/g, "")
    .replace(/[^a-zа-я0-9әғқңөұүһі\s-]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchItems(query: string, restaurant?: string): MenuItem[] {
  const q = normalizeName(query);
  if (!q) return [];
  const pool = restaurant ? itemsByRestaurant(restaurant) : allItems();
  const scored = pool
    .map((item) => {
      const n = normalizeName(item.name);
      let score = 0;
      if (n === q) score = 100;
      else if (n.includes(q) || q.includes(n)) score = 80;
      else {
        const words = q.split(" ").filter((w) => w.length > 2);
        const hit = words.filter((w) => n.includes(w)).length;
        if (hit) score = hit * 15;
      }
      return { item, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.price_kzt - b.item.price_kzt);
  return scored.map((x) => x.item);
}

export function isMainDish(item: MenuItem): boolean {
  if (item.upsell_kind) return false;
  if (["Соусы", "Хлеб"].includes(item.category)) return false;
  return item.price_kzt >= 990;
}

export function cheapestMains(limit = 5): MenuItem[] {
  return allItems()
    .filter(isMainDish)
    .sort((a, b) => a.price_kzt - b.price_kzt)
    .slice(0, limit);
}
