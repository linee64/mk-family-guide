import { loadMenu, getRestaurant } from "./menu";

export type Clock = {
  iso: string;
  minutes: number;
  hhmm: string;
  weekday: string;
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Aktobe is UTC+5 year-round. */
export function aktobeClock(nowOverride?: string): Clock {
  const base = nowOverride ? new Date(nowOverride) : new Date();
  const aq = new Date(base.getTime() + 5 * 3600000);
  const minutes = aq.getUTCHours() * 60 + aq.getUTCMinutes();
  return {
    iso: aq.toISOString(),
    minutes,
    hhmm: `${pad(aq.getUTCHours())}:${pad(aq.getUTCMinutes())}`,
    weekday: aq.toLocaleDateString("ru-RU", { weekday: "long", timeZone: "UTC" }),
  };
}

export function parseHHMM(value: string): number {
  const [h, m] = value.split(":").map(Number);
  if (h === 24) return 24 * 60;
  return h * 60 + (m || 0);
}

export function formatMinutes(total: number): string {
  const n = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(n / 60);
  const m = n % 60;
  return `${pad(h)}:${pad(m)}`;
}

function inWindow(nowMin: number, opens: string, closes: string): boolean {
  const o = parseHHMM(opens);
  let c = parseHHMM(closes);
  if (closes === "24:00") c = 24 * 60;
  if (c <= o) {
    return nowMin >= o || nowMin < c;
  }
  return nowMin >= o && nowMin < c;
}

export function isDeliveryOpen(nowMin: number): boolean {
  const d = loadMenu().delivery;
  return inWindow(nowMin, d.opens, d.closes);
}

export function restaurantOpenNow(name: string, nowMin: number): boolean {
  const r = getRestaurant(name);
  if (!r) return false;
  return r.branches.some((b) => inWindow(nowMin, b.opens, b.closes));
}

export function openRestaurants(nowMin: number): string[] {
  return loadMenu()
    .restaurants.filter((r) => restaurantOpenNow(r.name, nowMin))
    .map((r) => r.name);
}

export function earliestReadyMinutes(nowMin: number): number {
  return nowMin + loadMenu().delivery.min_minutes;
}

/** Offer a little past the 60-minute minimum so a reply a minute later is still valid. */
export function offeredReadyMinutes(nowMin: number): number {
  const raw = nowMin + 65;
  return Math.ceil(raw / 5) * 5;
}

export function deliveryWindowOk(readyMin: number): boolean {
  const d = loadMenu().delivery;
  const o = parseHHMM(d.opens);
  const c = 24 * 60;
  const readyDay = readyMin % (24 * 60);
  return readyDay >= o && readyDay < c;
}

export function nextDeliverySlot(nowMin: number): { hhmm: string; note: string } {
  const minLead = loadMenu().delivery.min_minutes;
  let ready = offeredReadyMinutes(nowMin);
  if (!isDeliveryOpen(nowMin) || !deliveryWindowOk(nowMin + minLead)) {
    const open = parseHHMM(loadMenu().delivery.opens);
    if (nowMin < open) {
      ready = Math.max(open + minLead, nowMin + minLead);
    } else {
      ready = 24 * 60 + open + minLead;
    }
  }
  return {
    hhmm: formatMinutes(ready),
    note: `Доставка работает 10:00–24:00, нужно минимум ${minLead} минут на приготовление и дорогу.`,
  };
}

export function pickupPossible(nowMin: number): string[] {
  return openRestaurants(nowMin);
}
