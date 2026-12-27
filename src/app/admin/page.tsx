"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import {
  CHANNEL_LABELS,
  FULFILLMENT_LABELS,
  LOST_REASON_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_LABELS,
  ZONE_LABELS,
  labelOf,
} from "@/lib/admin-labels";

type Order = {
  id: string;
  guestName?: string;
  items: Array<{ name: string; restaurant: string; qty: number; line_kzt: number; itemId: string }>;
  fulfillment: string;
  status?: string;
  channel?: string;
  zone?: string;
  suburbName?: string;
  address?: string;
  time?: string;
  payment?: string;
  total: number;
  warnings: Array<{ label: string }>;
  demo?: boolean;
  createdAt: string;
  deliveryTotalNote: string;
};

type Lost = { id: string; query: string; reason: string; estimated_kzt: number; demo?: boolean; createdAt: string };
type Rule = { id: string; text: string; enabled: boolean; rejected?: boolean; rejectReason?: string };

export default function AdminPage() {
  const [tab, setTab] = useState<"orders" | "money" | "rules">("orders");
  const [orders, setOrders] = useState<Order[]>([]);
  const [kpis, setKpis] = useState({ revenue_kzt: 0, aggregator_commission_saved_kzt: 0, cross_brand_kzt: 0, lost_demand_kzt: 0 });
  const [lost, setLost] = useState<Lost[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [ruleText, setRuleText] = useState("");
  const [demo, setDemo] = useState(true);
  const [error, setError] = useState("");
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");

  async function refresh() {
    const opts = { credentials: "include" as const };
    const [oRes, aRes, rRes] = await Promise.all([
      fetch("/api/admin/orders", opts),
      fetch("/api/admin/analytics", opts),
      fetch("/api/admin/rules", opts),
    ]);
    if ([oRes, aRes, rRes].some((res) => res.status === 401)) {
      setAuthed(false);
      return;
    }
    const [o, a, r] = await Promise.all([oRes.json(), aRes.json(), rRes.json()]);
    setOrders(o.orders || []);
    setDemo(Boolean(a.includeDemoSeed));
    setKpis(a.kpis);
    setLost(a.lostDemand || []);
    setRules(r.rules || []);
  }

  useEffect(() => {
    void fetch("/api/admin/me", { credentials: "include" }).then((res) => {
      setAuthed(res.ok);
      if (res.ok) void refresh();
    });
  }, []);

  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => void refresh(), 4000);
    return () => clearInterval(t);
  }, [authed]);

  async function login(e: FormEvent) {
    e.preventDefault();
    setLoginError("");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      setLoginError("Неверный пароль");
      return;
    }
    setPassword("");
    setAuthed(true);
    await refresh();
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST", credentials: "include" });
    setAuthed(false);
    setOrders([]);
    setRules([]);
    setLost([]);
  }

  async function toggleDemo() {
    await fetch("/api/admin/analytics", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ includeDemoSeed: !demo }),
    });
    await refresh();
  }

  async function addRule(e: FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/admin/rules", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: ruleText }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.reason || "Правило отклонено");
    setRuleText("");
    await refresh();
  }

  async function toggleRule(rule: Rule) {
    await fetch("/api/admin/rules", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: rule.id, enabled: !rule.enabled }),
    });
    await refresh();
  }

  const tabs = [
    ["orders", "Заказы"],
    ["money", "Деньги и спрос"],
    ["rules", "Обучение бота"],
  ] as const;

  if (authed === null) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="text-sm text-[var(--muted)]">Проверяем доступ…</p>
      </main>
    );
  }

  if (!authed) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <form onSubmit={(e) => void login(e)} className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
          <Link href="/" className="text-sm text-[var(--muted)]">← На главную</Link>
          <h1 className="mt-3 font-[family-name:var(--font-serif)] text-3xl">Вход в кабинет менеджера</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Введите пароль менеджера, чтобы открыть заказы, аналитику и правила бота.</p>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Пароль"
            aria-label="Пароль"
            className="mt-5 w-full rounded-xl border border-[var(--line)] px-4 py-3"
            autoComplete="current-password"
          />
          {loginError && <p className="mt-2 text-sm text-[var(--accent)]">{loginError}</p>}
          <button className="mt-4 w-full rounded-xl bg-[var(--ink)] px-5 py-3 text-white">Войти</button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen px-4 py-6 md:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/" className="text-sm text-[var(--muted)]">← На главную</Link>
            <h1 className="font-[family-name:var(--font-serif)] text-3xl">Кабинет менеджера</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void toggleDemo()} className="rounded-full border border-[var(--line)] px-4 py-2 text-sm">
              {demo ? "Скрыть демо-данные" : "Показать демо-данные"}
            </button>
            <button onClick={() => void logout()} className="rounded-full border border-[var(--line)] px-4 py-2 text-sm">
              Выйти
            </button>
          </div>
        </div>
        <div className="mb-6 flex gap-2">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-full px-4 py-2 text-sm ${tab === id ? "bg-[var(--ink)] text-white" : "border border-[var(--line)]"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "orders" && (
          <div className="grid gap-4">
            {orders.map((order) => (
              <article key={order.id} className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">{order.guestName || "Гость"} · {labelOf(ORDER_STATUS_LABELS, order.status, "Передан оператору")}</div>
                  <div className="text-sm text-[var(--muted)]">{new Date(order.createdAt).toLocaleString("ru-RU")}</div>
                </div>
                {order.demo && <p className="mt-1 text-xs uppercase tracking-wide text-[var(--accent)]">Демо-сид</p>}
                <ul className="mt-3 text-sm">
                  {order.items.map((i) => (
                    <li key={i.itemId + i.name}>{i.name} ×{i.qty} · {i.restaurant} · {i.line_kzt.toLocaleString("ru-RU")} ₸</li>
                  ))}
                </ul>
                <p className="mt-3 text-sm text-[var(--muted)]">
                  {labelOf(FULFILLMENT_LABELS, order.fulfillment, "Самовывоз")}
                  {order.channel ? ` · ${labelOf(CHANNEL_LABELS, order.channel)}` : ""}
                  {order.zone ? ` · ${order.zone === "suburb" ? order.suburbName || labelOf(ZONE_LABELS, "suburb") : labelOf(ZONE_LABELS, "city")}` : ""}
                  {order.address ? ` · ${order.address}` : ""}
                  {order.time ? ` · ${order.time}` : ""}
                  {order.payment ? ` · ${labelOf(PAYMENT_LABELS, order.payment, "Оплата")}` : ""}
                </p>
                <p className="mt-1 font-semibold">{order.total.toLocaleString("ru-RU")} ₸ · {order.deliveryTotalNote}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {order.warnings.map((w) => (
                    <span key={w.label} className="rounded-full bg-[#f3e0d4] px-3 py-1 text-xs">{w.label}</span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}

        {tab === "money" && (
          <div>
            <div className="grid gap-4 md:grid-cols-4">
              {[
                ["Выручка", kpis.revenue_kzt],
                ["Сэкономлено на комиссиях агрегаторов (~30% Wolt/Glovo)", kpis.aggregator_commission_saved_kzt],
                ["Кросс-продажи между 8 брендами", kpis.cross_brand_kzt],
                ["Упущенный спрос", kpis.lost_demand_kzt],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
                  <div className="text-xs text-[var(--muted)]">{label}</div>
                  <div className="mt-2 font-[family-name:var(--font-serif)] text-2xl">{Number(value).toLocaleString("ru-RU")} ₸</div>
                </div>
              ))}
            </div>
            {demo && <p className="mt-3 text-xs text-[var(--muted)]">В цифрах есть демо-сид, он помечен и отключается кнопкой сверху. Живые чаты добавляют строки сразу.</p>}
            <h2 className="mt-8 font-[family-name:var(--font-serif)] text-xl">Упущенный спрос</h2>
            <div className="mt-3 overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--card)]">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                    <th className="p-3">Запрос</th>
                    <th className="p-3">Причина</th>
                    <th className="p-3">Оценка</th>
                  </tr>
                </thead>
                <tbody>
                  {lost.map((row) => (
                    <tr key={row.id} className="border-b border-[var(--line)]">
                      <td className="p-3">{row.query}{row.demo ? " · демо" : ""}</td>
                      <td className="p-3">{labelOf(LOST_REASON_LABELS, row.reason, "Другая причина")}</td>
                      <td className="p-3">{row.estimated_kzt.toLocaleString("ru-RU")} ₸</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "rules" && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
            <p className="text-sm text-[var(--muted)]">Правило применяется к следующим чатам. Цены, скидки и выдуманные блюда запрещены.</p>
            <form onSubmit={(e) => void addRule(e)} className="mt-4 flex flex-col gap-3 md:flex-row">
              <input
                value={ruleText}
                onChange={(e) => setRuleText(e.target.value)}
                placeholder='Например: Если просят банкет от 30 000 ₸ — сразу помечай VIP'
                className="flex-1 rounded-xl border border-[var(--line)] px-4 py-3"
              />
              <button className="rounded-xl bg-[var(--ink)] px-5 py-3 text-white">Сохранить</button>
            </form>
            {error && <p className="mt-2 text-sm text-[var(--accent)]">{error}</p>}
            <ul className="mt-5 space-y-3">
              {rules.map((rule) => (
                <li key={rule.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-3">
                  <div>
                    <div>{rule.text}</div>
                    {rule.rejected && <div className="text-xs text-[var(--accent)]">{rule.rejectReason}</div>}
                  </div>
                  <button onClick={() => void toggleRule(rule)} className="rounded-full border border-[var(--line)] px-3 py-1 text-sm">
                    {rule.enabled ? "Вкл" : "Выкл"}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}
