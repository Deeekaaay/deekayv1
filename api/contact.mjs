import { metric } from "@vercel/functions";
import {
  detectBot,
  extractRequestMeta,
  formatContactNotification,
  sendTelegramMessage,
} from "./_lib/visitor.mjs";

const EXPECTED_ACTION = "contact";
const MIN_SUBMIT_MS = 2500;
const MAX_BODY_BYTES = 16 * 1024;
const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "10minutemail.com",
  "10minutemail.net",
  "burnermail.io",
  "dispostable.com",
  "emailfake.com",
  "emailondeck.com",
  "example.com",
  "example.net",
  "example.org",
  "fakeinbox.com",
  "getnada.com",
  "guerrillamail.com",
  "guerrillamail.de",
  "guerrillamail.net",
  "guerrillamail.org",
  "invalid.com",
  "localhost",
  "mailcatch.com",
  "maildrop.cc",
  "mailinator.com",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "mytemp.email",
  "sharklasers.com",
  "spam4.me",
  "temp-mail.org",
  "tempail.com",
  "tempmail.com",
  "tempmailo.com",
  "test.com",
  "throwaway.email",
  "trashmail.com",
  "trashmail.me",
  "yopmail.com",
]);

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function validateContactInput({ name, email, message }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanMessage = typeof message === "string" ? message.trim() : "";

  if (cleanName.length < 2 || cleanName.length > 100) {
    return { error: "Please enter a valid name (2 to 100 characters)." };
  }
  const nameLetters = cleanName.match(/\p{L}/gu) || [];
  if (
    nameLetters.length < 2 ||
    (cleanName.match(URL_RE) || []).length > 0 ||
    /(.)\1{5,}/u.test(cleanName)
  ) {
    return { error: "Please enter your real name." };
  }

  if (cleanEmail.length === 0 || cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
    return { error: "Please enter a valid email address." };
  }
  const domain = cleanEmail.slice(cleanEmail.lastIndexOf("@") + 1);
  const tld = domain.slice(domain.lastIndexOf(".") + 1);
  if (tld.length < 2 || DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return { error: "Please use a valid personal or work email address." };
  }

  if (cleanMessage.length < 10 || cleanMessage.length > 5000) {
    return { error: "Please enter a message between 10 and 5000 characters." };
  }
  const messageLetters = cleanMessage.match(/\p{L}/gu) || [];
  if (messageLetters.length < 4 || /(.)\1{9,}/u.test(cleanMessage)) {
    return { error: "Please include a meaningful message before sending." };
  }
  const urls = cleanMessage.match(URL_RE) || [];
  if (urls.length > 2) {
    return { error: "Messages with too many links are not accepted." };
  }

  return {
    data: {
      name: cleanName,
      email: cleanEmail,
      message: cleanMessage,
    },
  };
}

async function verifyTurnstile({ token, remoteip }) {
  const secret = process.env.TURNSTILE_SECRET;
  const expectedHostnames = new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean),
  );

  if (
    !secret ||
    expectedHostnames.size === 0 ||
    typeof token !== "string" ||
    token.length === 0 ||
    token.length > 2048
  ) {
    return { ok: false, reason: "invalid_config_or_token" };
  }

  const formBody = new URLSearchParams({
    secret,
    response: token,
    ...(remoteip && remoteip !== "Unknown" ? { remoteip } : {}),
  });

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: formBody,
    });
    if (!res.ok) return { ok: false, reason: `siteverify_http_${res.status}` };

    const result = await res.json();
    if (
      result.success !== true ||
      result.action !== EXPECTED_ACTION ||
      !expectedHostnames.has(result.hostname)
    ) {
      return {
        ok: false,
        reason: "siteverify_rejected",
        codes: result["error-codes"] || [],
      };
    }

    return { ok: true, hostname: result.hostname };
  } catch (err) {
    console.error("Turnstile siteverify error:", err);
    return { ok: false, reason: "siteverify_network_error" };
  }
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      outcome = "payload_too_large";
      return jsonResponse({ ok: false, error: "Request payload is too large." }, 413);
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      outcome = "invalid_json";
      return jsonResponse({ ok: false, error: "Invalid request payload." }, 400);
    }

    if (!body || typeof body !== "object") {
      outcome = "invalid_json";
      return jsonResponse({ ok: false, error: "Invalid request payload." }, 400);
    }

    if (typeof body.website === "string" && body.website.trim().length > 0) {
      outcome = "honeypot_blocked";
      return jsonResponse({ ok: false, error: "Submission rejected." }, 403);
    }

    const botCheck = detectBot(request, body.clientMeta);
    if (botCheck.isBot) {
      outcome = "bot_blocked";
      return jsonResponse({ ok: false, error: "Automated submissions are not allowed." }, 403);
    }

    if (
      typeof body.elapsedMs !== "number" ||
      !Number.isFinite(body.elapsedMs) ||
      body.elapsedMs < MIN_SUBMIT_MS
    ) {
      outcome = "too_fast_blocked";
      return jsonResponse(
        { ok: false, error: "Please take a moment to fill out the form before sending." },
        400,
      );
    }

    const validation = validateContactInput(body);
    if (validation.error) {
      outcome = "validation_failed";
      return jsonResponse({ ok: false, error: validation.error }, 400);
    }

    const meta = extractRequestMeta(request, body.clientMeta);
    const token = body.turnstileToken || body["cf-turnstile-response"];
    const turnstile = await verifyTurnstile({ token, remoteip: meta.ip });

    if (!turnstile.ok) {
      outcome = "turnstile_failed";
      console.error("Contact Turnstile rejected:", turnstile.reason, turnstile.codes || []);
      return jsonResponse(
        {
          ok: false,
          error: "Human verification failed. Please complete the challenge and try again.",
        },
        403,
      );
    }

    let telegramSent = false;
    try {
      const notification = formatContactNotification({
        ...validation.data,
        turnstile,
        meta,
      });
      await sendTelegramMessage(notification);
      telegramSent = true;
      metric("telegram.notification", 1, { type: "contact", outcome: "success" });
    } catch (err) {
      console.error("Contact Telegram notification failed:", err);
      metric("telegram.notification", 1, { type: "contact", outcome: "error" });
    }

    outcome = "verified";
    return jsonResponse({ ok: true, telegramSent }, 200);
  } catch (err) {
    console.error("Contact handler error:", err);
    return jsonResponse(
      { ok: false, error: "Unable to process your request right now. Please try again." },
      500,
    );
  } finally {
    metric("contact.submission", 1, { outcome });
    metric("contact.duration_ms", performance.now() - startedAt, { outcome });
  }
}
