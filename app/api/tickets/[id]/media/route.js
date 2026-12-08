import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import {
  authorizeProjectAccess,
  findActiveProject,
  readSession,
} from "@/lib/projectAccess";
import { isAdminEmail } from "@/lib/admin";
import { projectMatchesOrigin } from "@/lib/projectMatch";
import { EXTENSION_CORS_HEADERS, withHeaders } from "@/lib/cors";
import { TICKETS_COLLECTION } from "@/models/Ticket";

function buildTicketQuery(rawId) {
  const id = String(rawId);
  const conditions = [{ id }];

  const numericId = Number(id);
  if (Number.isSafeInteger(numericId) && String(numericId) === id) {
    conditions.push({ id: numericId });
  }

  if (/^[a-fA-F0-9]{24}$/.test(id) && ObjectId.isValid(id)) {
    conditions.push({ _id: new ObjectId(id) });
  }

  return conditions.length === 1 ? conditions[0] : { $or: conditions };
}

async function authorizeBySite(db, projectId, pageUrl) {
  const raw = typeof pageUrl === "string" ? pageUrl.trim() : "";
  if (!raw) return false;

  let current;
  try {
    current = new URL(raw);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(current.protocol)) return false;

  const project = await findActiveProject(db, projectId);
  return Boolean(project && projectMatchesOrigin(project.targetUrl, current));
}

async function getTicketMedia(request, { params }) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Falta el ID del ticket" },
        { status: 400 },
      );
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");
    const ticket = await db.collection(TICKETS_COLLECTION).findOne(
      buildTicketQuery(id),
      {
        projection: {
          projectId: 1,
          videoUrl: 1,
          videoData: 1,
          mediaUrl: 1,
          attachment: 1,
          screenshotUrl: 1,
          createdBy: 1,
          userId: 1,
        },
      },
    );

    if (!ticket) {
      return NextResponse.json(
        { success: false, code: "ticket_not_found", error: "Ticket no encontrado" },
        { status: 404 },
      );
    }

    const session = await readSession(request);
    const projectId = ticket.projectId ? String(ticket.projectId) : "";
    const sessionId = String(session?.userId || "");
    let allowed = false;

    // Miembro del proyecto (dev/cliente) o administrador: acceso directo.
    if (session && projectId) {
      const access = await authorizeProjectAccess(request, db, projectId);
      allowed = access.ok;
    }

    if (
      !allowed &&
      session &&
      (String(ticket.createdBy || "") === sessionId ||
        String(ticket.userId || "") === sessionId)
    ) {
      allowed = true;
    }

    if (
      !allowed &&
      session &&
      (session.role === "admin" || isAdminEmail(session.email))
    ) {
      allowed = true;
    }

    if (!allowed) {
      const pageUrl =
        new URL(request.url).searchParams.get("pageUrl") ||
        new URL(request.url).searchParams.get("origin") ||
        "";
      allowed = await authorizeBySite(db, projectId, pageUrl);
    }

    if (!allowed) {
      return NextResponse.json(
        { success: false, code: "forbidden", error: "No tenés acceso a este ticket" },
        { status: 403 },
      );
    }

    // Compatibilidad con tickets viejos que guardaron el video en otro campo.
    const videoUrl =
      ticket.videoUrl ||
      ticket.videoData ||
      ticket.mediaUrl ||
      ticket.attachment ||
      "";

    if (!videoUrl) {
      return NextResponse.json(
        {
          success: false,
          code: "no_video",
          error: "La grabación de este ticket no está guardada en el servidor",
        },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        hasVideo: true,
        videoUrl,
        screenshotUrl: ticket.screenshotUrl || null,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error en GET /api/tickets/[id]/media:", error);
    return NextResponse.json(
      { success: false, error: "No se pudo obtener el video del ticket" },
      { status: 500 },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: EXTENSION_CORS_HEADERS });
}

export const GET = withHeaders(getTicketMedia, EXTENSION_CORS_HEADERS);
