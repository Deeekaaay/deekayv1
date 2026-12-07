import { metric } from "@vercel/functions";
import {
  detectBot,
  extractRequestMeta,
  formatVisitorNotification,
  sendTelegramMessage,
} from "./_lib/visitor.mjs";

const MAX_BODY_BYTES = 8 * 1024;

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      outcome = "payload_too_large";
      return jsonResponse({ ok: false }, 413);
    }

    let clientMeta = {};
    if (raw) {
      try {
        clientMeta = JSON.parse(raw);
      } catch {
        outcome = "invalid_json";
        return jsonResponse({ ok: false }, 400);
      }
    }

    const botCheck = detectBot(request, clientMeta);
    if (botCheck.isBot) {
      outcome = "bot_filtered";
      return jsonResponse({ ok: true, filtered: true }, 200);
    }

    const meta = extractRequestMeta(request, clientMeta);
    await sendTelegramMessage(formatVisitorNotification(meta));

    outcome = "sent";
    metric("telegram.notification", 1, { type: "visitor", outcome: "success" });
    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    console.error("Visitor track handler error:", err);
    metric("telegram.notification", 1, { type: "visitor", outcome: "error" });
    return jsonResponse({ ok: false }, 500);
  } finally {
    metric("visitor.track", 1, { outcome });
    metric("visitor.track.duration_ms", performance.now() - startedAt, { outcome });
  }
}
