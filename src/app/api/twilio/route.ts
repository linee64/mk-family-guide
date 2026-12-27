import { rateLimit } from "@/lib/auth";
import { handleTurn } from "@/lib/bot/handle";
import { buildTwiml } from "@/lib/bot/twiml";
import {
  parseFormUrlEncoded,
  signatureMatchesAnyUrl,
  twilioCandidateUrls,
  twilioRequestHostInfo,
} from "@/lib/twilio-sign";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!rateLimit("twilio:global", 120, 60_000)) {
    return new Response("Too Many Requests", { status: 429 });
  }
  const raw = await req.text();
  const params = parseFormUrlEncoded(raw);

  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const signature = req.headers.get("x-twilio-signature") ?? "";
  const urls = twilioCandidateUrls(req);
  if (!authToken || !signatureMatchesAnyUrl({
    authToken,
    signature,
    urls,
    params,
  })) {
    const hostInfo = twilioRequestHostInfo(req);
    console.warn("[twilio] signature mismatch", {
      hasSig: Boolean(signature),
      candidates: urls,
      host: hostInfo.host,
      xfh: hostInfo.xfh,
      xfp: hostInfo.xfp,
      xoh: hostInfo.xoh,
    });
    return new Response("Forbidden", { status: 403 });
  }

  const body = String(params.Body ?? "").trim();
  const from = String(params.From ?? "").trim();
  if (!rateLimit(`twilio:${from}`, 30, 60_000)) {
    return new Response("Too Many Requests", { status: 429 });
  }
  if (!from.startsWith("whatsapp:")) {
    return new Response(buildTwiml("Не удалось определить отправителя."), {
      status: 400,
      headers: { "Content-Type": "text/xml; charset=utf-8" },
    });
  }
  const profileName = String(params.ProfileName ?? "");
  const reply = body
    ? (
        await handleTurn({
          sessionId: from,
          message: body.slice(0, 2000),
          channel: "whatsapp",
          profileName,
        })
      ).reply
    : "Напишите, что хотите заказать — подскажу по меню MK Family.";
  return new Response(buildTwiml(reply), {
    status: 200,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}

export async function GET() {
  return new Response(buildTwiml("MK Family WhatsApp webhook готов."), {
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}
