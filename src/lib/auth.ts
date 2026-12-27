import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const ADMIN_COOKIE = "mk_admin_session";
export const WEB_COOKIE = "mk_web_session";

function secretPath(): string {
  if (process.env.STORE_PATH) return `${process.env.STORE_PATH}.secret`;
  return join(process.cwd(), "data/.session-secret");
}

function loadOrCreateSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const g = globalThis as unknown as { mkSessionSecret?: string };
  if (g.mkSessionSecret) return g.mkSessionSecret;
  const path = secretPath();
  try {
    if (existsSync(path)) {
      const saved = readFileSync(path, "utf8").trim();
      if (saved) {
        g.mkSessionSecret = saved;
        return saved;
      }
    }
  } catch {
    /* fall through */
  }
  const created = randomBytes(32).toString("hex");
  g.mkSessionSecret = created;
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, created, { mode: 0o600 });
  } catch {
    try {
      writeFileSync("/tmp/mk-family-session-secret", created, { mode: 0o600 });
    } catch {
      /* memory only */
    }
  }
  return created;
}

function adminPasswordPath(): string {
  if (process.env.STORE_PATH) return `${process.env.STORE_PATH}.admin-password`;
  return join(process.cwd(), "data/.admin-password");
}

export function getAdminPassword(): string {
  const fromEnv = process.env.ADMIN_PASSWORD?.trim();
  if (fromEnv) return fromEnv;
  const g = globalThis as unknown as { mkAdminPassword?: string };
  if (g.mkAdminPassword) return g.mkAdminPassword;
  const path = adminPasswordPath();
  try {
    if (existsSync(path)) {
      const saved = readFileSync(path, "utf8").trim();
      if (saved) {
        g.mkAdminPassword = saved;
        return saved;
      }
    }
  } catch {
    /* fall through */
  }
  const created = randomBytes(18).toString("base64url");
  g.mkAdminPassword = created;
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, created, { mode: 0o600 });
  } catch {
    try {
      writeFileSync("/tmp/mk-family-admin-password", created, { mode: 0o600 });
    } catch {
      /* memory only */
    }
  }
  return created;
}

export function signValue(value: string): string {
  const sig = createHmac("sha256", loadOrCreateSecret()).update(value).digest("base64url");
  return `${value}.${sig}`;
}

export function verifySignedValue(token: string | undefined): string | null {
  if (!token) return null;
  const idx = token.lastIndexOf(".");
  if (idx <= 0) return null;
  const value = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = createHmac("sha256", loadOrCreateSecret()).update(value).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return value;
}

export function passwordsMatch(input: string, expected: string): boolean {
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    timingSafeEqual(Buffer.from(expected), Buffer.from(expected));
    return false;
  }
  return timingSafeEqual(a, b);
}

export function cookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: maxAgeSec,
  };
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function isAdminRequest(req: Request): boolean {
  const raw = readCookie(req, ADMIN_COOKIE);
  const value = verifySignedValue(raw);
  return value === "admin";
}

export function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

export function newWebSessionId(): string {
  return `web-${randomBytes(16).toString("hex")}`;
}

export function readWebSessionId(req: Request): string | null {
  const value = verifySignedValue(readCookie(req, WEB_COOKIE));
  if (!value || !value.startsWith("web-") || value.startsWith("whatsapp:")) return null;
  return value;
}

export function maskPhone(value: string): string {
  return value.replace(/\+?\d[\d\s-]{6,}\d/g, (m) => `${m.slice(0, 4)}***${m.slice(-2)}`);
}

const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

