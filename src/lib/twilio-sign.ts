import { createHmac, timingSafeEqual } from "node:crypto";

const PUBLIC_WEBHOOK_ORIGIN = "https://mk-family-guide.apps.grok.bot";

export function validateTwilioSignature(opts: {
  authToken: string;
  signature: string;
  url: string;
  params: Record<string, string>;
}): boolean {
  const data =
    opts.url +
    Object.keys(opts.params)
      .sort()
      .map((key) => key + opts.params[key])
      .join("");
  const expected = createHmac("sha1", opts.authToken).update(data, "utf8").digest("base64");
  const a = Buffer.from(opts.signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function firstHeader(req: Request, name: string): string {
  return (req.headers.get(name) ?? "").split(",")[0]?.trim() ?? "";
}

function isLocalHost(host: string): boolean {
  const bare = host.replace(/:\d+$/, "").toLowerCase();
  return bare === "localhost" || bare === "127.0.0.1" || bare === "[::1]";
}

function stripDefaultPort(host: string, proto: string): string {
  if (proto === "https" && host.endsWith(":443")) return host.slice(0, -4);
  if (proto === "http" && host.endsWith(":80")) return host.slice(0, -3);
  return host;
}

function addHostUrls(out: Set<string>, proto: string, host: string, path: string) {
  if (!host || !proto) return;
  out.add(`${proto}://${host}${path}`);
  const stripped = stripDefaultPort(host, proto);
  if (stripped !== host) out.add(`${proto}://${stripped}${path}`);
}

function publicOrigins(): string[] {
  const configured = process.env.PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  return [...new Set([configured, PUBLIC_WEBHOOK_ORIGIN].filter((value): value is string => Boolean(value)))];
}

export function twilioCandidateUrls(req: Request): string[] {
  const url = new URL(req.url);
  const forwardedProto = firstHeader(req, "x-forwarded-proto");
  const forwardedHost = firstHeader(req, "x-forwarded-host");
  const originalHost = firstHeader(req, "x-original-host");
  const hostHeader = firstHeader(req, "host");
  const path = `${url.pathname}${url.search}`;
  const hosts = [forwardedHost, originalHost, hostHeader, url.host].filter(Boolean);
  const fallbackProto = forwardedProto || (hosts.some(isLocalHost) ? url.protocol.replace(":", "") : "https");
  const protos = [...new Set([forwardedProto, url.protocol.replace(":", ""), fallbackProto, "https"].filter(Boolean))];

  const candidates = new Set<string>();
  for (const host of hosts) {
    for (const proto of protos) addHostUrls(candidates, proto, host, path);
  }
  if (req.url) candidates.add(req.url);
  candidates.add(`${url.protocol}//${url.host}${path}`);
  for (const origin of publicOrigins()) {
    candidates.add(`${origin}${path}`);
    if (url.pathname === "/api/twilio") candidates.add(`${origin}/api/twilio${url.search}`);
  }
  return [...candidates];
}

export function requestPublicUrl(req: Request): string {
  return twilioCandidateUrls(req)[0] ?? req.url;
}

export function signatureMatchesAnyUrl(opts: {
  authToken: string;
  signature: string;
  urls: string[];
  params: Record<string, string>;
}): boolean {
  return opts.urls.some((url) =>
    validateTwilioSignature({
      authToken: opts.authToken,
      signature: opts.signature,
      url,
      params: opts.params,
    }),
  );
}

export function parseFormUrlEncoded(raw: string): Record<string, string> {
  const params: Record<string, string> = {};
  const parsed = new URLSearchParams(raw);
  for (const [key, value] of parsed.entries()) params[key] = value;
  return params;
}

export function twilioRequestHostInfo(req: Request): { host: string; xfh: string; xfp: string; xoh: string } {
  return {
    host: firstHeader(req, "host"),
    xfh: firstHeader(req, "x-forwarded-host"),
    xfp: firstHeader(req, "x-forwarded-proto"),
    xoh: firstHeader(req, "x-original-host"),
  };
}
