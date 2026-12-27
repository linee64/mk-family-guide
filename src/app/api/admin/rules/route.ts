import { NextResponse } from "next/server";
import { denyUnlessAdmin, methodNotAllowed } from "@/lib/admin-guard";
import { validateRuleText } from "@/lib/bot/rules";
import { listRules, newId, upsertRule } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const denied = denyUnlessAdmin(req);
  if (denied) return denied;
  return NextResponse.json({ rules: await listRules() });
}

export async function POST(req: Request) {
  const denied = denyUnlessAdmin(req);
  if (denied) return denied;
  const body = (await req.json()) as { text?: string; id?: string; enabled?: boolean };
  if (body.id && typeof body.enabled === "boolean") {
    const rules = await listRules();
    const rule = rules.find((r) => r.id === body.id);
    if (!rule) return NextResponse.json({ error: "not_found" }, { status: 404 });
    rule.enabled = body.enabled;
    await upsertRule(rule);
    return NextResponse.json({ rule });
  }
  const text = (body.text ?? "").trim();
  const check = validateRuleText(text);
  if (!check.ok) {
    return NextResponse.json({ ok: false, reason: check.reason }, { status: 400 });
  }
  const existing = (await listRules()).find((r) => r.text.trim().toLowerCase() === text.toLowerCase());
  if (existing) return NextResponse.json({ rule: existing, ok: true, duplicate: true });
  const rule = {
    id: newId("RULE"),
    text,
    enabled: true,
    createdAt: new Date().toISOString(),
  };
  await upsertRule(rule);
  return NextResponse.json({ rule, ok: true });
}

export async function PATCH(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}

export async function DELETE(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}
