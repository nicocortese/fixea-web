export const PRIVATE_NETWORK_HEADERS = {
  "Access-Control-Allow-Private-Network": "true",
};

export const EXTENSION_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Fixea-Project-Key",
  "Access-Control-Expose-Headers": "X-Fixea-Build",
  "Access-Control-Max-Age": "86400",
  ...PRIVATE_NETWORK_HEADERS,
};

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
    response.headers.set("X-Fixea-Build", BUILD_ID);
    return response;
  };
}
