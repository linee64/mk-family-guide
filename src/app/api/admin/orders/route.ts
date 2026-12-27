import { NextResponse } from "next/server";
import { denyUnlessAdmin, methodNotAllowed } from "@/lib/admin-guard";
import { listOrders, loadStore } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const denied = denyUnlessAdmin(req);
  if (denied) return denied;
  const url = new URL(req.url);
  const includeDemo = url.searchParams.get("demo") !== "0";
  const store = await loadStore();
  const orders = (await listOrders(includeDemo && store.includeDemoSeed)).map((order) => ({
    ...order,
    sessionId: undefined,
  }));
  return NextResponse.json({ orders, includeDemoSeed: store.includeDemoSeed });
}

export async function POST(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}

export async function PATCH(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}

export async function DELETE(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}
