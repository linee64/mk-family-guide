"use client";

import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { FormEvent, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BarChart3,
  Bike,
  Bot,
  ChartNoAxesColumn,
  Inbox,
  Menu as MenuIcon,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
  X,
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
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem("mk-admin-sidebar") === "collapsed");
    } catch {
      /* localStorage unavailable */
    }
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("mk-admin-sidebar", next ? "collapsed" : "expanded");
      } catch {
        /* localStorage unavailable */
      }
      return next;
    });
  }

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
        <form onSubmit={(e) => void login(e)} className="ui-card login-card admin-login">
          <span className="admin-login-mark" aria-hidden="true">MK</span>
          <p className="admin-eyebrow">MK Family · Актобе</p>
          <h1 className="admin-display">Вход в кабинет менеджера</h1>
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
  const demoOrders = orders.filter((order) => order.demo);
  const demoLost = lost.filter((row) => row.demo);
  const overviewEmpty = dashboard.live.orders === 0;
  const maxRestaurantRevenue = Math.max(1, ...dashboard.restaurants.map((row) => row.revenue));
  const maxTrendOrders = Math.max(1, ...dashboard.trend.map((row) => row.orders));
  const maxQueryCount = Math.max(1, ...dashboard.popularQueries.map((row) => row.count));
  const maxDishQty = Math.max(1, ...dashboard.popularDishes.map((row) => row.qty));
  const sectionLabel = SECTIONS.find(([id]) => id === section)?.[1] ?? "Обзор";
  const sectionIndex = SECTIONS.findIndex(([id]) => id === section) + 1;

  const goSection = (id: Section) => {
    setSection(id);
    setDrawerOpen(false);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  const navButtons = (rail: boolean) =>
    SECTIONS.map(([id, label, Icon]) => (
      <button
        key={id}
        type="button"
        className={cls("admin-link", section === id && "is-active")}
        onClick={() => goSection(id)}
        aria-current={section === id ? "page" : undefined}
        title={rail && collapsed ? label : undefined}
        data-tip={label}
      >
        <span className="admin-link-icon"><Icon size={18} /></span>
        <span className="admin-link-label">{label}</span>
      </button>
    ));

  const demoButton = (prominent: boolean) => (
    <Button
      variant={demo ? "secondary" : "primary"}
      className={cls("admin-demo-btn", demo && "is-on", prominent && "is-prominent")}
      onClick={() => void toggleDemo()}
      aria-pressed={demo}
    >
      <Sparkles size={16} />
      {demo ? "Скрыть демо-данные" : "Показать демо-данные"}
    </Button>
  );

  return (
    <div className={cls("admin-app", collapsed && "is-collapsed")}>
      <div className="admin-shell">
        <aside className="admin-side" aria-label="Разделы кабинета">
          <div className="admin-side-head">
            <Link href="/" className="brand-lockup admin-brand">
              <span className="admin-brand-mark" aria-hidden="true">MK</span>
              <span className="admin-brand-text">
                <strong>MK Family</strong>
                <span>Кабинет менеджера</span>
              </span>
            </Link>
            <button
              type="button"
              className="admin-collapse-btn"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Развернуть меню" : "Свернуть меню"}
              aria-expanded={!collapsed}
              title={collapsed ? "Развернуть меню" : "Свернуть меню"}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
          </div>
          <p className="admin-side-caption">Разделы</p>
          <nav>{navButtons(true)}</nav>
          <div className="admin-side-foot">
            <span className={cls("admin-dot", demo && "is-demo")} aria-hidden="true" />
            <span>{demo ? "Демо-данные показаны" : "Только живые данные"}</span>
          </div>
        </aside>

        {drawerOpen ? (
          <div className="admin-drawer-root" role="dialog" aria-modal="true" aria-label="Меню кабинета">
            <button type="button" className="admin-drawer-backdrop" aria-label="Закрыть меню" onClick={() => setDrawerOpen(false)} />
            <div className="admin-drawer">
              <div className="admin-side-head">
                <Link href="/" className="brand-lockup admin-brand">
                  <span className="admin-brand-mark" aria-hidden="true">MK</span>
                  <span className="admin-brand-text">
                    <strong>MK Family</strong>
                    <span>Кабинет менеджера</span>
                  </span>
                </Link>
                <button type="button" className="admin-collapse-btn" onClick={() => setDrawerOpen(false)} aria-label="Закрыть меню">
                  <X size={18} />
                </button>
              </div>
              <p className="admin-side-caption">Разделы</p>
              <nav>{navButtons(false)}</nav>
            </div>
          </div>
        ) : null}

        <main className="admin-main">
          <div className="admin-topbar">
            <button
              type="button"
              className="admin-burger"
              onClick={() => setDrawerOpen(true)}
              aria-label="Открыть меню разделов"
              aria-expanded={drawerOpen}
            >
              <MenuIcon size={20} />
            </button>
            <AppHeader
              extra={
                <>
                  {demoButton(false)}
                  <Button variant="secondary" className="admin-logout" onClick={() => void logout()}><LogOut size={16} /> Выйти</Button>
                </>
              }
            />
          </div>

          <div className="admin-page-head">
            <div>
              <p className="admin-eyebrow">
                <span className="admin-eyebrow-num">{String(sectionIndex).padStart(2, "0")}</span> {sectionLabel} · MK Family Актобе
              </p>
              <h1 className="admin-display admin-page-title">Кабинет менеджера</h1>
            </div>
            {demo ? (
              <span className="admin-demo-flag"><Sparkles size={14} /> Демо-режим: показаны демо-данные</span>
            ) : null}
          </div>

          <div className="admin-mobile-nav" aria-label="Разделы кабинета">
            {SECTIONS.map(([id, label, Icon]) => (
              <button key={id} type="button" className={cls("ui-tab", section === id && "is-active")} onClick={() => goSection(id)}>
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>

          {section === "overview" && (
            <div className="admin-section">
              <div className="kpi-grid admin-kpis">
                <Kpi tone="amber" icon={<ShoppingBag size={20} />} label="Всего заказов" value={String(dashboard.live.orders)} />
                <Kpi tone="green" icon={<Wallet size={20} />} label="Выручка" value={formatKzt(dashboard.live.revenue_kzt)} />
                <Kpi tone="latte" icon={<Receipt size={20} />} label="Средний чек" value={formatKzt(dashboard.live.avg_check_kzt)} />
                <Kpi tone="cocoa" icon={<TrendingUp size={20} />} label="Конверсия сессий" value={dashboard.live.conversion_pct + "%"} />
              </div>
              <p className="admin-note">
                <MessageCircle size={15} />
                <span>
                  Обзор считает только живые заказы и сессии. Сейчас сессий с сообщениями: <b>{dashboard.live.sessions}</b>.
                  {demo ? " Демо-сид включён: в списке заказов " + orders.length + ", живых " + kpis.live_orders + "." : ""}
                </span>
              </p>

              {overviewEmpty ? (
                <div className={cls("admin-empty admin-empty-hero", demo && "is-demo")}>
                  <span className="admin-empty-art" aria-hidden="true">
                    <Inbox size={30} />
                  </span>
                  <div className="admin-empty-copy">
                    <p className="admin-eyebrow">{demo ? "Демо-данные включены" : "Живых заказов пока нет"}</p>
                    <h2 className="admin-display">
                      {demo ? "Демо-заказы ждут в разделе «Заказы»" : "Здесь появятся заказы гостей"}
                    </h2>
                    <p>
                      {demo
                        ? "Обзор намеренно считает только живые заказы, поэтому показатели выше остаются нулевыми. Демо-заказы (" + demoOrders.length + ") и записи упущенного спроса (" + demoLost.length + ") помечены «Демо-сид»."
                        : "Как только гость подтвердит заказ в чате, обновятся выручка, средний чек и эффективность ресторанов. Чтобы посмотреть кабинет с примерами, включите демо-данные — они всегда помечены как демо."}
                    </p>
                    <div className="admin-empty-actions">
                      {demo ? (
                        <Button variant="primary" className="admin-demo-btn is-prominent" onClick={() => goSection("orders")}>
                          Открыть демо-заказы <ArrowRight size={16} />
                        </Button>
                      ) : (
                        demoButton(true)
                      )}
                      <Link href="/chat" className="ui-btn ui-btn-secondary">Открыть чат гостя</Link>
                    </div>
                  </div>
                </div>
              ) : null}

              {demo && demoOrders.length > 0 ? (
                <div className="admin-demo-preview">
                  <SectionHead tone="gold" icon={<Sparkles size={18} />} title="Демо-заказы" meta="демо-данные · не входят в показатели обзора" />
                  <div className="admin-demo-cards">
                    {demoOrders.slice(0, 4).map((order) => {
                      const vip = order.warnings.some((w) => w.code === "vip" || /VIP/.test(w.label));
                      const allergy = order.warnings.some((w) => w.code === "allergy" || /аллерг/i.test(w.label));
                      return (
                        <button key={order.id} type="button" className="admin-demo-card" onClick={() => goSection("orders")}>
                          <span className="admin-demo-card-top">
                            <b>{order.guestName || "Гость"}</b>
                            <span>{order.id}</span>
                          </span>
                          <span className="flag-row admin-order-flags">
                            <Badge tone="demo">Демо-сид</Badge>
                            {vip ? <Badge tone="vip">VIP</Badge> : null}
                            {allergy ? <Badge tone="warn" className="ui-badge-allergy">Аллергия</Badge> : null}
                          </span>
                          <span className="admin-demo-card-items">
                            {order.items.slice(0, 2).map((i) => i.name + " ×" + i.qty).join(", ")}
                            {order.items.length > 2 ? " и ещё " + (order.items.length - 2) : ""}
                          </span>
                          <span className="admin-demo-card-total admin-display">{formatKzt(order.total)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <SectionHead tone="green" icon={<Store size={18} />} title="Эффективность по ресторанам" />
              {dashboard.restaurants.length === 0 ? (
                <EmptyState icon={<Store size={24} />} text="Живых заказов пока нет, поэтому выручка по ресторанам равна 0." />
              ) : (
                <div className="admin-table-card">
                  <Table>
                    <thead><tr><Th>Ресторан</Th><Th>Заказы</Th><Th>Позиции</Th><Th>Выручка</Th><Th>Доля выручки</Th></tr></thead>
                    <tbody>
                      {dashboard.restaurants.map((row) => (
                        <tr key={row.name}>
                          <Td><b>{row.name}</b></Td><Td>{row.orders}</Td><Td>{row.items}</Td><Td>{formatKzt(row.revenue)}</Td>
                          <Td><Bar value={row.revenue} max={maxRestaurantRevenue} tone="green" /></Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}

              <SectionHead tone="gold" icon={<TrendingUp size={18} />} title="Тренд заказов" />
              {dashboard.trend.length === 0 ? (
                <EmptyState icon={<TrendingUp size={24} />} text="Пока нет живых заказов для тренда." />
              ) : (
                <div className="admin-table-card">
                  <div className="admin-trend" aria-hidden="true">
                    {dashboard.trend.map((row) => (
                      <div key={row.date} className="admin-trend-col" title={row.date + ": " + row.orders}>
                        <span className="admin-trend-val">{row.orders}</span>
                        <i style={{ height: Math.max(6, Math.round((row.orders / maxTrendOrders) * 100)) + "%" }} />
                        <span className="admin-trend-date">{row.date.slice(5)}</span>
                      </div>
                    ))}
                  </div>
                  <Table>
                    <thead><tr><Th>Дата</Th><Th>Заказы</Th><Th>Выручка</Th></tr></thead>
                    <tbody>
                      {dashboard.trend.map((row) => (
                        <tr key={row.date}><Td>{row.date}</Td><Td>{row.orders}</Td><Td>{formatKzt(row.revenue)}</Td></tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}

              <SectionHead tone="cocoa" icon={<ShoppingBag size={18} />} title="Последние заказы" />
              {dashboard.recentOrders.length === 0 ? (
                <EmptyState icon={<ShoppingBag size={24} />} text="Живых заказов ещё нет." />
              ) : (
                <div className="admin-table-card">
                  <Table>
                    <thead><tr><Th>Заказ</Th><Th>Гость</Th><Th>Статус</Th><Th>Сумма</Th></tr></thead>
                    <tbody>
                      {dashboard.recentOrders.map((row) => (
                        <tr key={row.id}>
                          <Td><b>{row.id}</b></Td>
                          <Td>{row.guestName || "Гость"}</Td>
                          <Td><StatusBadge status={row.status} /></Td>
                          <Td>{formatKzt(row.total)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {section === "orders" && (
            <div className="admin-section">
              <SectionHead
                tone="amber"
                icon={<ShoppingBag size={18} />}
                title="Заказы"
                meta={visibleOrders.length + (demo ? " · включая демо" : " · живые")}
              />
              <div className="admin-grid admin-orders">
                {visibleOrders.length === 0 ? (
                  <EmptyState
                    icon={<ShoppingBag size={26} />}
                    text="Заказов пока нет. Когда гость подтвердит заказ, карточка появится здесь."
                    action={!demo ? demoButton(true) : undefined}
                  />
                ) : null}
                {visibleOrders.map((order) => {
                  const vip = order.warnings.some((w) => w.code === "vip" || /VIP/.test(w.label));
                  const allergy = order.warnings.some((w) => w.code === "allergy" || /аллерг/i.test(w.label));
                  const pepper = order.warnings.some((w) => w.code === "pepper" || /перец/i.test(w.label));
                  const byRest = [...new Set(order.items.map((i) => i.restaurant))];
                  return (
                    <article key={order.id} className={cls("ui-card panel admin-order", vip && "is-vip", allergy && "is-allergy")}>
                      <div className="admin-order-head">
                        <div>
                          <strong className="admin-order-guest">{order.guestName || "Гость"}</strong>
                          <span className="admin-order-id">{order.id}</span>
                        </div>
                        <span className="admin-order-date">{new Date(order.createdAt).toLocaleString("ru-RU")}</span>
                      </div>
                      <div className="flag-row admin-order-flags">
                        <StatusBadge status={order.status} />
                        {order.demo ? <Badge tone="demo">Демо-сид</Badge> : null}
                        {vip ? <Badge tone="vip">VIP</Badge> : null}
                        {allergy ? <Badge tone="warn" className="ui-badge-allergy">Аллергия</Badge> : null}
                        {pepper ? <Badge tone="warn">Острый перец</Badge> : null}
                      </div>
                      <div className="admin-order-items">
                        {byRest.map((restaurant) => (
                          <div key={restaurant} className="admin-order-rest">
                            <strong>{restaurant}</strong>
                            <ul>
                              {order.items.filter((i) => i.restaurant === restaurant).map((i) => (
                                <li key={i.itemId + i.name}><span>{i.name} <em>×{i.qty}</em></span><b>{formatKzt(i.line_kzt)}</b></li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                      <p className="admin-order-meta">
                        {labelOf(FULFILLMENT_LABELS, order.fulfillment, "Самовывоз")}
                        {order.channel ? " · " + labelOf(CHANNEL_LABELS, order.channel) : ""}
                        {order.zone ? " · " + (order.zone === "suburb" ? order.suburbName || labelOf(ZONE_LABELS, "suburb") : labelOf(ZONE_LABELS, "city")) : ""}
                        {order.address ? " · " + order.address : ""}
                        {order.time ? " · " + order.time : ""}
                        {order.payment ? " · " + labelOf(PAYMENT_LABELS, order.payment, "Оплата") : ""}
                      </p>
                      <p className="admin-order-total"><strong>{formatKzt(order.total)}</strong> <span>· {order.deliveryTotalNote}</span></p>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {section === "restaurants" && (
            <div className="admin-section">
              <SectionHead tone="green" icon={<Store size={18} />} title="Рестораны" meta={restaurants.length + " в сети"} />
              <div className="places-grid admin-places">
                {restaurants.map((restaurant, i) => (
                  <article key={restaurant.name} className={"ui-card place admin-place tone-" + ["green", "gold", "latte", "cocoa", "terra"][i % 5]}>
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
            </div>
          )}

          {section === "menu" && (
            <div className="admin-section">
              <SectionHead tone="latte" icon={<UtensilsCrossed size={18} />} title="Меню" meta={items.length + " позиций"} />
              <p className="hero-note">В каталоге {items.length} позиций из базы. Фильтры не меняют меню бота.</p>
              <div className="filters admin-filters">
                <Input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="Поиск по названию" aria-label="Поиск по меню" />
                <select className="ui-input" value={restaurantFilter} onChange={(e) => { setRestaurantFilter(e.target.value); setPage(0); }} aria-label="Ресторан">
                  <option value="all">Все рестораны</option>
                  {restaurants.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                </select>
                <select className="ui-input" value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(0); }} aria-label="Категория">
                  <option value="all">Все категории</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select className="ui-input" value={tagFilter} onChange={(e) => { setTagFilter(e.target.value); setPage(0); }} aria-label="Тег">
                  <option value="all">Все теги</option>
                  <option value="spicy">Острое</option>
                  <option value="pepper">Перец отдельно</option>
                  <option value="tea">Чай</option>
                </select>
                <Input value={maxPrice} onChange={(e) => { setMaxPrice(e.target.value); setPage(0); }} placeholder="Цена до, ₸" aria-label="Цена до" />
              </div>
              <p className="admin-found"><Search size={14} /> Найдено: <b>{filtered.length}</b></p>
              {filtered.length === 0 ? <EmptyState icon={<Search size={24} />} text="По этим фильтрам позиций нет." /> : (
                <div className="admin-table-card">
                  <Table className="menu-table">
                    <thead><tr><Th>Блюдо</Th><Th>Ресторан</Th><Th>Категория</Th><Th>Цена</Th><Th>Теги</Th></tr></thead>
                    <tbody>
                      {pageItems.map((item) => (
                        <tr key={item.id}>
                          <Td><b>{item.name}</b></Td>
                          <Td>{item.restaurant}</Td>
                          <Td><span className="admin-cat">{item.category}</span></Td>
                          <Td><b>{formatKzt(item.price_kzt)}</b></Td>
                          <Td>
                            <span className="flag-row admin-tags">
                              {item.is_spicy ? <Badge tone="warn">острое</Badge> : null}
                              {item.served_with_hot_pepper ? <Badge tone="warn">перец отдельно</Badge> : null}
                              {item.is_tea ? <Badge tone="ok">чай</Badge> : null}
                            </span>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
              <div className="site-nav admin-pager" style={{ marginTop: 12 }}>
                <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Назад</Button>
                <span>Страница {page + 1} из {Math.max(1, Math.ceil(filtered.length / pageSize))}</span>
                <Button variant="secondary" disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage((p) => p + 1)}>Дальше</Button>
              </div>
            </div>
          )}

          {section === "analytics" && (
            <div className="admin-section">
              <div className="kpi-grid admin-kpis admin-kpis-2">
                <Kpi tone="green" icon={<Target size={20} />} label="Поиск → заказ" value={dashboard.searchToOrder.conversion_pct + "%"} />
                <Kpi tone="latte" icon={<MessageCircle size={20} />} label="RU / KZ / mixed" value={dashboard.languages.ru + " / " + dashboard.languages.kz + " / " + dashboard.languages.mixed} />
              </div>

              <SectionHead tone="gold" icon={<Search size={18} />} title="Популярные запросы" />
              {dashboard.popularQueries.length === 0 ? <EmptyState icon={<Search size={24} />} text="Живых запросов пока нет." /> : (
                <div className="admin-table-card">
                  <Table>
                    <thead><tr><Th>Запрос</Th><Th>Раз</Th><Th></Th></tr></thead>
                    <tbody>{dashboard.popularQueries.map((row) => <tr key={row.query}><Td>{row.query}</Td><Td>{row.count}</Td><Td><Bar value={row.count} max={maxQueryCount} tone="gold" /></Td></tr>)}</tbody>
                  </Table>
                </div>
              )}

              <SectionHead tone="green" icon={<UtensilsCrossed size={18} />} title="Популярные блюда" />
              {dashboard.popularDishes.length === 0 ? <EmptyState icon={<UtensilsCrossed size={24} />} text="Живых заказов с блюдами пока нет." /> : (
                <div className="admin-table-card">
                  <Table>
                    <thead><tr><Th>Блюдо</Th><Th>Ресторан</Th><Th>Кол-во</Th><Th></Th></tr></thead>
                    <tbody>{dashboard.popularDishes.map((row) => <tr key={row.name + row.restaurant}><Td><b>{row.name}</b></Td><Td>{row.restaurant}</Td><Td>{row.qty}</Td><Td><Bar value={row.qty} max={maxDishQty} tone="green" /></Td></tr>)}</tbody>
                  </Table>
                </div>
              )}

              <SectionHead tone="terra" icon={<ChartNoAxesColumn size={18} />} title="Неотвеченные вопросы" />
              {dashboard.unanswered.length === 0 ? <EmptyState icon={<MessageCircle size={24} />} text="Неотвеченных запросов нет." /> : (
                <div className="admin-table-card">
                  <Table>
                    <thead><tr><Th>Запрос</Th><Th>Оценка</Th></tr></thead>
                    <tbody>{dashboard.unanswered.map((row) => <tr key={row.query + row.estimated_kzt}><Td>{row.query}</Td><Td>{formatKzt(row.estimated_kzt)}</Td></tr>)}</tbody>
                  </Table>
                </div>
              )}

              <SectionHead tone="cocoa" icon={<Bot size={18} />} title="Обучение бота" />
              <RulesPanel rules={rules} ruleText={ruleText} setRuleText={setRuleText} error={error} addRule={addRule} toggleRule={toggleRule} />
            </div>
          )}

          {section === "lost" && (
            <div className="admin-section">
              <SectionHead tone="terra" icon={<BarChart3 size={18} />} title="Упущенный спрос" meta={visibleLost.length + " записей"} />
              <p className="hero-note">Строки берутся из журнала lostDemand. Оценка суммы не выдумывается интерфейсом.</p>
              {visibleLost.length === 0 ? (
                <EmptyState icon={<BarChart3 size={26} />} text="Записей упущенного спроса пока нет." action={!demo ? demoButton(true) : undefined} />
              ) : (
                <div className="admin-table-card">
                  <Table>
                    <thead><tr><Th>Запрос</Th><Th>Причина</Th><Th>Оценка</Th></tr></thead>
                    <tbody>
                      {visibleLost.map((row) => (
                        <tr key={row.id}>
                          <Td>{row.query}{row.demo ? <> <Badge tone="demo">демо</Badge></> : null}</Td>
                          <Td><span className="admin-cat admin-cat-terra">{labelOf(LOST_REASON_LABELS, row.reason, "Другая причина")}</span></Td>
                          <Td><b>{formatKzt(row.estimated_kzt)}</b></Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
              <SectionHead tone="cocoa" icon={<MessageCircle size={18} />} title="Неуспешные диалоги" />
              {dashboard.failedDialogs.length === 0 ? <EmptyState icon={<MessageCircle size={24} />} text="Живых неуспешных диалогов нет." /> : (
                <ul className="admin-failed">{dashboard.failedDialogs.map((row) => <li key={row.query + row.reason}><b>{row.query}</b> · {labelOf(LOST_REASON_LABELS, row.reason)}</li>)}</ul>
              )}
            </div>
          )}

          {section === "delivery" && delivery && (
            <div className="admin-section">
              <SectionHead tone="green" icon={<Bike size={18} />} title="Правила доставки MK Family" />
              <article className="ui-card panel admin-delivery">
                <ul className="admin-delivery-grid">
                  <li><span>Часы</span><b>{delivery.hours}</b></li>
                  <li><span>Город: бесплатно от</span><b>{formatKzt(delivery.free_from_city_kzt)}</b></li>
                  <li><span>Пригород: бесплатно от</span><b>{formatKzt(delivery.free_from_suburb_kzt)}</b></li>
                  <li><span>Курьер от</span><b>{formatKzt(delivery.courier_from_kzt)}</b></li>
                  <li><span>Минимум до выдачи</span><b>{delivery.min_minutes} мин</b></li>
                  <li className="is-wide"><span>Пригороды</span><b>{delivery.suburb.join(", ")}</b></li>
                </ul>
                <p className="hero-note">Пороги считаются отдельно по каждому ресторану. Итоговую цену подтверждает оператор.</p>
              </article>
            </div>
          )}

          {section === "settings" && (
            <div className="admin-section">
              <SectionHead tone="cocoa" icon={<Settings size={18} />} title="Настройки" />
              <div className="admin-grid admin-settings">
                <article className="ui-card panel">
                  <h3 className="admin-card-title">Статус бота</h3>
                  <ul className="admin-status-list">
                    <li><span>Веб-чат</span><b className={cls("admin-pill", channels.web ? "is-ok" : "is-off")}>{channels.web ? "включён" : "выключен"}</b></li>
                    <li><span>WhatsApp</span><b className={cls("admin-pill", channels.whatsapp ? "is-ok" : "is-off")}>{channels.whatsapp ? "токен задан" : "токен не задан"}</b></li>
                    <li><span>Языковая модель</span><b className={cls("admin-pill", channels.llm ? "is-ok" : "is-gold")}>{channels.llm ? "подключена" : "детерминированный режим"}</b></li>
                  </ul>
                </article>
                <article className="ui-card panel">
                  <h3 className="admin-card-title">Правила оператора</h3>
                  <p className="hero-note">Обучение бота находится в разделе AI-аналитика и работает через тот же API.</p>
                  <Button variant="secondary" onClick={() => goSection("analytics")}>Открыть обучение бота <ArrowRight size={16} /></Button>
                </article>
                <Button variant="secondary" className="admin-logout" onClick={() => void logout()}><LogOut size={16} /> Выйти из кабинета</Button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function cls(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type Tone = "green" | "amber" | "latte" | "cocoa" | "gold" | "terra";

function Kpi({ tone, icon, label, value }: { tone: Tone; icon: ReactNode; label: string; value: string }) {
  return (
    <article className={"ui-card kpi admin-kpi tone-" + tone}>
      <span className="admin-kpi-icon" aria-hidden="true">{icon}</span>
      <span className="admin-kpi-label">{label}</span>
      <strong className="admin-display">{value}</strong>
    </article>
  );
}

function SectionHead({ tone, icon, title, meta }: { tone: Tone; icon: ReactNode; title: string; meta?: string }) {
  return (
    <div className={"admin-section-head tone-" + tone}>
      <span className="admin-section-icon" aria-hidden="true">{icon}</span>
      <h2 className="admin-display">{title}</h2>
      {meta ? <span className="admin-section-meta">{meta}</span> : null}
    </div>
  );
}

function EmptyState({ icon, text, action }: { icon: ReactNode; text: string; action?: ReactNode }) {
  return (
    <div className="admin-empty">
      <span className="admin-empty-art" aria-hidden="true">{icon}</span>
      <p>{text}</p>
      {action ? <div className="admin-empty-actions">{action}</div> : null}
    </div>
  );
}

function Bar({ value, max, tone }: { value: number; max: number; tone: Tone }) {
  const pct = Math.max(3, Math.round((value / Math.max(1, max)) * 100));
  return (
    <span className={"admin-bar tone-" + tone} aria-hidden="true">
      <i style={{ width: pct + "%" }} />
    </span>
  );
}

function StatusBadge({ status }: { status?: string }) {
  const label = labelOf(ORDER_STATUS_LABELS, status, "Передан оператору");
  const kind = status === "new" ? "is-new" : /done|complete|closed|выполн/i.test(status || "") ? "is-done" : "is-progress";
  return <span className={"admin-status " + kind}>{label}</span>;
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
