"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Code2, User } from "lucide-react";
import PasswordInput from "../components/PasswordInput";
import FixeaLoader from "../components/FixeaLoader";

const ROLE_OPTIONS = [
  {
    value: "dev",
    label: "Desarrollador",
    description: "Dashboard y gestión de tickets",
    icon: Code2,
  },
  {
    value: "client",
    label: "Cliente",
    description: "Vista de validación de cambios",
    icon: User,
  },
];

const INPUT_CLASS =
  "w-full rounded-xl border border-[#2A2C38] bg-[#161822] px-3 py-2 text-sm text-[#F4F4F6] placeholder:text-slate-500 focus:border-[#00E5FF]/70 focus:outline-none";

const LABEL_CLASS =
  "mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400";

// Claves que podrían arrastrar identidad/rol de una sesión anterior. La
// sesión real vive en una cookie httpOnly; acá solo limpiamos rastros.
const STALE_SESSION_KEYS = [
  "fixea_session",
  "fixea_role",
  "fixea_is_developer",
  "fixea_user",
  "fixea_user_id",
  "fixea_created_by",
  "fixea_token",
  "fixea_auth",
];

function clearStaleSession() {
  if (typeof window === "undefined") return;

  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      STALE_SESSION_KEYS.forEach((key) => storage.removeItem(key));
    } catch {
      // El storage puede estar bloqueado; no impide iniciar sesión.
    }
  }
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteFromUrl = (searchParams.get("invite") || "").trim();

  const [mode, setMode] = useState(
    searchParams.get("tab") === "crear" ? "register" : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("client");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isRegister = mode === "register";

  const switchMode = (nextMode) => {
    if (loading || nextMode === mode) return;
    setMode(nextMode);
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading) return;

    setError("");
    setLoading(true);

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";

      const form = new FormData(event.currentTarget);
      const fromForm = (field, fallback) => {
        const value = form.get(field);
        return typeof value === "string" ? value : fallback;
      };
      const formEmail = fromForm("email", email).trim();
      const formPassword = fromForm("password", password);

      const payload = isRegister
        ? {
            email: formEmail,
            password: formPassword,
            name: fromForm("name", name).trim(),
            role,
          }
        : { email: formEmail, password: formPassword };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success || !data?.user) {
        const fallbackMessage =
          res.status === 401
            ? "Email o contraseña incorrectos."
            : res.status === 409
              ? "Ya existe una cuenta con ese email."
              : res.status === 503
                ? "El servidor todavía no está listo para autenticar. Revisá MONGODB_URI y JWT_SECRET."
                : res.status >= 500
                  ? `El servidor falló al procesar la solicitud (HTTP ${res.status}). Intentá de nuevo.`
                  : "No se pudo completar la operación.";

        setError(data?.error || fallbackMessage);
        return;
      }

      // Limpiamos cualquier rastro de sesión/rol previo antes de aplicar la
      // sesión recién iniciada, para que la redirección no dependa de estado
      // residual. La sesión real la emite la cookie httpOnly del servidor.
      clearStaleSession();

      // El destino se deriva estrictamente del rol de esta respuesta:
      // cliente -> /cliente, cualquier otro -> /.
      const home = data.user.role === "client" ? "/cliente" : "/";
      const destination = inviteFromUrl
        ? `${home}?invite=${encodeURIComponent(inviteFromUrl)}`
        : home;
      router.replace(destination);
      router.refresh();
    } catch (fetchError) {
      console.error("Error al autenticar:", fetchError);
      setError(
        "No pudimos conectar con el servidor de FIXEA. Revisá tu conexión e intentá de nuevo.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[var(--Negro-fondo-1,#0B0C10)] px-4 py-4 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#2A2C38] bg-[#12131A] p-5 shadow-[0_18px_48px_rgba(0,0,0,0.55)] sm:p-6">
        <div className="mb-4 text-center">
          <Image
            src="/Logo.png"
            alt="FIXEA"
            width={168}
            height={44}
            priority
            className="mx-auto block h-10 w-auto object-contain"
          />
          <Link
            href="/inicio"
            className="mt-2 inline-block text-sm font-medium text-[#00E5FF] hover:underline"
          >
            Conocé cómo funciona FIXEA
          </Link>
        </div>

        <div
          role="tablist"
          aria-label="Modo de acceso"
          className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-[#2A2C38] bg-[#161822] p-1"
        >
          <button
            type="button"
            role="tab"
            id="tab-login"
            aria-selected={!isRegister}
            aria-controls="auth-form"
            onClick={() => switchMode("login")}
            className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              !isRegister
                ? "bg-[#00E5FF]/15 text-[#00E5FF]"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            role="tab"
            id="tab-register"
            aria-selected={isRegister}
            aria-controls="auth-form"
            onClick={() => switchMode("register")}
            className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              isRegister
                ? "bg-[#00E5FF]/15 text-[#00E5FF]"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Crear cuenta
          </button>
        </div>

        <form
          id="auth-form"
          aria-labelledby={isRegister ? "tab-register" : "tab-login"}
          onSubmit={handleSubmit}
          className={isRegister ? "space-y-2.5" : "space-y-3"}
        >
          {isRegister && (
            <div>
              <label htmlFor="name" className={LABEL_CLASS}>
                Nombre
              </label>
              <input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className={INPUT_CLASS}
                placeholder="Tu nombre"
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className={LABEL_CLASS}>
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={INPUT_CLASS}
              placeholder="vos@equipo.com"
            />
          </div>

          <div>
            <label htmlFor="password" className={LABEL_CLASS}>
              Contraseña
            </label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete={isRegister ? "new-password" : "current-password"}
              required
              minLength={isRegister ? 8 : undefined}
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={INPUT_CLASS}
              placeholder="••••••••"
            />
          </div>

          {isRegister && (
            <div>
              <span className={LABEL_CLASS}>Rol</span>
              <div className="grid grid-cols-2 gap-2">
                {ROLE_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const selected = role === option.value;

                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setRole(option.value)}
                      className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        selected
                          ? "border-[#00E5FF]/60 bg-[#00E5FF]/10 text-[#00E5FF]"
                          : "border-[#2A2C38] bg-[#161822] text-slate-400 hover:border-slate-500 hover:text-white"
                      }`}
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold">
                          {option.label}
                        </span>
                        <span className="block text-[10px] leading-snug">
                          {option.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10px] text-slate-500">
                El rol se elige únicamente al crear la cuenta.
              </p>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-[#FF003C]/50 bg-[#0B0C10]/40 px-3 py-2 text-xs font-semibold text-[#FF003C]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl border border-[#00E5FF]/60 bg-[#161822] px-4 py-2.5 text-xs font-bold text-[#00E5FF] transition-colors hover:border-[#00E5FF] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <span className="inline-flex items-center justify-center gap-2">
                <FixeaLoader size={14} />
                {isRegister ? "Creando cuenta…" : "Ingresando…"}
              </span>
            ) : isRegister ? (
              "Crear cuenta"
            ) : (
              "Iniciar sesión"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div
          className="min-h-screen w-full bg-[var(--Negro-fondo-1,#0B0C10)]"
          aria-hidden="true"
        />
      }
    >
      <LoginForm />
    </Suspense>
  );
}
