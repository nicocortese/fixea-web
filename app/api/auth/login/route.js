import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import clientPromise from "@/lib/mongodb";
import { serverErrorResponse } from "@/lib/apiErrors";
import { isAdminUser } from "@/lib/admin";
import {
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  signSession,
} from "@/lib/auth";
import {
  USERS_COLLECTION,
  parseLoginInput,
  toPublicUser,
} from "@/models/User";

const INVALID_CREDENTIALS_ERROR = "Email o contraseña incorrectos";

const DUMMY_PASSWORD_HASH =
  "$2b$10$4LT7LENFQhjpEJ0dQSx8OuFky.1nwhS3BVmma3NsL9KiABk2IV9sm";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        {
          success: false,
          error: "El cuerpo de la petición no es JSON válido",
        },
        { status: 400 },
      );
    }

    const parsed = parseLoginInput(body);

    if (parsed.error) {
      return NextResponse.json(
        { success: false, error: parsed.error },
        { status: 400 },
      );
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || "fixea");
    const user = await db
      .collection(USERS_COLLECTION)
      .findOne({ email: parsed.value.email });

    if (!user) {
      await bcrypt.compare(parsed.value.password, DUMMY_PASSWORD_HASH);
      if (process.env.NODE_ENV === "development") {
        console.warn(
          `[auth] login rechazado: no existe "${parsed.value.email}" en la base "${process.env.MONGODB_DB || "fixea"}"`,
        );
      }
      return NextResponse.json(
        { success: false, error: INVALID_CREDENTIALS_ERROR },
        { status: 401 },
      );
    }

    const validPassword = await bcrypt.compare(
      parsed.value.password,
      user.password,
    );

    if (!validPassword) {
      if (process.env.NODE_ENV === "development") {
        console.warn(
          `[auth] login rechazado: la contraseña no coincide para "${parsed.value.email}"`,
        );
      }
      return NextResponse.json(
        { success: false, error: INVALID_CREDENTIALS_ERROR },
        { status: 401 },
      );
    }

    const publicUser = toPublicUser(user);
    const token = await signSession({
      userId: publicUser.id,
      email: publicUser.email,
      role: publicUser.role,
    });

    const response = NextResponse.json(
      { success: true, user: { ...publicUser, isAdmin: isAdminUser(user) } },
      { status: 200 },
    );

    response.cookies.set(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);

    return response;
  } catch (error) {
    return serverErrorResponse(error, {
      context: "POST /api/auth/login",
      fallback: "No se pudo iniciar sesión. Intentá de nuevo en unos segundos.",
    });
  }
}
