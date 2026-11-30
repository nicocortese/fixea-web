import { NextResponse } from "next/server";
import { MONGODB_URI_ERROR } from "@/lib/mongodb";

// Mensajes de error de servidor claros pero sin filtrar detalles internos.
// La idea es que el formulario de login/registro pueda decir *qué* falta
// configurar en vez de mostrar un "No se pudo crear la cuenta" genérico.

const DATABASE_UNAVAILABLE =
  "No pudimos conectar con la base de datos. Verificá MONGODB_URI y la lista de IPs permitidas en MongoDB Atlas.";
const DATABASE_AUTH =
  "La base de datos rechazó las credenciales. Revisá usuario y contraseña dentro de MONGODB_URI.";
const SESSION_UNAVAILABLE =
  "El servidor no tiene configurada la clave de sesión (JWT_SECRET, mínimo 32 caracteres).";

function errorName(error) {
  return typeof error?.name === "string" ? error.name : "";
}

function errorCode(error) {
  return error?.code ?? error?.cause?.code ?? "";
}

function errorMessage(error) {
  return typeof error?.message === "string" ? error.message : "";
}

export function describeServerError(error) {
  const message = errorMessage(error);
  const name = errorName(error);
  const code = errorCode(error);

  if (message.includes("MONGODB_URI") || message === MONGODB_URI_ERROR) {
    return {
      status: 503,
      error:
        "El servidor no tiene configurada la base de datos (MONGODB_URI). Avisá al administrador.",
      code: "missing_mongodb_uri",
    };
  }

  if (message.includes("JWT_SECRET")) {
    return {
      status: 503,
      error: SESSION_UNAVAILABLE,
      code: "missing_jwt_secret",
    };
  }

  if (
    name === "MongoServerSelectionError" ||
    name === "MongoNetworkError" ||
    name === "MongoNetworkTimeoutError" ||
    name === "MongoTimeoutError" ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    /server selection timed out|getaddrinfo|querysrv/i.test(message)
  ) {
    return {
      status: 503,
      error: DATABASE_UNAVAILABLE,
      code: "database_unreachable",
    };
  }

  if (
    (name === "MongoServerError" && Number(code) === 13) ||
    /authentication failed|bad auth/i.test(message)
  ) {
    return {
      status: 503,
      error: DATABASE_AUTH,
      code: "database_auth",
    };
  }

  return null;
}

export function serverErrorResponse(
  error,
  { context = "API", fallback = "Ocurrió un error inesperado en el servidor." } = {},
) {
  console.error(`[${context}]`, error);

  const described = describeServerError(error);

  if (described) {
    return NextResponse.json(
      { success: false, error: described.error, code: described.code },
      { status: described.status },
    );
  }

  return NextResponse.json(
    { success: false, error: fallback },
    { status: 500 },
  );
}
