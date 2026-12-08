const FALLBACK_ORIGIN = "http://localhost:3000";

export function resolveAppUrl(request) {
  const configured = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    ""
  ).trim();

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  try {
    if (request?.url) {
      return new URL(request.url).origin;
    }
  } catch (error) {
    // Ignorar URLs inválidas y usar el fallback.
  }

  return FALLBACK_ORIGIN;
}

export function ticketLink(appUrl, role, ticketId) {
  const base = (appUrl || FALLBACK_ORIGIN).replace(/\/+$/, "");
  const id = ticketId ? String(ticketId) : "";
  const path = role === "client" ? "/cliente" : "/";
  return id ? `${base}${path}?ticket=${encodeURIComponent(id)}` : `${base}${path}`;
}
