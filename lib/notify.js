import { ObjectId } from "mongodb";
import { PROJECTS_COLLECTION } from "@/models/Project";
import { USERS_COLLECTION } from "@/models/User";
import {
  NOTIFICATIONS_COLLECTION,
  ensureNotificationIndexes,
} from "@/models/Notification";
import { isAdminEmail } from "@/lib/admin";
import { ticketLink } from "@/lib/appUrl";
import {
  sendTicketCreatedEmail,
  sendTicketReopenedEmail,
  sendTicketResolvedEmail,
} from "@/lib/mailer";

const DEVELOPER_ROLES = new Set(["dev", "developer", "admin", "programador"]);
const MAX_EMAIL_RECIPIENTS = 8;

export function isDeveloperRole(role) {
  const value = typeof role === "string" ? role.trim().toLowerCase() : "";
  return DEVELOPER_ROLES.has(value);
}

function isDeveloperUser(user) {
  if (!user) return false;
  return isDeveloperRole(user.role) || isAdminEmail(user.email);
}

function toObjectId(value) {
  if (value instanceof ObjectId) return value;
  const raw = typeof value === "string" ? value.trim() : "";
  return /^[a-f0-9]{24}$/i.test(raw) ? new ObjectId(raw) : null;
}

function displayName(user) {
  const name = typeof user?.name === "string" ? user.name.trim() : "";
  if (name) return name;
  const email = typeof user?.email === "string" ? user.email.trim() : "";
  return email || "Usuario FIXEA";
}

async function loadProjectTeam(db, projectId) {
  const projectObjectId = toObjectId(projectId);
  if (!projectObjectId) return { project: null, members: [] };

  const project = await db
    .collection(PROJECTS_COLLECTION)
    .findOne({ _id: projectObjectId });

  if (!project) return { project: null, members: [] };

  const rawIds = [
    project.ownerId,
    project.userId,
    ...(Array.isArray(project.collaborators) ? project.collaborators : []),
  ];

  const unique = new Map();
  rawIds.forEach((value) => {
    const id = toObjectId(value);
    if (id) unique.set(String(id), id);
  });

  const ids = [...unique.values()];
  const members = ids.length
    ? await db.collection(USERS_COLLECTION).find({ _id: { $in: ids } }).toArray()
    : [];

  return { project, members };
}

async function insertNotifications(db, users, base) {
  if (!users.length) return [];

  await ensureNotificationIndexes(db);

  const createdAt = new Date();
  const docs = users.map((user) => ({
    userId: user._id,
    type: base.type,
    title: base.title,
    message: base.message,
    projectId: base.projectId ? String(base.projectId) : "",
    projectName: base.projectName || "",
    ticketId: base.ticketId ? String(base.ticketId) : "",
    ticketLocalId: base.ticketLocalId ?? null,
    actorName: base.actorName || "",
    read: false,
    createdAt,
  }));

  await db.collection(NOTIFICATIONS_COLLECTION).insertMany(docs);
  return docs;
}

function pageUrlOf(ticket) {
  return (
    (typeof ticket?.pageUrl === "string" && ticket.pageUrl) ||
    (typeof ticket?.url === "string" && /^https?:/i.test(ticket.url)
      ? ticket.url
      : "")
  );
}

function ticketTitleOf(ticket) {
  return String(ticket?.title || "Ticket sin título").slice(0, 240);
}

export async function notifyTicketCreated(
  db,
  ticket,
  { actorId, actorName, appUrl } = {},
) {
  try {
    const { project, members } = await loadProjectTeam(db, ticket?.projectId);
    if (!project) return { notifications: 0, emails: 0 };

    const actorKey = String(actorId || "");
    const developers = members.filter(
      (user) => isDeveloperUser(user) && String(user._id) !== actorKey,
    );

    if (!developers.length) return { notifications: 0, emails: 0 };

    const projectName = project.name || "Proyecto FIXEA";
    const ticketTitle = ticketTitleOf(ticket);
    const reporter = actorName || ticket.author || "Un cliente";
    const remoteId = String(ticket?._id || ticket?.id || "");

    await insertNotifications(db, developers, {
      type: "ticket_created",
      title: "Nuevo ticket",
      message: `${reporter} reportó "${ticketTitle}" en ${projectName}.`,
      projectId: project._id,
      projectName,
      ticketId: remoteId,
      ticketLocalId: ticket?.id ?? null,
      actorName: reporter,
    });

    const recipients = developers.slice(0, MAX_EMAIL_RECIPIENTS);
    const dashboardUrl = ticketLink(appUrl, "dev", remoteId);

    await Promise.allSettled(
      recipients.map((user) =>
        sendTicketCreatedEmail({
          to: user.email,
          projectName,
          ticketTitle,
          comment: ticketTitle,
          pageUrl: pageUrlOf(ticket),
          dashboardUrl,
          author: reporter,
        }),
      ),
    );

    return { notifications: developers.length, emails: recipients.length };
  } catch (error) {
    console.error(
      "Fixea: no se pudo notificar el ticket creado",
      error?.message || error,
    );
    return { notifications: 0, emails: 0 };
  }
}

export async function notifyTicketStatusChanged(
  db,
  {
    ticket,
    previousStatus,
    nextStatus,
    actorSession,
    actorRole,
    actorName,
    clientNote,
    appUrl,
  } = {},
) {
  if (!ticket || !nextStatus || nextStatus === previousStatus) {
    return { notifications: 0, emails: 0 };
  }

  const devActor = isDeveloperRole(actorRole || actorSession?.role);
  const actorKey = String(actorSession?.userId || "");

  const { project, members } = await loadProjectTeam(db, ticket.projectId);
  if (!project) return { notifications: 0, emails: 0 };

  const projectName = project.name || "Proyecto FIXEA";
  const ticketTitle = ticketTitleOf(ticket);
  const remoteId = String(ticket?._id || ticket?.id || "");
  const pageUrl = pageUrlOf(ticket);

  if (
    devActor &&
    (nextStatus === "EN_PROCESO" || nextStatus === "FINALIZADO")
  ) {
    const clients = members.filter(
      (user) => !isDeveloperUser(user) && String(user._id) !== actorKey,
    );

    if (!clients.length) return { notifications: 0, emails: 0 };

    const recipients = clients.slice(0, MAX_EMAIL_RECIPIENTS);
    const dashboardUrl = ticketLink(appUrl, "client", remoteId);

    await Promise.allSettled(
      recipients.map((user) =>
        sendTicketResolvedEmail({
          to: user.email,
          projectName,
          ticketTitle,
          devNote: ticket.devNote || "",
          pageUrl,
          dashboardUrl,
        }),
      ),
    );

    return { notifications: 0, emails: recipients.length };
  }

  if (
    !devActor &&
    nextStatus === "PENDIENTE" &&
    (previousStatus === "EN_PROCESO" || previousStatus === "FINALIZADO")
  ) {
    const developers = members.filter(
      (user) => isDeveloperUser(user) && String(user._id) !== actorKey,
    );

    if (!developers.length) return { notifications: 0, emails: 0 };

    const reporter =
      (typeof actorName === "string" && actorName.trim()) ||
      (typeof ticket.author === "string" && ticket.author.trim()) ||
      "El cliente";
    const note = typeof clientNote === "string" ? clientNote.trim() : "";

    await insertNotifications(db, developers, {
      type: "ticket_reopened",
      title: "Ticket reabierto",
      message: note
        ? `${reporter} reabrió "${ticketTitle}" en ${projectName}: ${note}`
        : `${reporter} reabrió "${ticketTitle}" en ${projectName}.`,
      projectId: project._id,
      projectName,
      ticketId: remoteId,
      ticketLocalId: ticket?.id ?? null,
      actorName: reporter,
    });

    const recipients = developers.slice(0, MAX_EMAIL_RECIPIENTS);
    const dashboardUrl = ticketLink(appUrl, "dev", remoteId);

    await Promise.allSettled(
      recipients.map((user) =>
        sendTicketReopenedEmail({
          to: user.email,
          projectName,
          ticketTitle,
          clientNote: note,
          pageUrl,
          dashboardUrl,
          author: reporter,
        }),
      ),
    );

    return { notifications: developers.length, emails: recipients.length };
  }

  return { notifications: 0, emails: 0 };
}

export async function listProjectRecipients(db, projectId) {
  const { project, members } = await loadProjectTeam(db, projectId);
  return {
    project,
    developers: members.filter(isDeveloperUser).map((user) => ({
      id: String(user._id),
      name: displayName(user),
      email: user.email || "",
    })),
    clients: members
      .filter((user) => !isDeveloperUser(user))
      .map((user) => ({
        id: String(user._id),
        name: displayName(user),
        email: user.email || "",
      })),
  };
}
