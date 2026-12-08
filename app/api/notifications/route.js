import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { readSession, toObjectId } from "@/lib/projectAccess";
import {
  NOTIFICATIONS_COLLECTION,
  ensureNotificationIndexes,
  toPublicNotification,
} from "@/models/Notification";

export const dynamic = "force-dynamic";

const MAX_LIST = 40;

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

// Las notificaciones se buscan por `userId` y también por `userEmail`
// normalizado: si en algún momento se guardó el userId como string o la
// cuenta se resolvió por email, la campana igual encuentra sus avisos.
function identityFilter(userId, email) {
  const conditions = [];
  if (userId) conditions.push({ userId });
  if (email) conditions.push({ userEmail: email });
  if (!conditions.length) return null;
  return conditions.length === 1 ? conditions[0] : { $or: conditions };
}

function json(body, status) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function listNotifications(request) {
  try {
    const session = await readSession(request);
    const userId = toObjectId(session?.userId);
    const email = normalizeEmail(session?.email);

    const identity = identityFilter(userId, email);
    if (!identity) {
      return json({ success: false, error: "Sesión no válida" }, 401);
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");
    const collection = db.collection(NOTIFICATIONS_COLLECTION);

    await ensureNotificationIndexes(db);

    const [notifications, unreadCount] = await Promise.all([
      collection
        .find(identity)
        .sort({ createdAt: -1 })
        .limit(MAX_LIST)
        .toArray(),
      collection.countDocuments({ ...identity, read: { $ne: true } }),
    ]);

    return json(
      {
        success: true,
        notifications: notifications.map(toPublicNotification),
        unreadCount,
      },
      200,
    );
  } catch (error) {
    console.error("Error en GET /api/notifications:", error);
    return json(
      { success: false, error: "No se pudieron obtener las notificaciones" },
      500,
    );
  }
}

async function updateNotifications(request) {
  try {
    const session = await readSession(request);
    const userId = toObjectId(session?.userId);
    const email = normalizeEmail(session?.email);

    const identity = identityFilter(userId, email);
    if (!identity) {
      return json({ success: false, error: "Sesión no válida" }, 401);
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return json({ success: false, error: "Cuerpo inválido" }, 400);
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");
    const collection = db.collection(NOTIFICATIONS_COLLECTION);
    const readAt = new Date();
    let filter;

    if (body.all === true) {
      filter = { ...identity, read: { $ne: true } };
    } else {
      const ids = Array.isArray(body.ids)
        ? body.ids
            .map((value) => toObjectId(value))
            .filter(Boolean)
            .slice(0, 100)
        : [];

      if (!ids.length) {
        return json(
          { success: false, error: "Enviá ids de notificaciones o all: true" },
          400,
        );
      }

      filter = { ...identity, _id: { $in: ids } };
    }

    const result = await collection.updateMany(filter, {
      $set: { read: true, readAt },
    });

    const unreadCount = await collection.countDocuments({
      ...identity,
      read: { $ne: true },
    });

    return json(
      {
        success: true,
        updated: result.modifiedCount,
        unreadCount,
      },
      200,
    );
  } catch (error) {
    console.error("Error en PATCH /api/notifications:", error);
    return json(
      { success: false, error: "No se pudieron actualizar las notificaciones" },
      500,
    );
  }
}

export const GET = listNotifications;
export const PATCH = updateNotifications;
