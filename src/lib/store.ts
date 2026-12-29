import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type {
  LostDemand,
  OperatorRule,
  Order,
  Session,
  StoreData,
} from "./types";

const EMPTY: StoreData = {
  sessions: {},
  orders: [],
  lostDemand: [],
  rules: [],
  includeDemoSeed: true,
  demoSeeded: false,
};

function storePath(): string {
  if (process.env.STORE_PATH) return process.env.STORE_PATH;
  const primary = join(process.cwd(), "data/store.json");
  try {
    mkdirSync(dirname(primary), { recursive: true });
    writeFileSync(join(process.cwd(), "data/.write-test"), "ok");
    return primary;
  } catch {
    return "/tmp/mk-family-store.json";
  }
}

function seedDemo(data: StoreData): StoreData {
  if (data.demoSeeded && data.orders.some((o) => o.id === "DEMO-1004")) return data;
  const now = Date.now();
  const demoOrders: Order[] = [
    {
      id: "DEMO-1001",
      sessionId: "demo",
      channel: "whatsapp",
      guestName: "Айгерим",
      items: [
        { itemId: "MK302", name: "Плов чайханский", restaurant: "AFSONA", qty: 2, price_kzt: 3390, line_kzt: 6780 },
        { itemId: "MK358", name: "Пахлава фисташковая", restaurant: "AFSONA", qty: 2, price_kzt: 1690, line_kzt: 3380 },
      ],
      restaurants: ["AFSONA"],
      fulfillment: "delivery",
      zone: "city",
      address: "ул. Абулхаир хана, 12",
      time: "19:30",
      payment: "kaspi",
      subtotal: 10160,
      deliveryFees: [
        {
          restaurant: "AFSONA",
          subtotal: 10160,
          threshold: 7000,
          free: true,
          gap: 0,
          feeFrom: 600,
          feeNote: "Бесплатная доставка по городу от 7 000 ₸",
        },
      ],
      deliveryTotalNote: "Доставка бесплатно",
      total: 10160,
      warnings: [],
      status: "handed_to_operator",
      demo: true,
      createdAt: new Date(now - 86400000 * 2).toISOString(),
    },
    {
      id: "DEMO-1002",
      sessionId: "demo",
      channel: "web",
      guestName: "Офис, 10 гостей",
      items: [
        { itemId: "MK329", name: "Мангал сет «Ташкент»", restaurant: "AFSONA", qty: 1, price_kzt: 33990, line_kzt: 33990 },
      ],
      restaurants: ["AFSONA"],
      fulfillment: "pickup",
      time: "13:00",
      payment: "card",
      subtotal: 33990,
      deliveryFees: [],
      deliveryTotalNote: "Самовывоз",
      total: 33990,
      warnings: [
        { code: "vip", label: "VIP-чек ≥ 25 000 ₸" },
      ],
      status: "handed_to_operator",
      demo: true,
      createdAt: new Date(now - 86400000).toISOString(),
    },
    {
      id: "DEMO-1004",
      sessionId: "demo",
      channel: "web",
      guestName: "Мадина",
      items: [
        { itemId: "MK302", name: "Плов чайханский", restaurant: "AFSONA", qty: 1, price_kzt: 3390, line_kzt: 3390 },
        { itemId: "MK243", name: "ПАХЛАВА ДЖАВИС САРМА", restaurant: "NAN Cakes&Bakes", qty: 1, price_kzt: 1590, line_kzt: 1590 },
      ],
      restaurants: ["AFSONA", "NAN Cakes&Bakes"],
      fulfillment: "delivery",
      zone: "city",
      address: "пр. Абилкайыр-хана, 40",
      time: "20:00",
      payment: "kaspi",
      subtotal: 4980,
      deliveryFees: [],
      deliveryTotalNote: "Две доставки, курьер от 600 ₸ с каждого ресторана",
      total: 4980,
      warnings: [],
      status: "handed_to_operator",
      demo: true,
      createdAt: new Date(now - 1800000).toISOString(),
    },
    {
      id: "DEMO-1003",
      sessionId: "demo",
      channel: "whatsapp",
      guestName: "Данияр",
      items: [
        { itemId: "MK009", name: "Донер из курицы", restaurant: "Taksim Fast Food", qty: 2, price_kzt: 2890, line_kzt: 5780 },
        { itemId: "MK044", name: "Айран", restaurant: "Taksim Fast Food", qty: 2, price_kzt: 690, line_kzt: 1380 },
      ],
      restaurants: ["Taksim Fast Food"],
      fulfillment: "delivery",
      zone: "suburb",
      suburbName: "Нур-Сити",
      address: "Нур-Сити, 4",
      time: "20:10",
      payment: "cash",
      subtotal: 7160,
      deliveryFees: [
        {
          restaurant: "Taksim Fast Food",
          subtotal: 7160,
          threshold: 15000,
          free: false,
          gap: 7840,
          feeFrom: 600,
          feeNote: "Пригород: бесплатно от 15 000 ₸, иначе курьер от 600 ₸",
        },
      ],
      deliveryTotalNote: "Курьер от 600 ₸, сумму подтвердит оператор",
      total: 7160,
      warnings: [
        { code: "pepper", label: "⚠️ Перец отдельно" },
        { code: "conflict", label: "⚠️ Расхождение в описании" },
        { code: "suburb", label: "Пригород: порог 15 000 ₸" },
      ],
      status: "handed_to_operator",
      demo: true,
      createdAt: new Date(now - 3600000 * 5).toISOString(),
    },
  ];
  const demoLost: LostDemand[] = [
    {
      id: "LD-DEMO-1",
      sessionId: "demo",
      query: "пицца с ананасами из Sarqyt",
      reason: "unavailable_item",
      restaurant: "Sarqyt",
      estimated_kzt: 3500,
      demo: true,
      createdAt: new Date(now - 7200000).toISOString(),
    },
    {
      id: "LD-DEMO-2",
      sessionId: "demo",
      query: "доставка в 00:40",
      reason: "late_hour",
      estimated_kzt: 8000,
      demo: true,
      createdAt: new Date(now - 5400000).toISOString(),
    },
    {
      id: "LD-DEMO-3",
      sessionId: "demo",
      query: "Заречный, корзина 9 200 ₸",
      reason: "suburb_threshold",
      estimated_kzt: 9200,
      demo: true,
      createdAt: new Date(now - 4000000).toISOString(),
    },
  ];
  const liveOrders = data.orders.filter((o) => !o.demo);
  const existingDemo = new Map(data.orders.filter((o) => o.demo).map((o) => [o.id, o]));
  for (const order of demoOrders) existingDemo.set(order.id, order);
  data.orders = [...existingDemo.values(), ...liveOrders];
  const liveLost = data.lostDemand.filter((x) => !x.demo);
  const existingLost = new Map(data.lostDemand.filter((x) => x.demo).map((x) => [x.id, x]));
  for (const row of demoLost) existingLost.set(row.id, row);
  data.lostDemand = [...existingLost.values(), ...liveLost];
  data.demoSeeded = true;
  return data;
}

let memory: StoreData | null = null;
let writing: Promise<void> = Promise.resolve();

function readDisk(): StoreData {
  const path = storePath();
  try {
    if (!existsSync(path)) return seedDemo({ ...EMPTY, sessions: {}, orders: [], lostDemand: [], rules: [] });
    const parsed = JSON.parse(readFileSync(path, "utf8")) as StoreData;
    return seedDemo({
      sessions: parsed.sessions ?? {},
      orders: parsed.orders ?? [],
      lostDemand: parsed.lostDemand ?? [],
      rules: parsed.rules ?? [],
      includeDemoSeed: parsed.includeDemoSeed ?? true,
      demoSeeded: parsed.demoSeeded ?? false,
    });
  } catch {
    return seedDemo({ ...EMPTY, sessions: {}, orders: [], lostDemand: [], rules: [] });
  }
}

function atomicWrite(data: StoreData) {
  const path = storePath();
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  renameSync(tmp, path);
}

async function pgLoad(): Promise<StoreData | null> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  const pg = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      "create table if not exists mk_store (id text primary key, payload jsonb not null)",
    );
    const res = await client.query("select payload from mk_store where id = $1", ["main"]);
    if (!res.rows[0]) return null;
    return seedDemo(res.rows[0].payload as StoreData);
  } finally {
    await client.end();
  }
}

async function pgSave(data: StoreData): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  const pg = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      "create table if not exists mk_store (id text primary key, payload jsonb not null)",
    );
    await client.query(
      "insert into mk_store (id, payload) values ($1, $2::jsonb) on conflict (id) do update set payload = excluded.payload",
      ["main", JSON.stringify(data)],
    );
    return true;
  } finally {
    await client.end();
  }
}

async function supabaseLoad(): Promise<StoreData | null> {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/mk_store?id=eq.main&select=payload`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ payload: StoreData }>;
    return rows[0]?.payload ? seedDemo(rows[0].payload) : null;
  } catch {
    return null;
  }
}

async function supabaseSave(data: StoreData): Promise<boolean> {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url}/rest/v1/mk_store`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({ id: "main", payload: data }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function loadStore(): Promise<StoreData> {
  if (memory) return memory;
  memory = (await pgLoad()) ?? (await supabaseLoad()) ?? readDisk();
  if (!memory.demoSeeded) memory = seedDemo(memory);
  return memory;
}

export async function saveStore(data: StoreData): Promise<void> {
  memory = data;
  writing = writing.then(async () => {
    const savedPg = await pgSave(data).catch(() => false);
    const savedSb = savedPg ? true : await supabaseSave(data);
    if (!savedPg && !savedSb) {
      try {
        atomicWrite(data);
      } catch {
        const fallback = "/tmp/mk-family-store.json";
        writeFileSync(fallback, JSON.stringify(data, null, 2), "utf8");
      }
    }
  });
  await writing;
}

export async function getSession(id: string): Promise<Session | undefined> {
  const store = await loadStore();
  return store.sessions[id];
}

const MAX_SESSIONS = 300;
const MAX_MESSAGES = 40;
const MAX_ORDERS = 500;
const MAX_LOST = 500;

function trimStore(store: StoreData) {
  const ids = Object.keys(store.sessions);
  if (ids.length > MAX_SESSIONS) {
    const ranked = ids
      .map((id) => ({ id, at: store.sessions[id]?.updatedAt ?? "" }))
      .sort((a, b) => a.at.localeCompare(b.at));
    for (const row of ranked.slice(0, ids.length - MAX_SESSIONS)) {
      delete store.sessions[row.id];
    }
  }
  if (store.orders.length > MAX_ORDERS) store.orders = store.orders.slice(0, MAX_ORDERS);
  if (store.lostDemand.length > MAX_LOST) store.lostDemand = store.lostDemand.slice(0, MAX_LOST);
}

export async function putSession(session: Session): Promise<void> {
  const store = await loadStore();
  if (session.messages.length > MAX_MESSAGES) {
    session.messages = session.messages.slice(-MAX_MESSAGES);
  }
  store.sessions[session.id] = session;
  trimStore(store);
  await saveStore(store);
}

export async function addOrder(order: Order): Promise<void> {
  const store = await loadStore();
  store.orders.unshift(order);
  trimStore(store);
  await saveStore(store);
}

export async function addLostDemand(row: LostDemand): Promise<void> {
  const store = await loadStore();
  store.lostDemand.unshift(row);
  trimStore(store);
  await saveStore(store);
}

export async function listOrders(includeDemo = true): Promise<Order[]> {
  const store = await loadStore();
  return includeDemo && store.includeDemoSeed
    ? store.orders
    : store.orders.filter((o) => !o.demo);
}

export async function listLostDemand(includeDemo = true): Promise<LostDemand[]> {
  const store = await loadStore();
  return includeDemo && store.includeDemoSeed
    ? store.lostDemand
    : store.lostDemand.filter((o) => !o.demo);
}

export async function listSessions(): Promise<Session[]> {
  const store = await loadStore();
  return Object.values(store.sessions);
}

export async function listRules(): Promise<OperatorRule[]> {
  return (await loadStore()).rules;
}

export async function upsertRule(rule: OperatorRule): Promise<void> {
  const store = await loadStore();
  const idx = store.rules.findIndex((r) => r.id === rule.id);
  if (idx >= 0) store.rules[idx] = rule;
  else store.rules.unshift(rule);
  await saveStore(store);
}

export async function setIncludeDemo(include: boolean): Promise<void> {
  const store = await loadStore();
  store.includeDemoSeed = include;
  await saveStore(store);
}

export function resetMemoryStore() {
  memory = null;
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
