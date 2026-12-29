"use client";

import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Bike,
  Bot,
  LayoutDashboard,
  LogOut,
  Settings,
  ShoppingBag,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import {
  CHANNEL_LABELS,
  FULFILLMENT_LABELS,
  LOST_REASON_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_LABELS,
  ZONE_LABELS,
  labelOf,
} from "@/lib/admin-labels";
import { formatKzt } from "@/lib/format";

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
  warnings: Array<{ code?: string; label: string }>;
  demo?: boolean;
  createdAt: string;
  deliveryTotalNote: string;
};

type Lost = { id: string; query: string; reason: string; estimated_kzt: number; demo?: boolean; createdAt: string };
type Rule = { id: string; text: string; enabled: boolean; rejected?: boolean; rejectReason?: string };
type CatalogItem = {
  id: string;
  name: string;
  restaurant: string;
  category: string;
  price_kzt: number;
  is_spicy: boolean;
  served_with_hot_pepper: boolean;
  is_tea: boolean;
};
type Restaurant = {
  name: string;
  cuisine: string;
  positions: number;
  branches: Array<{ address: string; opens: string; closes: string }>;
};
type Dashboard = {
  live: {
    orders: number;
    revenue_kzt: number;
    avg_check_kzt: number;
    conversion_pct: number;
    sessions: number;
    lost_demand: number;
    lost_demand_kzt: number;
  };
  restaurants: Array<{ name: string; orders: number; revenue: number; items: number }>;
  recentOrders: Array<{ id: string; guestName?: string; total: number; status: string; createdAt: string; restaurants: string[] }>;
  trend: Array<{ date: string; orders: number; revenue: number }>;
  popularQueries: Array<{ query: string; count: number }>;
  popularDishes: Array<{ name: string; restaurant: string; qty: number }>;
  languages: { ru: number; kz: number; mixed: number; total: number };
  searchToOrder: { searches: number; orders: number; conversion_pct: number };
  unanswered: Array<{ query: string; reason: string; estimated_kzt: number }>;
  failedDialogs: Array<{ query: string; reason: string; estimated_kzt: number }>;
};

const SECTIONS = [
  ["overview", "Обзор", LayoutDashboard],
  ["orders", "Заказы", ShoppingBag],
  ["restaurants", "Рестораны", Store],
  ["menu", "Меню", UtensilsCrossed],
  ["analytics", "AI-аналитика", Bot],
  ["lost", "Упущенный спрос", BarChart3],
  ["delivery", "Доставка", Bike],
  ["settings", "Настройки", Settings],
] as const;

type Section = (typeof SECTIONS)[number][0];

const EMPTY_DASH: Dashboard = {
  live: { orders: 0, revenue_kzt: 0, avg_check_kzt: 0, conversion_pct: 0, sessions: 0, lost_demand: 0, lost_demand_kzt: 0 },
  restaurants: [],
  recentOrders: [],
  trend: [],
  popularQueries: [],
  popularDishes: [],
  languages: { ru: 0, kz: 0, mixed: 0, total: 0 },
  searchToOrder: { searches: 0, orders: 0, conversion_pct: 0 },
  unanswered: [],
  failedDialogs: [],
};

export default function AdminPage() {
  const [section, setSection] = useState<Section>("overview");
  const [orders, setOrders] = useState<Order[]>([]);
  const [kpis, setKpis] = useState({ revenue_kzt: 0, aggregator_commission_saved_kzt: 0, cross_brand_kzt: 0, lost_demand_kzt: 0, live_orders: 0 });
  const [dashboard, setDashboard] = useState<Dashboard>(EMPTY_DASH);
  const [lost, setLost] = useState<Lost[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [delivery, setDelivery] = useState<{
    hours: string;
    courier_from_kzt: number;
    free_from_city_kzt: number;
    free_from_suburb_kzt: number;
    suburb: string[];
    min_minutes: number;
  } | null>(null);
  const [channels, setChannels] = useState({ web: true, whatsapp: false, llm: false });
  const [ruleText, setRuleText] = useState("");
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState("");
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [query, setQuery] = useState("");
  const [restaurantFilter, setRestaurantFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [maxPrice, setMaxPrice] = useState("");
  const [page, setPage] = useState(0);

  const refresh = useCallback(async () => {
    const opts = { credentials: "include" as const };
    const [oRes, aRes, rRes, cRes] = await Promise.all([
      fetch(demo ? "/api/admin/orders" : "/api/admin/orders?demo=0", opts),
      fetch("/api/admin/analytics", opts),
      fetch("/api/admin/rules", opts),
      fetch("/api/admin/catalog", opts),
    ]);
    if ([oRes, aRes, rRes, cRes].some((res) => res.status === 401)) {
      setAuthed(false);
      return;
    }
    const [o, a, r, c] = await Promise.all([oRes.json(), aRes.json(), rRes.json(), cRes.json()]);
    setOrders(o.orders || []);
    setKpis(a.kpis);
    setDashboard(a.dashboard || EMPTY_DASH);
    setLost(a.lostDemand || []);
    setRules(r.rules || []);
    setRestaurants(c.restaurants || []);
    setItems(c.items || []);
    setDelivery(c.delivery || null);
    if (a.channels) setChannels(a.channels);
  }, [demo]);

  useEffect(() => {
    void fetch("/api/admin/me", { credentials: "include" }).then((res) => {
      setAuthed(res.ok);
      if (res.ok) void refresh();
    });
  }, [refresh]);

  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => void refresh(), 4000);
    return () => clearInterval(t);
  }, [authed, refresh]);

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
    const next = !demo;
    await fetch("/api/admin/analytics", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ includeDemoSeed: next }),
    });
    setDemo(next);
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

  const categories = useMemo(() => [...new Set(items.map((item) => item.category))].sort(), [items]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const max = Number(maxPrice);
    return items.filter((item) => {
      if (restaurantFilter !== "all" && item.restaurant !== restaurantFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (tagFilter === "spicy" && !item.is_spicy) return false;
      if (tagFilter === "pepper" && !item.served_with_hot_pepper) return false;
      if (tagFilter === "tea" && !item.is_tea) return false;
      if (maxPrice && Number.isFinite(max) && item.price_kzt > max) return false;
      if (q && !`${item.name} ${item.restaurant} ${item.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, query, restaurantFilter, categoryFilter, tagFilter, maxPrice]);
  const pageSize = 40;
  const pageItems = filtered.slice(page * pageSize, page * pageSize + pageSize);

  if (authed === null) {
    return (
      <main className="login-wrap">
        <div className="ui-card login-card">
          <Skeleton className="h-8" />
          <p className="hero-note">Проверяем доступ…</p>
        </div>
      </main>
    );
  }

  if (!authed) {
    return (
      <main>
        <div className="shell">
          <AppHeader />
        </div>
        <div className="login-wrap" style={{ minHeight: "auto", paddingTop: 24 }}>
        <form onSubmit={(e) => void login(e)} className="ui-card login-card">
          <h1 style={{ fontFamily: "var(--font-serif), serif", margin: "0" }}>Вход в кабинет менеджера</h1>
          <p className="hero-note">Введите пароль менеджера, чтобы открыть заказы, аналитику и правила бота.</p>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Пароль"
            aria-label="Пароль"
            autoComplete="current-password"
            style={{ marginTop: 16 }}
          />
          {loginError ? <p className="chat-error">{loginError}</p> : null}
          <Button type="submit" style={{ width: "100%", marginTop: 16 }}>Войти</Button>
        </form>
        </div>
      </main>
    );
  }

  const liveOrders = orders.filter((order) => !order.demo);
  const visibleOrders = demo ? orders : liveOrders;
  const visibleLost = demo ? lost : lost.filter((row) => !row.demo);

  return (
    <div className="admin-app">
      <div className="admin-shell">
        <aside className="admin-side">
          <Link href="/" className="brand-lockup">
            <strong>MK Family</strong>
            <span>Кабинет менеджера</span>
          </Link>
          <nav>
            {SECTIONS.map(([id, label, Icon]) => (
              <button key={id} type="button" className={`admin-link ${section === id ? "is-active" : ""}`} onClick={() => setSection(id)}>
                <Icon size={16} /> {label}
              </button>
            ))}
          </nav>
        </aside>
        <main className="admin-main">
          <AppHeader
            extra={
              <>
                <Button variant="secondary" onClick={() => void toggleDemo()}>
                  {demo ? "Скрыть демо-данные" : "Показать демо-данные"}
                </Button>
                <Button variant="secondary" onClick={() => void logout()}><LogOut size={16} /> Выйти</Button>
              </>
            }
          />
          <div>
            <p className="hero-note" style={{ margin: 0 }}>{SECTIONS.find(([id]) => id === section)?.[1]}</p>
            <h1 style={{ margin: 0, fontFamily: "var(--font-serif), serif" }}>Кабинет менеджера</h1>
          </div>
          <div className="admin-mobile-nav">
            {SECTIONS.map(([id, label]) => (
              <button key={id} type="button" className={`ui-tab ${section === id ? "is-active" : ""}`} onClick={() => setSection(id)}>
                {label}
              </button>
            ))}
          </div>

          {section === "overview" && (
            <div>
              <div className="kpi-grid">
                {[
                  ["Всего заказов", String(dashboard.live.orders)],
                  ["Выручка", formatKzt(dashboard.live.revenue_kzt)],
                  ["Средний чек", formatKzt(dashboard.live.avg_check_kzt)],
                  ["Конверсия сессий", `${dashboard.live.conversion_pct}%`],
                ].map(([label, value]) => (
                  <article key={label} className="ui-card kpi">
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </article>
                ))}
              </div>
              <p className="hero-note">
                Обзор считает только живые заказы и сессии. Сейчас сессий с сообщениями: {dashboard.live.sessions}.
                {demo ? ` Демо-сид включён: в списке заказов ${orders.length}, живых ${kpis.live_orders}.` : ""}
              </p>
              <h2>Эффективность по ресторанам</h2>
              {dashboard.restaurants.length === 0 ? (
                <p className="empty-state">Живых заказов пока нет, поэтому выручка по ресторанам равна 0.</p>
              ) : (
                <Table>
                  <thead><tr><Th>Ресторан</Th><Th>Заказы</Th><Th>Позиции</Th><Th>Выручка</Th></tr></thead>
                  <tbody>
                    {dashboard.restaurants.map((row) => (
                      <tr key={row.name}><Td>{row.name}</Td><Td>{row.orders}</Td><Td>{row.items}</Td><Td>{formatKzt(row.revenue)}</Td></tr>
                    ))}
                  </tbody>
                </Table>
              )}
              <h2>Тренд заказов</h2>
              {dashboard.trend.length === 0 ? <p className="empty-state">Пока нет живых заказов для тренда.</p> : (
                <Table>
                  <thead><tr><Th>Дата</Th><Th>Заказы</Th><Th>Выручка</Th></tr></thead>
                  <tbody>
                    {dashboard.trend.map((row) => (
                      <tr key={row.date}><Td>{row.date}</Td><Td>{row.orders}</Td><Td>{formatKzt(row.revenue)}</Td></tr>
                    ))}
                  </tbody>
                </Table>
              )}
              <h2>Последние заказы</h2>
              {dashboard.recentOrders.length === 0 ? <p className="empty-state">Живых заказов ещё нет.</p> : (
                <Table>
                  <thead><tr><Th>Заказ</Th><Th>Гость</Th><Th>Сумма</Th></tr></thead>
                  <tbody>
                    {dashboard.recentOrders.map((row) => (
                      <tr key={row.id}><Td>{row.id}</Td><Td>{row.guestName || "Гость"}</Td><Td>{formatKzt(row.total)}</Td></tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </div>
          )}

          {section === "orders" && (
            <div className="admin-grid">
              {visibleOrders.length === 0 ? <p className="empty-state">Заказов пока нет. Когда гость подтвердит заказ, карточка появится здесь.</p> : null}
              {visibleOrders.map((order) => {
                const vip = order.warnings.some((w) => w.code === "vip" || /VIP/.test(w.label));
                const allergy = order.warnings.some((w) => w.code === "allergy" || /аллерг/i.test(w.label));
                const pepper = order.warnings.some((w) => w.code === "pepper" || /перец/i.test(w.label));
                const byRest = [...new Set(order.items.map((i) => i.restaurant))];
                return (
                  <article key={order.id} className="ui-card panel">
                    <div className="site-header" style={{ padding: 0 }}>
                      <strong>{order.guestName || "Гость"} · {labelOf(ORDER_STATUS_LABELS, order.status, "Передан оператору")}</strong>
                      <span className="hero-note">{new Date(order.createdAt).toLocaleString("ru-RU")}</span>
                    </div>
                    {order.demo ? <Badge tone="demo">Демо-сид</Badge> : null}
                    <div className="flag-row">
                      {vip ? <Badge tone="vip">VIP</Badge> : null}
                      {allergy ? <Badge tone="warn">Аллергия</Badge> : null}
                      {pepper ? <Badge tone="warn">Острый перец</Badge> : null}
                    </div>
                    {byRest.map((restaurant) => (
                      <div key={restaurant} style={{ marginTop: 10 }}>
                        <strong>{restaurant}</strong>
                        <ul>
                          {order.items.filter((i) => i.restaurant === restaurant).map((i) => (
                            <li key={i.itemId + i.name}>{i.name} ×{i.qty} · {formatKzt(i.line_kzt)}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    <p className="hero-note">
                      {labelOf(FULFILLMENT_LABELS, order.fulfillment, "Самовывоз")}
                      {order.channel ? ` · ${labelOf(CHANNEL_LABELS, order.channel)}` : ""}
                      {order.zone ? ` · ${order.zone === "suburb" ? order.suburbName || labelOf(ZONE_LABELS, "suburb") : labelOf(ZONE_LABELS, "city")}` : ""}
                      {order.address ? ` · ${order.address}` : ""}
                      {order.time ? ` · ${order.time}` : ""}
                      {order.payment ? ` · ${labelOf(PAYMENT_LABELS, order.payment, "Оплата")}` : ""}
                    </p>
                    <p><strong>{formatKzt(order.total)}</strong> · {order.deliveryTotalNote}</p>
                  </article>
                );
              })}
            </div>
          )}

          {section === "restaurants" && (
            <div className="places-grid">
              {restaurants.map((restaurant) => (
                <article key={restaurant.name} className="ui-card place">
                  <Badge>{restaurant.cuisine}</Badge>
                  <h3>{restaurant.name}</h3>
                  <p>{restaurant.positions} позиций</p>
                  <ul>
                    {restaurant.branches.map((branch) => (
                      <li key={branch.address}>
                        <span>{branch.address}</span>
                        <b>{branch.opens}–{branch.closes}</b>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}

          {section === "menu" && (
            <div>
              <p className="hero-note">В каталоге {items.length} позиций из базы. Фильтры не меняют меню бота.</p>
              <div className="filters">
                <Input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="Поиск по названию" aria-label="Поиск по меню" />
                <select className="ui-input" value={restaurantFilter} onChange={(e) => { setRestaurantFilter(e.target.value); setPage(0); }}>
                  <option value="all">Все рестораны</option>
                  {restaurants.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                </select>
                <select className="ui-input" value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(0); }}>
                  <option value="all">Все категории</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select className="ui-input" value={tagFilter} onChange={(e) => { setTagFilter(e.target.value); setPage(0); }}>
                  <option value="all">Все теги</option>
                  <option value="spicy">Острое</option>
                  <option value="pepper">Перец отдельно</option>
                  <option value="tea">Чай</option>
                </select>
              </div>
              <Input value={maxPrice} onChange={(e) => { setMaxPrice(e.target.value); setPage(0); }} placeholder="Цена до, ₸" aria-label="Цена до" />
              <p className="hero-note">Найдено: {filtered.length}</p>
              {filtered.length === 0 ? <p className="empty-state">По этим фильтрам позиций нет.</p> : (
                <Table className="menu-table">
                  <thead><tr><Th>Блюдо</Th><Th>Ресторан</Th><Th>Категория</Th><Th>Цена</Th><Th>Теги</Th></tr></thead>
                  <tbody>
                    {pageItems.map((item) => (
                      <tr key={item.id}>
                        <Td>{item.name}</Td>
                        <Td>{item.restaurant}</Td>
                        <Td>{item.category}</Td>
                        <Td>{formatKzt(item.price_kzt)}</Td>
                        <Td>
                          {item.is_spicy ? "острое " : ""}
                          {item.served_with_hot_pepper ? "перец отдельно " : ""}
                          {item.is_tea ? "чай" : ""}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
              <div className="site-nav" style={{ marginTop: 12 }}>
                <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Назад</Button>
                <Button variant="secondary" disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage((p) => p + 1)}>Дальше</Button>
              </div>
            </div>
          )}

          {section === "analytics" && (
            <div>
              <div className="kpi-grid">
                <article className="ui-card kpi"><span>Поиск → заказ</span><strong>{dashboard.searchToOrder.conversion_pct}%</strong></article>
                <article className="ui-card kpi"><span>RU / KZ / mixed</span><strong>{dashboard.languages.ru} / {dashboard.languages.kz} / {dashboard.languages.mixed}</strong></article>
              </div>
              <h2>Популярные запросы</h2>
              {dashboard.popularQueries.length === 0 ? <p className="empty-state">Живых запросов пока нет.</p> : (
                <Table>
                  <thead><tr><Th>Запрос</Th><Th>Раз</Th></tr></thead>
                  <tbody>{dashboard.popularQueries.map((row) => <tr key={row.query}><Td>{row.query}</Td><Td>{row.count}</Td></tr>)}</tbody>
                </Table>
              )}
              <h2>Популярные блюда</h2>
              {dashboard.popularDishes.length === 0 ? <p className="empty-state">Живых заказов с блюдами пока нет.</p> : (
                <Table>
                  <thead><tr><Th>Блюдо</Th><Th>Ресторан</Th><Th>Кол-во</Th></tr></thead>
                  <tbody>{dashboard.popularDishes.map((row) => <tr key={row.name + row.restaurant}><Td>{row.name}</Td><Td>{row.restaurant}</Td><Td>{row.qty}</Td></tr>)}</tbody>
                </Table>
              )}
              <h2>Неотвеченные вопросы</h2>
              {dashboard.unanswered.length === 0 ? <p className="empty-state">Неотвеченных запросов нет.</p> : (
                <Table>
                  <thead><tr><Th>Запрос</Th><Th>Оценка</Th></tr></thead>
                  <tbody>{dashboard.unanswered.map((row) => <tr key={row.query + row.estimated_kzt}><Td>{row.query}</Td><Td>{formatKzt(row.estimated_kzt)}</Td></tr>)}</tbody>
                </Table>
              )}
              <h2>Обучение бота</h2>
              <RulesPanel rules={rules} ruleText={ruleText} setRuleText={setRuleText} error={error} addRule={addRule} toggleRule={toggleRule} />
            </div>
          )}

          {section === "lost" && (
            <div>
              <p className="hero-note">Строки берутся из журнала lostDemand. Оценка суммы не выдумывается интерфейсом.</p>
              {visibleLost.length === 0 ? <p className="empty-state">Записей упущенного спроса пока нет.</p> : (
                <Table>
                  <thead><tr><Th>Запрос</Th><Th>Причина</Th><Th>Оценка</Th></tr></thead>
                  <tbody>
                    {visibleLost.map((row) => (
                      <tr key={row.id}>
                        <Td>{row.query}{row.demo ? " · демо" : ""}</Td>
                        <Td>{labelOf(LOST_REASON_LABELS, row.reason, "Другая причина")}</Td>
                        <Td>{formatKzt(row.estimated_kzt)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
              <h2>Неуспешные диалоги</h2>
              {dashboard.failedDialogs.length === 0 ? <p className="empty-state">Живых неуспешных диалогов нет.</p> : (
                <ul>{dashboard.failedDialogs.map((row) => <li key={row.query + row.reason}>{row.query} · {labelOf(LOST_REASON_LABELS, row.reason)}</li>)}</ul>
              )}
            </div>
          )}

          {section === "delivery" && delivery && (
            <article className="ui-card panel">
              <h2>Правила доставки MK Family</h2>
              <ul>
                <li>Часы: {delivery.hours}</li>
                <li>Город: бесплатно от {formatKzt(delivery.free_from_city_kzt)}</li>
                <li>Пригород: бесплатно от {formatKzt(delivery.free_from_suburb_kzt)}</li>
                <li>Курьер от {formatKzt(delivery.courier_from_kzt)}</li>
                <li>Минимум до выдачи: {delivery.min_minutes} мин</li>
                <li>Пригороды: {delivery.suburb.join(", ")}</li>
              </ul>
              <p className="hero-note">Пороги считаются отдельно по каждому ресторану. Итоговую цену подтверждает оператор.</p>
            </article>
          )}

          {section === "settings" && (
            <div className="admin-grid">
              <article className="ui-card panel">
                <h2>Статус бота</h2>
                <p>Веб-чат: {channels.web ? "включён" : "выключен"}</p>
                <p>WhatsApp: {channels.whatsapp ? "токен задан" : "токен не задан"}</p>
                <p>Языковая модель: {channels.llm ? "подключена" : "детерминированный режим"}</p>
              </article>
              <article className="ui-card panel">
                <h2>Правила оператора</h2>
                <p className="hero-note">Обучение бота находится в разделе AI-аналитика и работает через тот же API.</p>
                <Button variant="secondary" onClick={() => setSection("analytics")}>Открыть обучение бота</Button>
              </article>
              <Button variant="secondary" onClick={() => void logout()}>Выйти из кабинета</Button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function RulesPanel({
  rules,
  ruleText,
  setRuleText,
  error,
  addRule,
  toggleRule,
}: {
  rules: Rule[];
  ruleText: string;
  setRuleText: (value: string) => void;
  error: string;
  addRule: (e: FormEvent) => Promise<void>;
  toggleRule: (rule: Rule) => Promise<void>;
}) {
  return (
    <div className="ui-card panel">
      <p className="hero-note">Правило применяется к следующим чатам. Цены, скидки и выдуманные блюда запрещены.</p>
      <form onSubmit={(e) => void addRule(e)} className="chat-form" style={{ marginTop: 12 }}>
        <Input value={ruleText} onChange={(e) => setRuleText(e.target.value)} placeholder="Например: Если просят банкет от 30 000 ₸ — сразу помечай VIP" />
        <Button type="submit">Сохранить</Button>
      </form>
      {error ? <p className="chat-error">{error}</p> : null}
      {rules.length === 0 ? <p className="empty-state">Правил пока нет.</p> : null}
      {rules.map((rule) => (
        <div key={rule.id} className="rule-row">
          <div>
            <div>{rule.text}</div>
            {rule.rejected ? <div className="chat-error">{rule.rejectReason}</div> : null}
          </div>
          <Button variant="secondary" onClick={() => void toggleRule(rule)}>{rule.enabled ? "Вкл" : "Выкл"}</Button>
        </div>
      ))}
    </div>
  );
}
