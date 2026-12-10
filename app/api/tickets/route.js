import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import {
  authorizeProjectAccess,
  findActiveProject,
  memberProjectIds,
  readSession,
} from "@/lib/projectAccess";
import { projectMatchesOrigin } from "@/lib/projectMatch";
import { ObjectId } from "mongodb";
import { EXTENSION_CORS_HEADERS, withHeaders, preflightResponse } from "@/lib/cors";
import {
  TICKETS_COLLECTION,
  ensureTicketIndexes,
  parseClientTicketId,
  parseTicketMetadata,
} from "@/models/Ticket";
import { notifyTicketCreated } from "@/lib/notify";
import { resolveAppUrl } from "@/lib/appUrl";

const CORS_HEADERS = EXTENSION_CORS_HEADERS;

function projectIdVariants(id) {
  const value = String(id ?? "").trim();
  if (!value) return [];
  return ObjectId.isValid(value) && /^[a-f0-9]{24}$/i.test(value)
    ? [value, new ObjectId(value)]
    : [value];
}

function projectIdFilter(ids) {
  return { $in: ids.flatMap(projectIdVariants) };
}

// Campos donde puede estar la grabación (el actual y alias legacy).
const VIDEO_FIELDS = ["videoUrl", "videoData", "mediaUrl", "attachment"];
const VIDEO_FIELDS_PROJECTION = Object.fromEntries(
  VIDEO_FIELDS.map((field) => [field, 0]),
);
const VIDEO_PRESENT_FILTER = {
  $or: VIDEO_FIELDS.map((field) => ({
    [field]: { $regex: "^(?:data:video/|https?://)", $options: "i" },
  })),
};

function storedVideoOf(ticket) {
  for (const field of VIDEO_FIELDS) {
    const value = ticket?.[field];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

export async function OPTIONS(request) {
  return preflightResponse(request);
}

function resolveTicketRole(session, body) {
  const candidates = [session?.role, body?.role];

  for (const candidate of candidates) {
    const role = typeof candidate === "string" ? candidate.trim().toLowerCase() : "";
    if (!role) continue;
    if (["dev", "developer", "admin", "programador"].includes(role)) {
      return "developer";
    }
    if (role === "client" || role === "cliente") {
      return "client";
    }
  }

  return null;
}

async function getTickets(request) {
  try {
    const params = new URL(request.url).searchParams;
    const compact = params.get("compact") === "1";
    const projectId = params.get("projectId");
    const wantsDeleted = params.get("includeDeleted") === "true";

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");
    const session = await readSession(request);
    const includeDeleted = wantsDeleted && session?.role === "dev";
    const query = includeDeleted
      ? {}
      : { isDeleted: { $ne: true }, deleted: { $ne: true } };

    if (typeof projectId === "string" && projectId.trim()) {
      query.projectId = projectId.trim();
    }

    const requestedId = query.projectId;

    // Autorización por origen/sitio: la extensión que corre sobre el sitio del
    // cliente no trae cookie ni Key. Se valida que `origin`/`pageUrl`/`url`
    // coincida con el `targetUrl` del proyecto, igual que al crear un ticket.
    const siteMatch = () =>
      authorizeBySiteMatch(db, {
        projectId: requestedId,
        pageUrl:
          params.get("origin") || params.get("pageUrl") || params.get("url") || "",
      });

    if (session) {
      const memberIds = await memberProjectIds(db, session.userId);

      if (requestedId && !memberIds.includes(requestedId)) {
        const access = await authorizeProjectAccess(request, db, requestedId);
        if (access.ok) {
          query.projectId = String(access.project._id);
        } else {
          // Una sesión existe pero no es miembro (típico: cliente logueado en
          // el dashboard). Igual dejamos leer por origen para que el pin vea
          // el estado real del ticket sobre su propio sitio.
          const bySite = await siteMatch();
          if (!bySite) {
            return NextResponse.json(
              { success: false, error: access.error },
              { status: access.status },
            );
          }
          query.projectId = String(bySite.project._id);
        }
      } else if (!requestedId) {
        query.projectId = projectIdFilter(memberIds);
      }
    } else {
      const access = await authorizeProjectAccess(request, db, requestedId);

      if (access.ok) {
        query.projectId = String(access.project._id);
      } else {
        // El cliente que abre el sitio con la extensión no tiene sesión ni Key:
        // se autoriza por origen, igual que al crear un ticket. Sin esto el
        // cliente nunca ve el estado actualizado de sus reportes.
        const bySite = await siteMatch();

        if (!bySite) {
          return NextResponse.json(
            { success: false, error: access.error },
            { status: access.status },
          );
        }

        query.projectId = String(bySite.project._id);
      }
    }

    if (typeof query.projectId === "string") {
      query.projectId = projectIdFilter([query.projectId]);
    }

    const tickets = await (async () => {
      const omitVideo = params.get("omitVideo") === "1";

      // `compact`/`omitVideo` sacan el base64 del video (y la captura en compact)
      // desde la propia consulta a Mongo, para no transferir megabytes en cada
      // listado (el board hace polling). El video se pide aparte por
      // /api/tickets/[id]/media.
      let projection = null;
      if (compact) {
        projection = { screenshotUrl: 0, metadata: 0, ...VIDEO_FIELDS_PROJECTION };
      } else if (omitVideo) {
        projection = VIDEO_FIELDS_PROJECTION;
      }

      const collection = db.collection(TICKETS_COLLECTION);
      const documents = await collection
        .find(query, projection ? { projection } : {})
        .sort({ createdAt: -1 })
        .toArray();

      // Qué tickets tienen REALMENTE la grabación guardada. No alcanza con
      // `type: "video"`: hay documentos creados por deployments viejos con
      // `type: "video"` y sin `videoUrl`, que mostraban VIDEO en la tarjeta y
      // daban 404 en /media. Se consulta sólo el _id (el regex está anclado
      // al prefijo, no recorre el base64).
      const withVideo = projection
        ? new Set(
            (
              await collection
                .find(
                  { $and: [query, VIDEO_PRESENT_FILTER] },
                  { projection: { _id: 1 } },
                )
                .toArray()
            ).map((doc) => String(doc._id)),
          )
        : null;

      return documents.map((ticket) => {
        const hasVideo = withVideo
          ? withVideo.has(String(ticket._id))
          : Boolean(storedVideoOf(ticket));
        const hasScreenshot = Boolean(
          ticket.screenshotUrl || ticket.screenshot || ticket.imageUrl,
        );
        const type = ticket.type || (hasVideo ? "video" : null);
        return {
          ...ticket,
          hasVideo,
          hasScreenshot,
          type,
          // Ticket de video cuya grabación nunca llegó a la base.
          videoMissing: type === "video" && !hasVideo,
        };
      });
    })();

    return NextResponse.json(
      { success: true, tickets },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error en GET /api/tickets:", error);
    return NextResponse.json(
      { success: false, error: "Error al obtener los tickets" },
      { status: 500 },
    );
  }
}

const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
// El video viaja como data URL base64: 3 MB binarios ~= 4 MB de string.
const MAX_VIDEO_BYTES = Math.floor(4.15 * 1024 * 1024);
const MAX_MEDIA_BYTES = Math.floor(4.2 * 1024 * 1024);

const SCREENSHOT_DATA_URL =
  /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;
const SCREENSHOT_REMOTE_URL = /^https?:\/\/[^\s]+$/i;
const VIDEO_DATA_URL = /^data:video\/(?:webm|mp4);base64,[a-z0-9+/=\s]+$/i;
const VIDEO_REMOTE_URL = /^https?:\/\/[^\s]+$/i;

const byteLength = (value) => Buffer.byteLength(String(value || ""), "utf8");

function normalizeScreenshot(body) {
  const raw = body?.screenshotUrl || body?.screenshot || body?.imageUrl || null;

  if (typeof raw !== "string") return null;

  const value = raw.trim();
  if (!value) return null;

  return value;
}

function normalizeVideo(body) {
  const raw =
    body?.videoUrl ||
    body?.videoData ||
    body?.mediaUrl ||
    body?.attachment ||
    body?.video ||
    null;

  if (typeof raw !== "string") return null;

  const value = raw.trim();
  if (!value) return null;

  return value;
}

function hasValidCoords(coords) {
  return (
    coords &&
    typeof coords === "object" &&
    Number.isFinite(Number(coords.x)) &&
    Number.isFinite(Number(coords.y))
  );
}

async function authorizeBySiteMatch(db, body) {
  const pageUrl =
    typeof body?.pageUrl === "string" && body.pageUrl.trim()
      ? body.pageUrl.trim()
      : typeof body?.url === "string"
        ? body.url.trim()
        : "";
  if (!pageUrl) return null;

  let current;
  try {
    current = new URL(pageUrl);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(current.protocol)) return null;

  const project = await findActiveProject(db, body?.projectId);
  if (!project || !projectMatchesOrigin(project.targetUrl, current)) {
    return null;
  }

  return { ok: true, session: null, project, via: "site" };
}

function duplicateTicketResponse(existing) {
  console.log(
    `Fixea: POST /api/tickets duplicado (clientTicketId=${existing.clientTicketId}); se devuelve ${String(existing._id)} sin notificar.`,
  );
  return NextResponse.json(
    { success: true, duplicate: true, ticket: existing },
    { status: 200, headers: CORS_HEADERS },
  );
}

async function createTicket(request) {
  try {
    const body = await request.json();

    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const videoUrl = normalizeVideo(body);
    const coordsValid = hasValidCoords(body?.coords);

    if (!title || (!coordsValid && !videoUrl)) {
      return NextResponse.json(
        {
          success: false,
          error: "Faltan datos obligatorios (título o coordenadas)",
        },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    // Un ticket marcado como video DEBE traer la grabación. Antes se guardaba
    // con `videoUrl: null` y la tarjeta mostraba VIDEO pero /media devolvía
    // "El ticket no tiene video". Preferimos fallar explícito y temprano.
    if ((body?.type === "video" || body?.hasVideo === true) && !videoUrl) {
      console.warn(
        "Fixea: POST /api/tickets rechazado — ticket de tipo video sin videoUrl.",
      );
      return NextResponse.json(
        {
          success: false,
          error:
            "El ticket es de tipo video pero no incluye la grabación (videoUrl vacío). Actualizá la extensión y volvé a grabar.",
        },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const screenshotUrl = normalizeScreenshot(body);

    if (
      screenshotUrl &&
      !SCREENSHOT_DATA_URL.test(screenshotUrl) &&
      !SCREENSHOT_REMOTE_URL.test(screenshotUrl)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "El screenshot debe ser una imagen data URL o una URL http(s)",
        },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    if (screenshotUrl && byteLength(screenshotUrl) > MAX_SCREENSHOT_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: "El screenshot supera el tamaño máximo permitido (4 MB)",
        },
        { status: 413, headers: CORS_HEADERS },
      );
    }

    if (
      videoUrl &&
      !VIDEO_DATA_URL.test(videoUrl) &&
      !VIDEO_REMOTE_URL.test(videoUrl)
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "El video debe ser una grabación data URL (webm/mp4) o una URL http(s)",
        },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    if (videoUrl && byteLength(videoUrl) > MAX_VIDEO_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error:
            "La grabación supera el tamaño máximo permitido. Probá con una toma más corta.",
        },
        { status: 413, headers: CORS_HEADERS },
      );
    }

    if (
      byteLength(screenshotUrl || "") + byteLength(videoUrl || "") >
      MAX_MEDIA_BYTES
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "La captura y el video juntos superan el límite de 4.2 MB. Enviá uno de los dos.",
        },
        { status: 413, headers: CORS_HEADERS },
      );
    }

    if (videoUrl) {
      console.log(
        `Fixea: ticket con video (${byteLength(videoUrl)} bytes)${screenshotUrl ? " + captura" : ""}.`,
      );
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");

    let access = await authorizeProjectAccess(
      request,
      db,
      body?.projectId,
      body,
    );

    if (!access.ok && (access.status === 401 || access.status === 403)) {
      const bySite = await authorizeBySiteMatch(db, body);
      if (bySite) access = bySite;
    }

    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: access.error },
        { status: access.status, headers: CORS_HEADERS },
      );
    }

    const session = access.session;
    const bodyCreatedBy =
      typeof body.createdBy === "string"
        ? body.createdBy.trim().slice(0, 64)
        : "";
    const createdBy = session?.userId || bodyCreatedBy || null;

    const newTicketData = {
      id: body.id || Date.now(),
      number: body.number ?? null,
      color: body.color || null,
      shape: body.shape || null,
      project: access.project
        ? access.project.name || "Sin proyecto"
        : typeof body.project === "string" && body.project.trim()
          ? body.project.trim()
          : "Sin proyecto",
      projectId: access.project
        ? String(access.project._id)
        : typeof body.projectId === "string" && body.projectId.trim()
          ? body.projectId.trim()
          : null,
      title,
      priority: body.priority || "Alta",
      status: body.status || "PENDIENTE",
      author:
        typeof body.author === "string" && body.author.trim()
          ? body.author.trim()
          : "Cliente",
      type: body.type || (videoUrl ? "video" : null),
      coords: coordsValid ? body.coords : null,
      metadata: parseTicketMetadata(body.metadata),
      role: resolveTicketRole(session, body),
      createdBy,
      userId: createdBy,
      url: body.url || null,
      pageUrl:
        typeof body.pageUrl === "string" && body.pageUrl.trim()
          ? body.pageUrl.trim().slice(0, 2048)
          : body.url || null,
      screenshotUrl,
      videoUrl,
      hasVideo: Boolean(videoUrl),
      hasScreenshot: Boolean(screenshotUrl),
      mediaType: videoUrl ? "video" : null,
      createdAt: new Date(),
    };

    // Idempotencia: si este ticket ya llegó (reintento de la extensión, POST
    // que el cliente dio por vencido pero el server completó, dos pestañas),
    // devolvemos el existente sin crear otro ni volver a notificar.
    const clientTicketId = parseClientTicketId(body);
    const tickets = db.collection(TICKETS_COLLECTION);
    const findExisting = () =>
      clientTicketId && newTicketData.projectId
        ? tickets.findOne(
            { projectId: newTicketData.projectId, clientTicketId },
            { projection: { videoUrl: 0, screenshotUrl: 0 } },
          )
        : null;

    if (clientTicketId) {
      newTicketData.clientTicketId = clientTicketId;
      await ensureTicketIndexes(db);
      const existing = await findExisting();
      if (existing) return duplicateTicketResponse(existing);
    }

    let result;
    try {
      result = await tickets.insertOne(newTicketData);
    } catch (error) {
      // Dos requests simultáneos con el mismo clientTicketId: el índice único
      // deja pasar uno solo; el otro responde con el ticket ya creado.
      if (error?.code === 11000 && clientTicketId) {
        const existing = await findExisting();
        if (existing) return duplicateTicketResponse(existing);
      }
      throw error;
    }

    await notifyTicketCreated(
      db,
      { ...newTicketData, _id: result.insertedId },
      {
        actorName: newTicketData.author,
        appUrl: resolveAppUrl(request),
      },
    );

    // No devolvemos el base64 en la respuesta para no acercarnos al límite de
    // 4.5 MB de Vercel: el video se obtiene aparte por /api/tickets/[id]/media.
    const responseTicket = { ...newTicketData, _id: result.insertedId };
    delete responseTicket.videoUrl;
    delete responseTicket.screenshotUrl;

    return NextResponse.json(
      { success: true, ticket: responseTicket },
      { status: 201, headers: CORS_HEADERS },
    );
  } catch (error) {
    console.error("Error en POST /api/tickets:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Error al guardar el ticket en la base de datos",
      },
      { status: 500, headers: CORS_HEADERS },
    );
  }
}

// GET también responde CORS abierto (como POST): la extensión lo consulta
// desde el sitio del cliente con `credentials: "include"` y, sobre todo, lee
// el estado real de los tickets desde un origen externo.
export const GET = withHeaders(getTickets, CORS_HEADERS);
export const POST = withHeaders(createTicket, CORS_HEADERS);
