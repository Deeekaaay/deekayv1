// src/utils/tracking.js

const SESSION_TRACKED_KEY = "visitor_tracked";
const SESSION_START_KEY = "visitor_session_start";
const SESSION_ATTRIBUTION_KEY = "visitor_attribution";

function getSessionStart() {
  try {
    const existing = Number(sessionStorage.getItem(SESSION_START_KEY));
    if (Number.isFinite(existing) && existing > 0) return existing;
    const now = Date.now();
    sessionStorage.setItem(SESSION_START_KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

function getAttribution() {
  const params = new URLSearchParams(window.location.search);
  const current = {
    source: params.get("source") || "",
    utm: {
      source: params.get("utm_source") || "",
      medium: params.get("utm_medium") || "",
      campaign: params.get("utm_campaign") || "",
      term: params.get("utm_term") || "",
      content: params.get("utm_content") || "",
    },
    referrer: document.referrer || "",
  };

  try {
    const savedRaw = sessionStorage.getItem(SESSION_ATTRIBUTION_KEY);
    if (savedRaw) {
      const saved = JSON.parse(savedRaw);
      return {
        source: current.source || saved.source || current.utm.source || saved.utm?.source || "Direct",
        utm: {
          source: current.utm.source || saved.utm?.source || "",
          medium: current.utm.medium || saved.utm?.medium || "",
          campaign: current.utm.campaign || saved.utm?.campaign || "",
          term: current.utm.term || saved.utm?.term || "",
          content: current.utm.content || saved.utm?.content || "",
        },
        referrer: saved.referrer || current.referrer,
      };
    }
    sessionStorage.setItem(SESSION_ATTRIBUTION_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }

  return {
    source: current.source || current.utm.source || "Direct",
    utm: current.utm,
    referrer: current.referrer,
  };
}

function getTimezoneInfo() {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const offsetMinutes = -new Date().getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const absMinutes = Math.abs(offsetMinutes);
    const hours = Math.floor(absMinutes / 60);
    const mins = absMinutes % 60;
    const utcOffset = mins
      ? `UTC${sign}${hours}:${String(mins).padStart(2, "0")}`
      : `UTC${sign}${hours}`;

    return {
      timezone,
      utcOffset,
      localTime: new Date().toLocaleString(),
    };
  } catch {
    return { timezone: "", utcOffset: "", localTime: "" };
  }
}

export function collectVisitorMetadata() {
  const sessionStart = getSessionStart();
  const attribution = getAttribution();
  const tz = getTimezoneInfo();
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const connection = conn
    ? [
        conn.effectiveType || "",
        typeof conn.downlink === "number" ? `${conn.downlink}Mbps` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "";

  let colorScheme = "";
  try {
    colorScheme = window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    colorScheme = "";
  }

  let theme = "";
  try {
    theme = localStorage.getItem("theme") || "dark";
  } catch {
    theme = "";
  }

  return {
    source: attribution.source,
    utm: attribution.utm,
    referrer: attribution.referrer,
    pageUrl: window.location.href,
    path: `${window.location.pathname}${window.location.search}`,
    timezone: tz.timezone,
    utcOffset: tz.utcOffset,
    localTime: tz.localTime,
    language: navigator.language || "",
    languages: Array.isArray(navigator.languages) ? navigator.languages.slice(0, 3) : [],
    screen: `${window.screen.width}x${window.screen.height}`,
    dpr: Number(window.devicePixelRatio) || 1,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    platform: navigator.userAgentData?.platform || navigator.platform || "",
    cores: typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null,
    memory: typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : null,
    touchPoints: typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : null,
    connection,
    colorScheme,
    theme,
    webdriver: Boolean(navigator.webdriver),
    timeOnPageSec: Math.max(0, Math.round((Date.now() - sessionStart) / 1000)),
  };
}

export const trackVisitorSource = () => {
  if (navigator.webdriver) return;

  try {
    if (sessionStorage.getItem(SESSION_TRACKED_KEY)) return;
    sessionStorage.setItem(SESSION_TRACKED_KEY, "true");
  } catch {
    return;
  }

  const metadata = collectVisitorMetadata();

  fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metadata),
    keepalive: true,
  })
    .then((response) => {
      if (!response.ok) throw new Error(`Track API error (${response.status})`);
      const url = new URL(window.location.href);
      if (url.searchParams.has("source")) {
        url.searchParams.delete("source");
        window.history.replaceState({}, document.title, url);
      }
    })
    .catch((error) => {
      console.error("Failed to track visitor:", error);
      try {
        sessionStorage.removeItem(SESSION_TRACKED_KEY);
      } catch {
        // Ignore storage error.
      }
    });
};
