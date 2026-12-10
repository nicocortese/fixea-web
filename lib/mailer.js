import path from "node:path";
import nodemailer from "nodemailer";

const LOGO_CID = "fixea-logo";
const LOGO_PATH = path.join(process.cwd(), "public", "Logo.png");

function readMailConfig() {
  const host = (process.env.SMTP_HOST || process.env.EMAIL_HOST || "").trim();
  const portRaw = (process.env.SMTP_PORT || process.env.EMAIL_PORT || "").trim();
  const port = Number(portRaw || 587);
  const user = (process.env.SMTP_USER || process.env.EMAIL_USER || "").trim();
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS || "";
  const from =
    (process.env.SMTP_FROM || process.env.EMAIL_FROM || "").trim() || user;

  if (!host || !user || !pass || !Number.isFinite(port)) return null;

  return {
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    from,
  };
}

export function isMailConfigured() {
  return Boolean(readMailConfig());
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function singleLine(value) {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

function buildInviteBodies({ projectName, code, link, invitedBy }) {
  const safeProject = singleLine(projectName);
  const safeInviter = singleLine(invitedBy);
  const htmlProject = escapeHtml(safeProject);
  const htmlInviter = escapeHtml(safeInviter);

  const intro = safeInviter
    ? `${safeInviter} te invitó a colaborar en "${safeProject}" en FIXEA.`
    : `Te invitaron a colaborar en "${safeProject}" en FIXEA.`;

  const htmlIntro = safeInviter
    ? `${htmlInviter} te invitó a colaborar en "${htmlProject}" en FIXEA.`
    : `Te invitaron a colaborar en "${htmlProject}" en FIXEA.`;

  const text = [
    intro,
    "",
    `Código de acceso: ${code}`,
    "",
    "Para aceptar la invitación:",
    `1. Abrí el enlace directo: ${link}`,
    "2. Iniciá sesión o creá tu cuenta.",
    `3. Si el enlace no se abre, pegá el código ${code} en "¿Recibiste un código de invitación por mail?".`,
    "",
    "Si no esperabas esta invitación, ignorá este mensaje.",
  ].join("\n");

  const logo = `
        <div style="margin:0 0 20px;line-height:0">
          <img src="cid:${LOGO_CID}" alt="FIXEA" width="140" style="display:block;width:140px;max-width:140px;height:auto;border:0;outline:none;text-decoration:none" />
        </div>
  `;

  const html = `
    <div style="font-family:Arial,sans-serif;background:#0B0C10;padding:24px;color:#F1F5F9">
      <div style="max-width:520px;margin:0 auto;background:#1F2029;border-radius:16px;padding:28px;border:1px solid #00E5FF33">
        ${logo}
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#CBD5E1">${htmlIntro}</p>
        <p style="margin:0 0 8px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#94A3B8">Código de acceso</p>
        <p style="margin:0 0 20px;font-size:22px;font-weight:bold;letter-spacing:2px;color:#FFFFFF">${code}</p>
        <a href="${escapeHtml(link)}" style="display:inline-block;background:#00E5FF;color:#0B0C10;font-weight:bold;padding:10px 18px;border-radius:10px;text-decoration:none;font-size:14px">Abrir FIXEA</a>
        <p style="margin:20px 0 0;font-size:12px;color:#94A3B8">Ingresá con tu cuenta y aceptá la invitación desde el enlace directo. Si el enlace no se abre, pegá el código en "¿Recibiste un código de invitación por mail?".</p>
        <p style="margin:12px 0 0;font-size:11px;color:#64748B">Si no esperabas esta invitación, ignorá este mensaje.</p>
      </div>
    </div>
  `;

  return { text, html, subjectProject: safeProject };
}

const TICKET_MAIL_META = {
  created: {
    eyebrow: "NUEVO REPORTE",
    heading: "Nuevo ticket recibido",
    badge: "NUEVO",
    badgeColor: "#00E5FF",
    commentLabel: "Comentario del cliente",
    ctaLabel: "Abrir tablero",
    footer:
      "Entrá a FIXEA para revisar el reporte, la captura y las coordenadas exactas del problema.",
  },
  resolved: {
    eyebrow: "CORRECCIÓN LISTA",
    heading: "Tu corrección está lista",
    badge: "LISTO PARA REVISAR",
    badgeColor: "#00FF66",
    commentLabel: "Solución aplicada",
    ctaLabel: "Revisar en FIXEA",
    footer:
      "Ingresá a FIXEA para confirmar el arreglo o reabrir el ticket si el problema continúa.",
  },
  reopened: {
    eyebrow: "TICKET REABIERTO",
    heading: "Un ticket sigue roto",
    badge: "REABIERTO",
    badgeColor: "#FF007F",
    commentLabel: "Nota del cliente",
    ctaLabel: "Abrir tablero",
    footer:
      "El cliente marcó que el problema persiste. Revisá la nota y volvé a tomar el ticket desde FIXEA.",
  },
  feedback: {
    eyebrow: "RESPUESTA DEL CLIENTE",
    heading: "El cliente marcó que sigue roto",
    badge: "SIGUE ROTO",
    badgeColor: "#FF007F",
    commentLabel: "Feedback del cliente",
    ctaLabel: "Abrir tablero",
    footer:
      "El cliente probó la corrección y el problema persiste. Revisá su feedback y seguí trabajando el ticket desde FIXEA.",
  },
};

function buildTicketMailBodies({
  kind,
  projectName,
  ticketTitle,
  comment,
  pageUrl,
  ctaUrl,
}) {
  const meta = TICKET_MAIL_META[kind] || TICKET_MAIL_META.created;
  const safeProject = singleLine(projectName) || "Proyecto FIXEA";
  const safeTitle = singleLine(ticketTitle) || "Ticket sin título";
  const safeComment = String(comment || "").trim();
  const safeUrl = singleLine(pageUrl);

  const htmlProject = escapeHtml(safeProject);
  const htmlTitle = escapeHtml(safeTitle);
  const htmlComment = escapeHtml(safeComment || "Sin comentario.");
  const htmlUrl = safeUrl ? escapeHtml(safeUrl) : "";
  const htmlCta = escapeHtml(ctaUrl);

  const logo = `
        <div style="margin:0 0 22px;line-height:0">
          <img src="cid:${LOGO_CID}" alt="FIXEA" width="132" style="display:block;width:132px;max-width:132px;height:auto;border:0;outline:none;text-decoration:none" />
        </div>
  `;

  const urlRow = htmlUrl
    ? `
        <div style="margin:16px 0 0;padding:14px 16px;background:#0B0C10;border:1px solid #242838;border-radius:14px">
          <p style="margin:0 0 6px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#7C8AA5">URL reportada</p>
          <p style="margin:0;font-size:12px;line-height:1.6;color:#C7D2E1;word-break:break-all">${htmlUrl}</p>
        </div>
    `
    : "";

  const html = `
    <div style="margin:0;padding:28px 16px;background:#0B0D14;font-family:Arial,Helvetica,sans-serif;color:#E7ECF5">
      <div style="max-width:560px;margin:0 auto;border:1px solid #242838;border-radius:20px;overflow:hidden;background:#121520">
        <div style="height:4px;line-height:4px;background:linear-gradient(90deg,#00E5FF 0%,#7000FF 52%,#FF007F 100%)">&nbsp;</div>
        <div style="padding:28px 28px 30px">
          ${logo}
          <p style="margin:0 0 10px;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#8B98B3">${meta.eyebrow}</p>
          <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:700;color:#FFFFFF">${meta.heading}</h1>
          <span style="display:inline-block;margin:0 0 20px;padding:6px 12px;border-radius:999px;background:${meta.badgeColor}1A;border:1px solid ${meta.badgeColor}55;color:${meta.badgeColor};font-size:10px;font-weight:700;letter-spacing:.12em">${meta.badge}</span>

          <div style="padding:16px;background:#0B0C10;border:1px solid #242838;border-radius:16px">
            <p style="margin:0 0 4px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#7C8AA5">Proyecto</p>
            <p style="margin:0 0 14px;font-size:14px;font-weight:700;color:#FFFFFF">${htmlProject}</p>
            <p style="margin:0 0 4px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#7C8AA5">Ticket</p>
            <p style="margin:0;font-size:14px;line-height:1.5;color:#E7ECF5">${htmlTitle}</p>
          </div>

          <div style="margin:14px 0 0;padding:16px;background:#0F1320;border:1px solid #2A2C38;border-radius:16px;border-left:3px solid ${meta.badgeColor}">
            <p style="margin:0 0 6px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#7C8AA5">${meta.commentLabel}</p>
            <p style="margin:0;font-size:13px;line-height:1.65;color:#DCE4F2">${htmlComment}</p>
          </div>

          ${urlRow}

          <div style="margin:24px 0 0">
            <a href="${htmlCta}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#00E5FF;color:#0B0C10;font-size:13px;font-weight:700;text-decoration:none">${meta.ctaLabel}</a>
          </div>

          <p style="margin:22px 0 0;font-size:11px;line-height:1.6;color:#7C8AA5">${meta.footer}</p>
          <p style="margin:14px 0 0;font-size:10px;line-height:1.6;color:#5A6884">FIXEA · Reportes visuales, correcciones claras.</p>
        </div>
      </div>
    </div>
  `;

  const text = [
    meta.heading,
    "",
    `Proyecto: ${safeProject}`,
    `Ticket: ${safeTitle}`,
    "",
    `${meta.commentLabel}: ${safeComment || "Sin comentario."}`,
    ...(safeUrl ? ["", `URL reportada: ${safeUrl}`] : []),
    "",
    `${meta.ctaLabel}: ${ctaUrl}`,
    "",
    meta.footer,
  ].join("\n");

  return { html, text };
}

async function sendTicketMail({
  kind,
  to,
  subject,
  projectName,
  ticketTitle,
  comment,
  pageUrl,
  ctaUrl,
}) {
  const recipient = typeof to === "string" ? to.trim() : "";
  if (!recipient) {
    return { sent: false, error: "Destinatario vacío." };
  }

  const config = readMailConfig();

  if (!config) {
    console.warn(
      `[mailer] SMTP no configurado; se omite el correo "${subject}" a ${recipient}.`,
    );
    return { sent: false, error: "SMTP no configurado." };
  }

  const { html, text } = buildTicketMailBodies({
    kind,
    projectName,
    ticketTitle,
    comment,
    pageUrl,
    ctaUrl,
  });

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
      connectionTimeout: 10000,
      socketTimeout: 15000,
    });

    await transporter.sendMail({
      from: config.from,
      to: recipient,
      subject: singleLine(subject),
      text,
      html,
      attachments: [
        {
          filename: "Logo.png",
          path: LOGO_PATH,
          cid: LOGO_CID,
          contentType: "image/png",
          contentDisposition: "inline",
        },
      ],
    });

    return { sent: true, error: "" };
  } catch (error) {
    console.error(
      `[mailer] no se pudo enviar "${subject}" a ${recipient}:`,
      error?.message || error,
    );
    return {
      sent: false,
      error: `No se pudo enviar el mail (${error?.message || "error desconocido"}).`,
    };
  }
}

export async function sendTicketCreatedEmail({
  to,
  projectName,
  ticketTitle,
  comment,
  pageUrl,
  dashboardUrl,
  author,
}) {
  const safeProject = singleLine(projectName) || "tu proyecto";
  const safeAuthor = singleLine(author);

  return sendTicketMail({
    kind: "created",
    to,
    subject: safeAuthor
      ? `${safeAuthor} reportó un ticket en ${safeProject} · FIXEA`
      : `Nuevo ticket en ${safeProject} · FIXEA`,
    projectName,
    ticketTitle,
    comment,
    pageUrl,
    ctaUrl: dashboardUrl,
  });
}

export async function sendTicketResolvedEmail({
  to,
  projectName,
  ticketTitle,
  devNote,
  pageUrl,
  dashboardUrl,
}) {
  const safeProject = singleLine(projectName) || "tu proyecto";

  return sendTicketMail({
    kind: "resolved",
    to,
    subject: `Tu corrección está lista en ${safeProject} · FIXEA`,
    projectName,
    ticketTitle,
    comment: devNote,
    pageUrl,
    ctaUrl: dashboardUrl,
  });
}

export async function sendTicketReopenedEmail({
  to,
  projectName,
  ticketTitle,
  clientNote,
  pageUrl,
  dashboardUrl,
  author,
}) {
  const safeProject = singleLine(projectName) || "tu proyecto";
  const safeAuthor = singleLine(author);

  return sendTicketMail({
    kind: "reopened",
    to,
    subject: safeAuthor
      ? `${safeAuthor} reabrió un ticket en ${safeProject} · FIXEA`
      : `Ticket reabierto en ${safeProject} · FIXEA`,
    projectName,
    ticketTitle,
    comment: clientNote,
    pageUrl,
    ctaUrl: dashboardUrl,
  });
}

export async function sendTicketFeedbackEmail({
  to,
  projectName,
  ticketTitle,
  clientNote,
  pageUrl,
  dashboardUrl,
  author,
}) {
  const safeProject = singleLine(projectName) || "tu proyecto";
  const safeAuthor = singleLine(author);

  return sendTicketMail({
    kind: "feedback",
    to,
    subject: safeAuthor
      ? `${safeAuthor} marcó que un ticket sigue roto en ${safeProject} · FIXEA`
      : `Un ticket sigue roto en ${safeProject} · FIXEA`,
    projectName,
    ticketTitle,
    comment: clientNote,
    pageUrl,
    ctaUrl: dashboardUrl,
  });
}

export async function sendProjectInviteEmail({
  to,
  projectName,
  code,
  link,
  invitedBy,
}) {
  const config = readMailConfig();

  if (!config) {
    return {
      sent: false,
      error:
        "No hay credenciales de correo configuradas. Definí SMTP_HOST, SMTP_PORT, SMTP_USER y SMTP_PASS (o EMAIL_USER / EMAIL_PASS) en .env.local. El código se generó igual: compartilo manualmente.",
    };
  }

  const { text, html, subjectProject } = buildInviteBodies({
    projectName,
    code,
    link,
    invitedBy,
  });

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
      connectionTimeout: 10000,
      socketTimeout: 15000,
    });

    await transporter.sendMail({
      from: config.from,
      to,
      subject: `Invitación a ${subjectProject} en FIXEA`,
      text,
      html,
      attachments: [
        {
          filename: "Logo.png",
          path: LOGO_PATH,
          cid: LOGO_CID,
          contentType: "image/png",
          contentDisposition: "inline",
        },
      ],
    });

    return { sent: true, error: "" };
  } catch (error) {
    console.error("Error al enviar la invitación por mail:", error);
    return {
      sent: false,
      error: `No se pudo enviar el mail (${error?.message || "error desconocido"}). El código se generó igual: compartilo manualmente.`,
    };
  }
}
