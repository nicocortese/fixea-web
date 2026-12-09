/**
 * Modelo de ticket (driver crudo de MongoDB, sin Mongoose).
 *
 * Metadata del DOM capturada por la extensión:
 * - selector: string (selector CSS del elemento señalado, máximo 500 caracteres)
 * - screenResolution: string (viewport real informado por el cliente, máximo 40 caracteres)
 * - browserInfo: string (user agent del navegador, máximo 512 caracteres)
 * - url: string (URL completa de la página, máximo 2048 caracteres)
 *
 * `parseTicketMetadata` normaliza la entrada y devuelve `null` cuando no hay
 * datos utilizables.
 */

export const TICKETS_COLLECTION = "tickets";

export const MAX_METADATA_LENGTHS = {
  selector: 500,
  screenResolution: 40,
  browserInfo: 512,
  url: 2048,
};

const METADATA_FIELDS = ["selector", "screenResolution", "browserInfo", "url"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseTicketMetadata(input) {
  if (!isPlainObject(input)) return null;

  const metadata = {};
  let hasValue = false;

  for (const field of METADATA_FIELDS) {
    const raw = typeof input[field] === "string" ? input[field].trim() : "";
    const value = raw.slice(0, MAX_METADATA_LENGTHS[field]);
    metadata[field] = value;
    if (value) hasValue = true;
  }

  return hasValue ? metadata : null;
}

// Id que la extensión le asigna al ticket antes de enviarlo (`clientTicketId`
// o, en versiones viejas, `id`). Sirve de clave de idempotencia: el mismo
// ticket reenviado (reintento, timeout del cliente, dos pestañas) no crea un
// segundo documento ni dispara otra notificación.
export function parseClientTicketId(body) {
  const raw = body?.clientTicketId ?? body?.id;
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const value = String(raw).trim().slice(0, 80);
  return value || null;
}

let ticketIndexesReady = false;

export async function ensureTicketIndexes(db) {
  if (ticketIndexesReady || !db) return;

  try {
    await db.collection(TICKETS_COLLECTION).createIndex(
      { projectId: 1, clientTicketId: 1 },
      {
        name: "uniq_project_client_ticket",
        unique: true,
        partialFilterExpression: { clientTicketId: { $type: "string" } },
      },
    );
    ticketIndexesReady = true;
  } catch (error) {
    console.warn(
      "Fixea: no se pudo crear el índice único de tickets",
      error?.message || error,
    );
  }
}
