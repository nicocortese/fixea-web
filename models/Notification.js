export const NOTIFICATIONS_COLLECTION = "notifications";

export const NOTIFICATION_TYPES = [
  "ticket_created",
  "ticket_reopened",
  "ticket_resolved",
  "ticket_feedback",
];

let notificationIndexesReady = false;

export function toPublicNotification(doc) {
  if (!doc) return null;

  return {
    id: String(doc._id),
    type: doc.type || "ticket_created",
    title: doc.title || "",
    message: doc.message || "",
    projectId: doc.projectId || "",
    projectName: doc.projectName || "",
    ticketId: doc.ticketId || "",
    ticketLocalId: doc.ticketLocalId ?? null,
    actorName: doc.actorName || "",
    read: Boolean(doc.read),
    createdAt: doc.createdAt || null,
    readAt: doc.readAt || null,
  };
}

export async function ensureNotificationIndexes(db) {
  if (notificationIndexesReady || !db) return;

  try {
    await db
      .collection(NOTIFICATIONS_COLLECTION)
      .createIndex({ userId: 1, createdAt: -1 });
    await db
      .collection(NOTIFICATIONS_COLLECTION)
      .createIndex({ userId: 1, read: 1 });
    await db
      .collection(NOTIFICATIONS_COLLECTION)
      .createIndex({ userEmail: 1, read: 1 });
    notificationIndexesReady = true;
  } catch (error) {
    console.warn(
      "Fixea: no se pudieron crear los índices de notificaciones",
      error?.message || error,
    );
  }
}
