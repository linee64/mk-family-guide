import { NextResponse } from "next/server";
import { denyUnlessAdmin, methodNotAllowed } from "@/lib/admin-guard";
import { buildDashboard } from "@/lib/dashboard";
import { listLostDemand, listOrders, listSessions, loadStore, setIncludeDemo } from "@/lib/store";

export const runtime = "nodejs";

async function payload() {
  const store = await loadStore();
  const orders = await listOrders(store.includeDemoSeed);
  const lost = (await listLostDemand(store.includeDemoSeed)).map((row) => ({
    ...row,
    sessionId: undefined,
  }));
  const liveOrders = orders.filter((o) => !o.demo);
  const revenue = orders.reduce((s, o) => s + o.total, 0);
  const saved = Math.round(revenue * 0.3);
  const cross = orders.filter((o) => o.restaurants.length > 1).reduce((s, o) => s + o.total, 0);
  const lostSum = lost.reduce((s, x) => s + x.estimated_kzt, 0);
  const sessions = await listSessions();
  const dashboard = buildDashboard({
    orders: await listOrders(false),
    lostDemand: await listLostDemand(false),
    sessions,
  });
  return {
    includeDemoSeed: store.includeDemoSeed,
    demoMarked: true,
    kpis: {
      revenue_kzt: revenue,
      aggregator_commission_saved_kzt: saved,
      cross_brand_kzt: cross,
      lost_demand_kzt: lostSum,
      live_orders: liveOrders.length,
    },
    lostDemand: lost,
    dashboard,
    channels: {
      web: true,
      whatsapp: Boolean(process.env.TWILIO_AUTH_TOKEN?.trim()),
      llm: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
    },
  };
}

export async function GET(req: Request) {
  const denied = denyUnlessAdmin(req);
  if (denied) return denied;
  return NextResponse.json(await payload());
}

export async function POST(req: Request) {
  const denied = denyUnlessAdmin(req);
  if (denied) return denied;
  const body = (await req.json()) as { includeDemoSeed?: boolean };
  if (typeof body.includeDemoSeed === "boolean") {
    await setIncludeDemo(body.includeDemoSeed);
  }
  return NextResponse.json(await payload());
}

export async function PATCH(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}

export async function DELETE(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}
