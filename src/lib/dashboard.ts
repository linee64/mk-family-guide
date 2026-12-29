import { detectLanguage } from "./bot/normalize";
import type { LostDemand, Order, Session } from "./types";

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function hasKazakh(text: string): boolean {
  return /[әғқңөұүһі]/i.test(text) || detectLanguage(text) === "kz";
}

function hasRussian(text: string): boolean {
  return /[а-яё]/i.test(text) && detectLanguage(text) === "ru";
}

export function buildDashboard(opts: {
  orders: Order[];
  lostDemand: LostDemand[];
  sessions: Session[];
}) {
  const liveOrders = opts.orders.filter((o) => !o.demo);
  const liveLost = opts.lostDemand.filter((row) => !row.demo);
  const liveSessions = opts.sessions.filter((s) => s.messages.some((m) => m.role === "user"));
  const revenue = liveOrders.reduce((s, o) => s + o.total, 0);
  const orderCount = liveOrders.length;
  const avgCheck = orderCount ? Math.round(revenue / orderCount) : 0;
  const sessionsWithOrder = new Set(liveOrders.map((o) => o.sessionId));
  const conversion =
    liveSessions.length === 0 ? 0 : Math.round((sessionsWithOrder.size / liveSessions.length) * 1000) / 10;

  const byRestaurant = new Map<string, { orders: number; revenue: number; items: number }>();
  for (const order of liveOrders) {
    const seen = new Set<string>();
    for (const item of order.items) {
      const row = byRestaurant.get(item.restaurant) ?? { orders: 0, revenue: 0, items: 0 };
      row.revenue += item.line_kzt;
      row.items += item.qty;
      if (!seen.has(item.restaurant)) {
        row.orders += 1;
        seen.add(item.restaurant);
      }
      byRestaurant.set(item.restaurant, row);
    }
  }

  const trendMap = new Map<string, { orders: number; revenue: number }>();
  for (const order of liveOrders) {
    const key = dayKey(order.createdAt);
    const row = trendMap.get(key) ?? { orders: 0, revenue: 0 };
    row.orders += 1;
    row.revenue += order.total;
    trendMap.set(key, row);
  }

  const queryCounts = new Map<string, number>();
  const dishCounts = new Map<string, { name: string; restaurant: string; qty: number }>();
  let ru = 0;
  let kz = 0;
  let mixed = 0;
  for (const session of liveSessions) {
    const userTexts = session.messages.filter((m) => m.role === "user").map((m) => m.text);
    const kzHit = userTexts.some(hasKazakh);
    const ruHit = userTexts.some(hasRussian);
    if (kzHit && ruHit) mixed += 1;
    else if (kzHit || session.language === "kz") kz += 1;
    else ru += 1;
    for (const text of userTexts) {
      const key = text.trim().replace(/\s+/g, " ").slice(0, 140);
      if (key.length < 2) continue;
      queryCounts.set(key, (queryCounts.get(key) ?? 0) + 1);
    }
  }
  for (const order of liveOrders) {
    for (const item of order.items) {
      const row = dishCounts.get(item.itemId) ?? { name: item.name, restaurant: item.restaurant, qty: 0 };
      row.qty += item.qty;
      dishCounts.set(item.itemId, row);
    }
  }

  const searchSessions = liveSessions.length;
  const orderedSessions = liveSessions.filter((s) => sessionsWithOrder.has(s.id)).length;

  return {
    live: {
      orders: orderCount,
      revenue_kzt: revenue,
      avg_check_kzt: avgCheck,
      conversion_pct: conversion,
      sessions: liveSessions.length,
      lost_demand: liveLost.length,
      lost_demand_kzt: liveLost.reduce((s, x) => s + x.estimated_kzt, 0),
    },
    restaurants: [...byRestaurant.entries()]
      .map(([name, row]) => ({ name, ...row }))
      .sort((a, b) => b.revenue - a.revenue),
    recentOrders: liveOrders.slice(0, 8).map((order) => ({
      id: order.id,
      guestName: order.guestName,
      total: order.total,
      status: order.status,
      createdAt: order.createdAt,
      restaurants: order.restaurants,
    })),
    trend: [...trendMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, row]) => ({ date, ...row })),
    popularQueries: [...queryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([query, count]) => ({ query, count })),
    popularDishes: [...dishCounts.values()].sort((a, b) => b.qty - a.qty).slice(0, 8),
    languages: { ru, kz, mixed, total: ru + kz + mixed },
    searchToOrder: {
      searches: searchSessions,
      orders: orderedSessions,
      conversion_pct: searchSessions ? Math.round((orderedSessions / searchSessions) * 1000) / 10 : 0,
    },
    unanswered: liveLost
      .filter((row) => row.reason === "unavailable_item")
      .slice(0, 12)
      .map((row) => ({ query: row.query, reason: row.reason, estimated_kzt: row.estimated_kzt, createdAt: row.createdAt })),
    failedDialogs: liveLost.slice(0, 12).map((row) => ({
      query: row.query,
      reason: row.reason,
      estimated_kzt: row.estimated_kzt,
      createdAt: row.createdAt,
    })),
  };
}
