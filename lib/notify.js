import { ObjectId } from "mongodb";
import { PROJECTS_COLLECTION } from "@/models/Project";
import { INVITES_COLLECTION } from "@/models/ProjectInvite";
import { USERS_COLLECTION } from "@/models/User";
import {
  NOTIFICATIONS_COLLECTION,
  ensureNotificationIndexes,
} from "@/models/Notification";
import { isAdminEmail } from "@/lib/admin";
import { ticketLink } from "@/lib/appUrl";
import {
  sendTicketCreatedEmail,
  sendTicketFeedbackEmail,
  sendTicketReopenedEmail,
  sendTicketResolvedEmail,
} from "@/lib/mailer";

const DEVELOPER_ROLES = new Set(["dev", "developer", "admin", "programador"]);
const MAX_EMAIL_RECIPIENTS = 8;

export function isDeveloperRole(role) {
  const value = typeof role === "string" ? role.trim().toLowerCase() : "";
  return DEVELOPER_ROLES.has(value);
}

function isClientRole(role) {
  const value = typeof role === "string" ? role.trim().toLowerCase() : "";
  return value === "client" || value === "cliente";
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

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

// Un mail por dirección y por evento: se normaliza (trim + minúsculas) y se
// deduplica con un Set, venga el destinatario de una cuenta, de
// `devEmail`/`ownerEmail` del proyecto o de una cuenta duplicada.
function uniqueEmails(values) {
  const seen = new Set();
  for (const value of values) {
    const email = normalizeEmail(
      value && typeof value === "object" ? value.email : value,
    );
    if (email && email.includes("@")) seen.add(email);
  }
  return [...seen];
}

// Reúne todos los emails potencialmente vinculados al proyecto: los que vienen
// embebidos en el documento (compatibilidad con datos viejos) y los que viven
// en `project_invites`. Sirve para resolver al programador aunque todavía no
// haya aceptado la invitación (no está en `collaborators`).
function collectProjectEmails(project, inviteDocs = []) {
  const emails = new Set();

  const push = (value) => {
    const raw = value && typeof value === "object" ? value.email : value;
    const email = normalizeEmail(raw);
    // Sólo strings con forma de email: evita colar ObjectIds/hex en el $in.
    if (email && email.includes("@")) emails.add(email);
  };

  if (Array.isArray(project?.collaboratorEmails)) {
    project.collaboratorEmails.forEach(push);
  }
  if (Array.isArray(project?.invitedEmails)) {
    project.invitedEmails.forEach(push);
  }
  if (Array.isArray(project?.invites)) {
    project.invites.forEach(push);
  }
  if (Array.isArray(project?.collaborators)) {
    project.collaborators.forEach(push);
  }
  push(project?.devEmail);
  push(project?.ownerEmail);
  push(project?.collaboratorEmail);
  // Por si algún documento viejo guardó el id/email en estos campos.
  push(project?.ownerId);
  push(project?.userId);
  push(project?.devId);

  inviteDocs.forEach((invite) => push(invite?.email));

  return [...emails];
}

async function loadProjectTeam(db, projectId) {
  const projectObjectId = toObjectId(projectId);
  if (!projectObjectId) return { project: null, members: [], emails: [] };

  const project = await db
    .collection(PROJECTS_COLLECTION)
    .findOne({ _id: projectObjectId });

  if (!project) return { project: null, members: [], emails: [] };

  const rawIds = [
    project.ownerId,
    project.userId,
    project.devId,
    ...(Array.isArray(project.collaborators) ? project.collaborators : []),
  ];

  const unique = new Map();
  rawIds.forEach((value) => {
    const id = toObjectId(value);
    if (id) unique.set(String(id), id);
  });

  const ids = [...unique.values()];

  // Invitaciones pendientes/aceptadas: permiten encontrar al programador por
  // email aunque todavía no figure en `collaborators`.
  const invites = await db
    .collection(INVITES_COLLECTION)
    .find(
      { projectId: { $in: [projectObjectId, String(projectObjectId)] } },
      { projection: { email: 1 } },
    )
    .toArray()
    .catch(() => []);

  const emails = collectProjectEmails(project, invites);

  const queries = [];
  if (ids.length) queries.push({ _id: { $in: ids } });
  if (emails.length) queries.push({ email: { $in: emails } });

  const users = queries.length
    ? await db
        .collection(USERS_COLLECTION)
        .find(queries.length === 1 ? queries[0] : { $or: queries })
        .toArray()
    : [];

  const membersById = new Map();
  users.forEach((user) => membersById.set(String(user._id), user));

  return { project, members: [...membersById.values()], emails };
}

async function insertNotifications(db, users, base) {
  if (!users.length) return [];

  await ensureNotificationIndexes(db);

  const createdAt = new Date();
  const docs = users.map((user) => ({
    userId: user._id,
    userEmail: normalizeEmail(user.email),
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
  { actorName, appUrl } = {},
) {
  try {
    const { project, members } = await loadProjectTeam(db, ticket?.projectId);
    if (!project) return { notifications: 0, emails: 0 };

    // Destinatarios: los programadores del proyecto. El dueño se suma aunque
    // su `role` no sea "dev" (cuentas viejas), salvo que sea explícitamente un
    // cliente: si el cliente creó el proyecto, no tiene sentido avisarle de su
    // propio reporte como si fuera el programador.
    const ownerKey = String(
      project.ownerId || project.userId || project.devId || "",
    );
    const developers = members.filter(
      (user) =>
        isDeveloperUser(user) ||
        (ownerKey &&
          String(user._id) === ownerKey &&
          !isClientRole(user.role)),
    );

    console.log(
      `Fixea notify: proyecto ${String(project._id)} — miembros=${members.length} devs=${developers.length} owner=${ownerKey || "s/d"}`,
    );

    if (!developers.length) {
      console.warn(
        `Fixea notify: sin desarrolladores para el proyecto ${String(project._id)} (ownerId=${String(project.ownerId || "")})`,
      );
      return { notifications: 0, emails: 0 };
    }

    const projectName = project.name || "Proyecto FIXEA";
    const ticketTitle = ticketTitleOf(ticket);
    const reporter = actorName || ticket.author || "Un cliente";
    const remoteId = String(ticket?._id || ticket?.id || "");

    // La notificación in-app se guarda SIEMPRE antes de intentar el mail, para
    // que un fallo de SMTP nunca deje la campana vacía.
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

    // `devEmail`/`ownerEmail` explícitos del proyecto: destinatarios seguros
    // aunque no exista (o no se resuelva) la cuenta. Suelen coincidir con la
    // cuenta del dueño: uniqueEmails evita mandarle dos mails.
    const recipients = uniqueEmails([
      ...developers,
      project.devEmail,
      project.ownerEmail,
    ]).slice(0, MAX_EMAIL_RECIPIENTS);
    console.log(
      `Fixea notify: in-app=${developers.length} mail=${recipients.length} -> ${recipients.join(", ") || "(sin destinatarios)"}`,
    );
    const dashboardUrl = ticketLink(appUrl, "dev", remoteId);

    const mailResults = await Promise.allSettled(
      recipients.map((email) =>
        sendTicketCreatedEmail({
          to: email,
          projectName,
          ticketTitle,
          comment: ticketTitle,
          pageUrl: pageUrlOf(ticket),
          dashboardUrl,
          author: reporter,
        }),
      ),
    );
    mailResults.forEach((result, index) => {
      const ok = result.status === "fulfilled" && result.value?.sent;
      if (!ok) {
        console.error(
          `Fixea notify: no se envió el mail a ${recipients[index]}:`,
          result.status === "fulfilled"
            ? result.value?.error || "sin detalle"
            : result.reason?.message || result.reason,
        );
      }
    });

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

    const recipients = uniqueEmails(clients).slice(0, MAX_EMAIL_RECIPIENTS);
    const dashboardUrl = ticketLink(appUrl, "client", remoteId);

    await Promise.allSettled(
      recipients.map((email) =>
        sendTicketResolvedEmail({
          to: email,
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

    const recipients = uniqueEmails(developers).slice(0, MAX_EMAIL_RECIPIENTS);
    const dashboardUrl = ticketLink(appUrl, "dev", remoteId);

    await Promise.allSettled(
      recipients.map((email) =>
        sendTicketReopenedEmail({
          to: email,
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

// El cliente rechazó una corrección pero el ticket se queda en EN_PROCESO para
// que el programador siga trabajando: no hay cambio de estado, pero sí hay
// feedback que hay que avisar (in-app + mail).
export async function notifyTicketFeedback(
  db,
  { ticket, actorSession, actorRole, actorName, clientNote, appUrl } = {},
) {
  try {
    if (!ticket) return { notifications: 0, emails: 0 };

    const actorKey = String(actorSession?.userId || "");
    const { project, members } = await loadProjectTeam(db, ticket.projectId);
    if (!project) return { notifications: 0, emails: 0 };

    const developers = members.filter(
      (user) => isDeveloperUser(user) && String(user._id) !== actorKey,
    );

    if (!developers.length) return { notifications: 0, emails: 0 };

    const projectName = project.name || "Proyecto FIXEA";
    const ticketTitle = ticketTitleOf(ticket);
    const remoteId = String(ticket?._id || ticket?.id || "");
    const pageUrl = pageUrlOf(ticket);
    const reporter =
      (typeof actorName === "string" && actorName.trim()) ||
      (typeof ticket.author === "string" && ticket.author.trim()) ||
      "El cliente";
    const note = typeof clientNote === "string" ? clientNote.trim() : "";

    await insertNotifications(db, developers, {
      type: "ticket_feedback",
      title: "El cliente marcó que sigue roto",
      message: note
        ? `${reporter} indicó que "${ticketTitle}" sigue fallando en ${projectName}: ${note}`
        : `${reporter} indicó que "${ticketTitle}" sigue fallando en ${projectName}.`,
      projectId: project._id,
      projectName,
      ticketId: remoteId,
      ticketLocalId: ticket?.id ?? null,
      actorName: reporter,
    });

    const recipients = uniqueEmails(developers).slice(0, MAX_EMAIL_RECIPIENTS);
    const dashboardUrl = ticketLink(appUrl, "dev", remoteId);

    await Promise.allSettled(
      recipients.map((email) =>
        sendTicketFeedbackEmail({
          to: email,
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
  } catch (error) {
    console.error(
      "Fixea: no se pudo notificar el feedback del cliente",
      error?.message || error,
    );
    return { notifications: 0, emails: 0 };
  }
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
