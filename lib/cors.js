export const PRIVATE_NETWORK_HEADERS = {
  "Access-Control-Allow-Private-Network": "true",
};

export const EXTENSION_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Requested-With, X-Project-Key, X-Fixea-Project-Key, Accept",
  "Access-Control-Expose-Headers": "X-Fixea-Build",
  "Access-Control-Max-Age": "86400",
  ...PRIVATE_NETWORK_HEADERS,
};

// La extensión hace fetch con `credentials: "include"` (cookie de sesión).
// Con credenciales Chrome rechaza `Access-Control-Allow-Origin: *`, así que
// a los orígenes chrome-extension:// se les refleja el origen exacto y se
// habilitan credenciales. El resto de los orígenes recibe `*` sin
// credenciales (la cookie es SameSite=Lax y no viaja desde otros sitios).
const EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-p]{32}$/;

export function isExtensionOrigin(origin) {
  return typeof origin === "string" && EXTENSION_ORIGIN_RE.test(origin);
}

export function corsHeadersFor(origin) {
  if (!isExtensionOrigin(origin)) return { ...EXTENSION_CORS_HEADERS };
  return {
    ...EXTENSION_CORS_HEADERS,
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  };
}

export function applyCors(response, request) {
  const headers = corsHeadersFor(request?.headers?.get?.("origin"));
  for (const [name, value] of Object.entries(headers)) {
    response.headers.set(name, value);
  }
  return response;
}

// Respuesta estándar del preflight: siempre 200, sin redirecciones.
export function preflightResponse(request) {
  return new Response(null, { status: 200, headers: corsHeadersFor(request?.headers?.get?.("origin")) });
}

// Identifica qué deployment respondió (útil para detectar clientes que siguen
// pegándole a una URL vieja de Vercel). No expone nada sensible.
export const BUILD_ID = (
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.NEXT_PUBLIC_BUILD_ID ||
  "local"
).slice(0, 7);

export function withHeaders(handler, headers = PRIVATE_NETWORK_HEADERS) {
  return async (...args) => {
    const response = await handler(...args);
    for (const [name, value] of Object.entries(headers)) {
      response.headers.set(name, value);
    }
    // Si el handler usa CORS, el origen se resuelve por request (ver corsHeadersFor).
    if (headers["Access-Control-Allow-Origin"]) applyCors(response, args[0]);
    response.headers.set("X-Fixea-Build", BUILD_ID);
    return response;
  };
}
