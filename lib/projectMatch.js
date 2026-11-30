
export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const DEFAULT_PORTS = { "http:": "80", "https:": "443" };
const LOOPBACK_PREFIX = /^(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i;

// `www.` no cambia el sitio: se compara siempre sin ese prefijo.
export function stripWww(host) {
  const value = typeof host === "string" ? host.trim().toLowerCase() : "";
  return value.startsWith("www.") ? value.slice(4) : value;
}

// Canoniza una URL de proyecto para guardarla y compararla de forma estable:
// - agrega protocolo si falta (http en loopback, https en el resto)
// - minúsculas en protocolo y host
// - quita el puerto por defecto y la barra final
// - descarta query string y hash (el match es por origen/host)
export function normalizeProjectUrl(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return "";

  const withProtocol = /^https?:\/\//i.test(value)
    ? value
    : `${LOOPBACK_PREFIX.test(value) ? "http" : "https"}://${value}`;

  let url;
  try {
    url = new URL(withProtocol);
  } catch (error) {
    return "";
  }

  if (!/^https?:$/.test(url.protocol)) return "";

  const protocol = url.protocol.toLowerCase();
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return "";

  const port =
    url.port && url.port !== DEFAULT_PORTS[protocol] ? `:${url.port}` : "";
  const pathname =
    url.pathname && url.pathname !== "/" ? url.pathname.replace(/\/+$/, "") : "";

  return `${protocol}//${host}${port}${pathname}`;
}

// Variantes de host para consultar la base con y sin `www.`.
export function targetHostVariants(host) {
  const base = typeof host === "string" ? host.trim().toLowerCase() : "";
  if (!base) return [];
  const bare = stripWww(base);
  return bare ? [...new Set([bare, `www.${bare}`])] : [];
}

export function isIpAddress(host) {
  return (
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    host.includes(":")
  );
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function isLoopbackHost(host) {
  const value = typeof host === "string" ? host.toLowerCase() : "";
  if (!value) return false;
  return LOOPBACK_HOSTS.has(value) || value.endsWith(".localhost");
}

export function hostSuffixes(host) {
  if (isIpAddress(host)) return [host];

  const parts = host.split(".").filter(Boolean);
  if (parts.length <= 1) return [host];

  const suffixes = [];
  for (let index = 0; index < parts.length - 1; index += 1) {
    suffixes.push(parts.slice(index).join("."));
  }

  return suffixes.length > 0 ? suffixes : [host];
}

export function hostMatchesTarget(target, current) {
  const targetHost = target.hostname.toLowerCase();
  const currentHost = current.hostname.toLowerCase();

  if (!targetHost || !currentHost) return false;

  if (isLoopbackHost(targetHost) && isLoopbackHost(currentHost)) return true;

  const targetBase = stripWww(targetHost);
  const currentBase = stripWww(currentHost);

  const targetPort = target.port;
  const currentPort = current.port;
  const targetUsesDefaultPort =
    !targetPort || targetPort === (target.protocol === "https:" ? "443" : "80");
  const currentUsesDefaultPort =
    !currentPort || currentPort === (current.protocol === "https:" ? "443" : "80");

  if (
    targetBase === currentBase &&
    (targetPort === currentPort ||
      (targetUsesDefaultPort && currentUsesDefaultPort))
  ) {
    return true;
  }

  return (
    targetUsesDefaultPort &&
    currentUsesDefaultPort &&
    currentBase.endsWith(`.${targetBase}`)
  );
}

export function projectMatchesOrigin(targetUrl, current) {
  if (typeof targetUrl !== "string" || !targetUrl.trim()) return false;

  let target;
  try {
    target = new URL(targetUrl.trim());
  } catch (error) {
    // Datos legacy guardados sin protocolo: se normalizan antes de comparar.
    const normalized = normalizeProjectUrl(targetUrl);
    if (!normalized) return false;
    try {
      target = new URL(normalized);
    } catch (normalizedError) {
      return false;
    }
  }

  if (!/^https?:$/.test(target.protocol)) return false;

  return hostMatchesTarget(target, current);
}
