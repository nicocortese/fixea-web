import { readSession, toObjectId } from "@/lib/projectAccess";
import { USERS_COLLECTION } from "@/models/User";

export function getAdminEmail() {
  return (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
}

export function isAdminEmail(email) {
  const configured = getAdminEmail();
  if (!configured) return false;

  const value = typeof email === "string" ? email.trim().toLowerCase() : "";
  return Boolean(value) && value === configured;
}

export function isAdminUser(user) {
  if (!user) return false;
  if (user.role === "admin") return true;
  return isAdminEmail(user.email);
}

export function normalizePlan(plan) {
  return plan === "pro" ? "pro" : "free";
}

export async function requireAdmin(request, db) {
  const session = await readSession(request);

  if (!session) {
    return {
      ok: false,
      status: 401,
      error: "Iniciá sesión para acceder al panel de administración.",
    };
  }

  const userId = toObjectId(session.userId);
  const user = userId
    ? await db.collection(USERS_COLLECTION).findOne({ _id: userId })
    : null;

  if (!user) {
    return {
      ok: false,
      status: 401,
      error: "La sesión ya no es válida. Volvé a iniciar sesión.",
    };
  }

  if (!isAdminUser(user)) {
    return {
      ok: false,
      status: 403,
      error: "Esta sección está reservada al administrador de FIXEA.",
    };
  }

  return { ok: true, session, user };
}
