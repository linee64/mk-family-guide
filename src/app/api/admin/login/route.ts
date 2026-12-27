import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  cookieOptions,
  getAdminPassword,
  passwordsMatch,
  rateLimit,
  signValue,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!rateLimit("login:global", 20, 60_000)) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  const password = String(body.password ?? "");
  if (!passwordsMatch(password, getAdminPassword())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, signValue("admin"), cookieOptions(60 * 60 * 12));
  return res;
}
