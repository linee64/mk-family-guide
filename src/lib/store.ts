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

type Row = { id: string; payload: unknown };

/**
 * Persistence model.
 *
 * Remote (Supabase REST or Postgres): every session, order, lost-demand row and
 * operator rule is its own row in mk_store:
 *   session:<id>, order:<id>, lost:<id>, rule:<id>, meta (includeDemoSeed)
 * plus tombstones deleted:<kind>:<id>.
 * The legacy single blob row "main" is still read (backward compatibility with
 * DEMO-1001..1004, LD-DEMO-1..3 and older live data) but is never rewritten, so
 * concurrent serverless instances can no longer overwrite each other's data.
 * Every read goes to the database (no per-instance memory cache) and every
 * write is awaited before the HTTP response is returned.
 *
 * Local disk (tests / no remote configured): the whole JSON file, as before.
 */

function remoteKind(): "pg" | "supabase" | null {
  if (process.env.STORE_PATH) return null;
  if (process.env.DATABASE_URL?.trim()) return "pg";
  if (process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SECRET_KEY?.trim()) return "supabase";
  return null;
}

function normalize(parsed: Partial<StoreData> | null | undefined): StoreData {
  return {
    sessions: parsed?.sessions ?? {},
    orders: parsed?.orders ?? [],
    lostDemand: parsed?.lostDemand ?? [],
    rules: parsed?.rules ?? [],
    includeDemoSeed: parsed?.includeDemoSeed ?? true,
    demoSeeded: parsed?.demoSeeded ?? false,
  };
}

function readDisk(): StoreData {
  const path = storePath();
  try {
    if (!existsSync(path)) return seedDemo({ ...EMPTY, sessions: {}, orders: [], lostDemand: [], rules: [] });
    const parsed = JSON.parse(readFileSync(path, "utf8")) as StoreData;
    return seedDemo(normalize(parsed));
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

async function pgRows(): Promise<Row[]> {
  const pg = await import("pg");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL!.trim() });
  await client.connect();
  try {
    await client.query("create table if not exists mk_store (id text primary key, payload jsonb not null)");
    const res = await client.query("select id, payload from mk_store");
    return res.rows as Row[];
  } finally {
    await client.end();
  }
}

async function pgUpsert(rows: Row[]): Promise<void> {
  if (!rows.length) return;
  const pg = await import("pg");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL!.trim() });
  await client.connect();
  try {
    await client.query("create table if not exists mk_store (id text primary key, payload jsonb not null)");
    for (const row of rows) {
      await client.query(
        "insert into mk_store (id, payload) values ($1, $2::jsonb) on conflict (id) do update set payload = excluded.payload",
        [row.id, JSON.stringify(row.payload)],
      );
    }
  } finally {
    await client.end();
  }
}

async function supabaseRows(): Promise<Row[]> {
  const url = process.env.SUPABASE_URL!.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY!.trim();
  const out: Row[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const res = await fetch(`${url}/rest/v1/mk_store?select=id,payload&order=id.asc`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Range: `${from}-${from + page - 1}`,
        "Cache-Control": "no-cache",
      },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`supabase read failed: ${res.status}`);
    const rows = (await res.json()) as Row[];
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}

async function supabaseUpsert(rows: Row[]): Promise<void> {
  if (!rows.length) return;
  const url = process.env.SUPABASE_URL!.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY!.trim();
  const res = await fetch(`${url}/rest/v1/mk_store?on_conflict=id`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`supabase write failed: ${res.status} ${await res.text().catch(() => "")}`);
}

async function remoteRows(): Promise<Row[]> {
  return remoteKind() === "pg" ? pgRows() : supabaseRows();
}

async function remoteUpsert(rows: Row[]): Promise<void> {
  if (remoteKind() === "pg") await pgUpsert(rows);
  else await supabaseUpsert(rows);
}

type Kind = "session" | "order" | "lost" | "rule";

function assemble(rows: Row[]): { data: StoreData; present: Set<string> } {
  const present = new Set(rows.map((r) => r.id));
  const main = rows.find((r) => r.id === "main")?.payload as Partial<StoreData> | undefined;
  const data = normalize(main ? structuredClone(main) : null);
  const deleted = new Set(rows.filter((r) => r.id.startsWith("deleted:")).map((r) => r.id.slice("deleted:".length)));

  const sessions = new Map<string, Session>(Object.entries(data.sessions));
  const orders = new Map<string, Order>(data.orders.map((o) => [o.id, o]));
  const lost = new Map<string, LostDemand>(data.lostDemand.map((l) => [l.id, l]));
  const rules = new Map<string, OperatorRule>(data.rules.map((r) => [r.id, r]));

  for (const row of rows) {
    const idx = row.id.indexOf(":");
    if (idx < 0 || !row.payload) continue;
    const kind = row.id.slice(0, idx);
    const key = row.id.slice(idx + 1);
    if (kind === "session") sessions.set(key, row.payload as Session);
    else if (kind === "order") orders.set(key, row.payload as Order);
    else if (kind === "lost") lost.set(key, row.payload as LostDemand);
    else if (kind === "rule") rules.set(key, row.payload as OperatorRule);
    else if (row.id === "meta") {
      const meta = row.payload as { includeDemoSeed?: boolean };
      if (typeof meta.includeDemoSeed === "boolean") data.includeDemoSeed = meta.includeDemoSeed;
    }
  }

  data.sessions = Object.fromEntries([...sessions].filter(([id]) => !deleted.has(`session:${id}`)));
  data.orders = [...orders.values()].filter((o) => !deleted.has(`order:${o.id}`));
  data.lostDemand = [...lost.values()].filter((l) => !deleted.has(`lost:${l.id}`));
  data.rules = [...rules.values()].filter((r) => !deleted.has(`rule:${r.id}`));

  // Newest first, matching the previous unshift() behaviour.
  data.orders.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  data.lostDemand.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  data.rules.sort((a, b) => ((b as { createdAt?: string }).createdAt ?? "").localeCompare((a as { createdAt?: string }).createdAt ?? ""));
  return { data: seedDemo(data), present };
}

async function loadRemote(): Promise<{ data: StoreData; present: Set<string> }> {
  const rows = await remoteRows();
  const assembled = assemble(rows);
  // Persist demo seed as individual rows once, without touching "main".
  const missing: Row[] = [];
  for (const o of assembled.data.orders) {
    if (o.demo && !assembled.present.has(`order:${o.id}`) && !(assembled.present.has("main") && mainHas(rows, "orders", o.id))) {
      missing.push({ id: `order:${o.id}`, payload: o });
    }
  }
  for (const l of assembled.data.lostDemand) {
    if (l.demo && !assembled.present.has(`lost:${l.id}`) && !(assembled.present.has("main") && mainHas(rows, "lostDemand", l.id))) {
      missing.push({ id: `lost:${l.id}`, payload: l });
    }
  }
  if (missing.length) await remoteUpsert(missing).catch(() => undefined);
  return assembled;
}

function mainHas(rows: Row[], key: "orders" | "lostDemand", id: string): boolean {
  const main = rows.find((r) => r.id === "main")?.payload as Partial<StoreData> | undefined;
  return Boolean(main?.[key]?.some((x) => x.id === id));
}

export async function loadStore(): Promise<StoreData> {
  if (!remoteKind()) return readDisk();
  try {
    return (await loadRemote()).data;
  } catch (error) {
    console.error("store: remote read failed", error);
    return readDisk();
  }
}

async function writeRows(rows: Row[], localMutate: (data: StoreData) => void): Promise<void> {
  if (remoteKind()) {
    try {
      await remoteUpsert(rows);
      return;
    } catch (error) {
      console.error("store: remote write failed", error);
    }
  }
  const data = readDisk();
  localMutate(data);
  try {
    atomicWrite(data);
  } catch {
    writeFileSync("/tmp/mk-family-store.json", JSON.stringify(data, null, 2), "utf8");
  }
}

/** Kept for compatibility: persists a whole snapshot as individual rows. */
export async function saveStore(data: StoreData): Promise<void> {
  const rows: Row[] = [
    ...Object.values(data.sessions).map((s) => ({ id: `session:${s.id}`, payload: s })),
    ...data.orders.map((o) => ({ id: `order:${o.id}`, payload: o })),
    ...data.lostDemand.map((l) => ({ id: `lost:${l.id}`, payload: l })),
    ...data.rules.map((r) => ({ id: `rule:${r.id}`, payload: r })),
    { id: "meta", payload: { includeDemoSeed: data.includeDemoSeed } },
  ];
  if (remoteKind()) {
    try {
      await remoteUpsert(rows);
      return;
    } catch (error) {
      console.error("store: remote write failed", error);
    }
  }
  try {
    atomicWrite(data);
  } catch {
    writeFileSync("/tmp/mk-family-store.json", JSON.stringify(data, null, 2), "utf8");
  }
}

export async function getSession(id: string): Promise<Session | undefined> {
  if (remoteKind()) {
    // Fast path: the session row, falling back to the legacy blob.
    try {
      const store = (await loadRemote()).data;
      return store.sessions[id];
    } catch (error) {
      console.error("store: remote read failed", error);
    }
  }
  return readDisk().sessions[id];
}

const MAX_MESSAGES = 40;

export async function putSession(session: Session): Promise<void> {
  if (session.messages.length > MAX_MESSAGES) {
    session.messages = session.messages.slice(-MAX_MESSAGES);
  }
  await writeRows([{ id: `session:${session.id}`, payload: session }], (data) => {
    data.sessions[session.id] = session;
  });
}

export async function addOrder(order: Order): Promise<void> {
  await writeRows([{ id: `order:${order.id}`, payload: order }], (data) => {
    data.orders = [order, ...data.orders.filter((o) => o.id !== order.id)];
  });
}

export async function addLostDemand(row: LostDemand): Promise<void> {
  await writeRows([{ id: `lost:${row.id}`, payload: row }], (data) => {
    data.lostDemand = [row, ...data.lostDemand.filter((l) => l.id !== row.id)];
  });
}

export async function deleteItems(kind: Kind, ids: string[]): Promise<void> {
  await writeRows(
    ids.map((id) => ({ id: `deleted:${kind}:${id}`, payload: { deletedAt: new Date().toISOString() } })),
    (data) => {
      if (kind === "order") data.orders = data.orders.filter((o) => !ids.includes(o.id));
      if (kind === "lost") data.lostDemand = data.lostDemand.filter((o) => !ids.includes(o.id));
      if (kind === "session") for (const id of ids) delete data.sessions[id];
      if (kind === "rule") data.rules = data.rules.filter((o) => !ids.includes(o.id));
    },
  );
}

export async function listOrders(includeDemo = true): Promise<Order[]> {
  const store = await loadStore();
  return includeDemo && store.includeDemoSeed ? store.orders : store.orders.filter((o) => !o.demo);
}

export async function listLostDemand(includeDemo = true): Promise<LostDemand[]> {
  const store = await loadStore();
  return includeDemo && store.includeDemoSeed ? store.lostDemand : store.lostDemand.filter((o) => !o.demo);
}

export async function listSessions(): Promise<Session[]> {
  const store = await loadStore();
  return Object.values(store.sessions);
}

export async function listRules(): Promise<OperatorRule[]> {
  return (await loadStore()).rules;
}

export async function upsertRule(rule: OperatorRule): Promise<void> {
  await writeRows([{ id: `rule:${rule.id}`, payload: rule }], (data) => {
    const idx = data.rules.findIndex((r) => r.id === rule.id);
    if (idx >= 0) data.rules[idx] = rule;
    else data.rules.unshift(rule);
  });
}

export async function setIncludeDemo(include: boolean): Promise<void> {
  await writeRows([{ id: "meta", payload: { includeDemoSeed: include } }], (data) => {
    data.includeDemoSeed = include;
  });
}

export function resetMemoryStore() {
  // No in-memory cache any more; kept for tests.
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
