const BOT_UA_RE =
  /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|whatsapp|telegrambot|slackbot|discordbot|linkedinbot|twitterbot|bingpreview|duckduckbot|yandex|baidu|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|oai-searchbot|perplexitybot|applebot|headlesschrome|phantomjs|selenium|puppeteer|playwright|curl\/|wget\/|python-requests|python-urllib|aiohttp|httpx|go-http-client|java\/|okhttp|axios|node-fetch|undici|postman|insomnia|libwww|scrapy|censys|shodan|zgrab|masscan|nmap|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake|datadog|newrelic|vercel-screenshot/i;

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function clip(value, max = 200) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function safeDecode(value) {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function countryFlag(code) {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(
    ...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
}

export function formatCountry(code) {
  const upper = clip(code, 4).toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "";
  try {
    const name = regionNames.of(upper);
    return `${countryFlag(upper)} ${name || upper}`;
  } catch {
    return upper;
  }
}

export function getClientIp(request) {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0].trim();
    if (first) return first;
  }
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    ""
  ).trim();
}

export function parseUserAgent(ua) {
  const s = ua || "";

  let browser = "Unknown";
  const edge = s.match(/Edg(?:A|iOS)?\/([\d.]+)/);
  const opera = s.match(/(?:OPR|Opera)\/([\d.]+)/);
  const chrome = s.match(/(?:Chrome|CriOS)\/([\d.]+)/);
  const firefox = s.match(/(?:Firefox|FxiOS)\/([\d.]+)/);
  const safari = s.match(/Version\/([\d.]+).*Safari/);
  if (edge) browser = `Edge ${edge[1].split(".")[0]}`;
  else if (opera) browser = `Opera ${opera[1].split(".")[0]}`;
  else if (chrome) browser = `Chrome ${chrome[1].split(".")[0]}`;
  else if (firefox) browser = `Firefox ${firefox[1].split(".")[0]}`;
  else if (safari) browser = `Safari ${safari[1].split(".")[0]}`;

  let os = "Unknown";
  if (/iPhone|iPad|iPod/i.test(s)) {
    const v = s.match(/OS (\d+[_\d]*)/);
    os = v ? `iOS ${v[1].replace(/_/g, ".")}` : "iOS";
  } else if (/Android/i.test(s)) {
    const v = s.match(/Android ([\d.]+)/);
    os = v ? `Android ${v[1]}` : "Android";
  } else if (/Windows NT 10\.0/i.test(s)) {
    os = "Windows 10/11";
  } else if (/Windows NT/i.test(s)) {
    os = "Windows";
  } else if (/Mac OS X/i.test(s)) {
    const v = s.match(/Mac OS X (\d+[_\d]*)/);
    os = v ? `macOS ${v[1].replace(/_/g, ".")}` : "macOS";
  } else if (/CrOS/i.test(s)) {
    os = "ChromeOS";
  } else if (/Linux/i.test(s)) {
    os = "Linux";
  }

  let device = "Desktop";
  if (/iPad|Tablet|PlayBook|Silk/i.test(s) || (/Android/i.test(s) && !/Mobile/i.test(s))) {
    device = "Tablet";
  } else if (/Mobi|iPhone|iPod|Android/i.test(s)) {
    device = "Mobile";
  }

  return { browser, os, device };
}

export function detectBot(request, clientMeta = {}) {
  const ua = request.headers.get("user-agent") || "";
  if (!ua || ua.length < 12) return { isBot: true, reason: "missing_ua" };
  if (BOT_UA_RE.test(ua)) return { isBot: true, reason: "bot_ua" };
  if (clientMeta && clientMeta.webdriver === true) {
    return { isBot: true, reason: "webdriver" };
  }
  if (clientMeta && (clientMeta.screen === "0x0" || clientMeta.viewport === "0x0")) {
    return { isBot: true, reason: "zero_dimensions" };
  }
  return { isBot: false, reason: "" };
}

export function extractRequestMeta(request, clientMeta = {}) {
  const cm = clientMeta && typeof clientMeta === "object" ? clientMeta : {};
  const ua = request.headers.get("user-agent") || "";
  const parsed = parseUserAgent(ua);

  const countryCode = clip(request.headers.get("x-vercel-ip-country") || "", 4).toUpperCase();
  const region = safeDecode(clip(request.headers.get("x-vercel-ip-country-region") || "", 80));
  const city = safeDecode(clip(request.headers.get("x-vercel-ip-city") || "", 100));
  const postal = clip(request.headers.get("x-vercel-ip-postal-code") || "", 24);
  const serverTimezone = clip(request.headers.get("x-vercel-ip-timezone") || "", 80);
  const lat = clip(request.headers.get("x-vercel-ip-latitude") || "", 24);
  const lon = clip(request.headers.get("x-vercel-ip-longitude") || "", 24);
  const asn = clip(request.headers.get("x-vercel-ip-as-number") || "", 32);

  const utm = cm.utm && typeof cm.utm === "object" ? cm.utm : {};
  const utmClean = {
    source: clip(utm.source, 80),
    medium: clip(utm.medium, 80),
    campaign: clip(utm.campaign, 100),
    term: clip(utm.term, 80),
    content: clip(utm.content, 80),
  };

  return {
    ip: getClientIp(request) || "Unknown",
    countryCode,
    countryLabel: formatCountry(countryCode),
    region,
    city,
    postal,
    lat,
    lon,
    asn,
    serverTimezone,
    clientTimezone: clip(cm.timezone, 80),
    utcOffset: clip(cm.utcOffset, 24),
    localTime: clip(cm.localTime, 80),
    browser: parsed.browser,
    os: parsed.os,
    device: parsed.device,
    userAgent: clip(ua, 240),
    acceptLanguage: clip(request.headers.get("accept-language") || "", 80),
    language: clip(cm.language, 32),
    languages: Array.isArray(cm.languages)
      ? cm.languages.slice(0, 3).map((l) => clip(l, 24)).filter(Boolean).join(", ")
      : "",
    screen: clip(cm.screen, 32),
    dpr: typeof cm.dpr === "number" && Number.isFinite(cm.dpr) ? cm.dpr : null,
    viewport: clip(cm.viewport, 32),
    platform: clip(cm.platform, 48),
    cores: typeof cm.cores === "number" && Number.isFinite(cm.cores) ? cm.cores : null,
    memory: typeof cm.memory === "number" && Number.isFinite(cm.memory) ? cm.memory : null,
    touchPoints:
      typeof cm.touchPoints === "number" && Number.isFinite(cm.touchPoints)
        ? cm.touchPoints
        : null,
    connection: clip(cm.connection, 48),
    colorScheme: clip(cm.colorScheme, 16),
    theme: clip(cm.theme, 16),
    source: clip(cm.source, 100) || utmClean.source || "Direct",
    utm: utmClean,
    referrer: clip(cm.referrer, 300) || clip(request.headers.get("referer") || "", 300),
    pageUrl: clip(cm.pageUrl, 300),
    path: clip(cm.path, 200),
    timeOnPageSec:
      typeof cm.timeOnPageSec === "number" && Number.isFinite(cm.timeOnPageSec) && cm.timeOnPageSec >= 0
        ? Math.round(cm.timeOnPageSec)
        : null,
  };
}

function formatMelbourneTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Melbourne",
      dateStyle: "medium",
      timeStyle: "medium",
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function formatDuration(seconds) {
  if (seconds === null) return "";
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem ? `${mins}m ${rem}s` : `${mins}m`;
}

function buildMetadataLines(meta) {
  const lines = [];

  const locationParts = [meta.city, meta.region, meta.countryLabel].filter(Boolean);
  const locationText =
    locationParts.length > 0
      ? locationParts.join(", ")
      : meta.clientTimezone || "Unknown";

  lines.push(`<b>Location &amp; Network</b>`);
  lines.push(`• Location: ${escapeHtml(locationText)}${meta.postal ? ` (${escapeHtml(meta.postal)})` : ""}`);
  lines.push(`• IP: <code>${escapeHtml(meta.ip)}</code>${meta.asn ? ` (AS${escapeHtml(meta.asn)})` : ""}`);

  if (meta.lat && meta.lon) {
    const mapUrl = `https://maps.google.com/?q=${encodeURIComponent(`${meta.lat},${meta.lon}`)}`;
    lines.push(`• Coords: <a href="${mapUrl}">${escapeHtml(meta.lat)}, ${escapeHtml(meta.lon)}</a>`);
  }

  const tz = meta.serverTimezone || meta.clientTimezone || "Unknown";
  const tzMismatch =
    meta.serverTimezone &&
    meta.clientTimezone &&
    meta.serverTimezone !== meta.clientTimezone
      ? ` (browser: ${escapeHtml(meta.clientTimezone)})`
      : "";
  lines.push(
    `• Timezone: ${escapeHtml(tz)}${meta.utcOffset ? ` (${escapeHtml(meta.utcOffset)})` : ""}${tzMismatch}`,
  );

  lines.push("");
  lines.push(`<b>Device &amp; Browser</b>`);
  lines.push(
    `• Client: ${escapeHtml(meta.device)} | ${escapeHtml(meta.os)} | ${escapeHtml(meta.browser)}`,
  );

  const displayParts = [];
  if (meta.screen) displayParts.push(`Screen ${meta.screen}${meta.dpr ? ` @${meta.dpr}x` : ""}`);
  if (meta.viewport) displayParts.push(`Viewport ${meta.viewport}`);
  if (displayParts.length > 0) {
    lines.push(`• Display: ${escapeHtml(displayParts.join(" | "))}`);
  }

  const hwParts = [];
  if (meta.cores !== null) hwParts.push(`${meta.cores} cores`);
  if (meta.memory !== null) hwParts.push(`${meta.memory}GB RAM`);
  if (meta.touchPoints !== null && meta.touchPoints > 0) hwParts.push(`Touch (${meta.touchPoints})`);
  if (meta.connection) hwParts.push(`Net: ${meta.connection}`);
  if (hwParts.length > 0) {
    lines.push(`• Hardware: ${escapeHtml(hwParts.join(" | "))}`);
  }

  const lang = meta.languages || meta.language || meta.acceptLanguage.split(",")[0] || "";
  const prefParts = [];
  if (lang) prefParts.push(`Lang: ${lang}`);
  if (meta.colorScheme) prefParts.push(`OS: ${meta.colorScheme}`);
  if (meta.theme) prefParts.push(`Site: ${meta.theme}`);
  if (prefParts.length > 0) {
    lines.push(`• Prefs: ${escapeHtml(prefParts.join(" | "))}`);
  }

  lines.push("");
  lines.push(`<b>Session</b>`);
  lines.push(`• Source: ${escapeHtml(meta.source)}`);

  const utmEntries = Object.entries(meta.utm).filter(([, v]) => Boolean(v));
  if (utmEntries.length > 0) {
    lines.push(
      `• UTM: ${escapeHtml(utmEntries.map(([k, v]) => `${k}=${v}`).join(", "))}`,
    );
  }
  if (meta.referrer) {
    lines.push(`• Referrer: ${escapeHtml(meta.referrer)}`);
  }
  if (meta.path || meta.pageUrl) {
    lines.push(`• Page: ${escapeHtml(meta.pageUrl || meta.path)}`);
  }
  if (meta.timeOnPageSec !== null) {
    lines.push(`• Time on site: ${escapeHtml(formatDuration(meta.timeOnPageSec))}`);
  }

  lines.push("");
  lines.push(`<b>Time</b>`);
  lines.push(`• Melbourne: ${escapeHtml(formatMelbourneTime())}`);
  if (meta.localTime) {
    lines.push(`• Visitor local: ${escapeHtml(meta.localTime)}`);
  }

  return lines;
}

export function formatVisitorNotification(meta) {
  return [
    `<b>New Visitor Alert</b>`,
    "",
    ...buildMetadataLines(meta),
  ].join("\n");
}

export function formatContactNotification({ name, email, message, turnstile, meta }) {
  const safeMessage = message.length > 2200 ? `${message.slice(0, 2197)}...` : message;
  const lines = [
    `<b>New Verified Contact Message</b>`,
    "",
    `<b>Sender</b>`,
    `• Name: ${escapeHtml(name)}`,
    `• Email: <code>${escapeHtml(email)}</code>`,
    `• Message:`,
    `<blockquote>${escapeHtml(safeMessage)}</blockquote>`,
    "",
    `<b>Verification</b>`,
    `• Turnstile: Verified (${escapeHtml(turnstile.hostname || "unknown")})`,
    "",
    ...buildMetadataLines(meta),
  ];

  return lines.join("\n");
}

export async function sendTelegramMessage(htmlText) {
  const token = process.env.TELEGRAM_BOT_TOKEN || process.env.REACT_APP_TELEGRAM_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID || process.env.REACT_APP_TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    throw new Error("Telegram credentials are not configured");
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) {
    throw new Error(data?.description || `Telegram API error (${response.status})`);
  }

  return data;
}
