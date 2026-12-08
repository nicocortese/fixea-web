"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  BadgeCheck,
  Crown,
  FolderKanban,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import FixeaLoader from "../components/FixeaLoader";
import { formatDate } from "@/lib/formatDate";

async function fetchJson(url, options = {}) {
  const res = await fetch(url, { cache: "no-store", ...options });
  const data = await res.json().catch(() => null);
  return { res, data };
}

function roleLabel(role) {
  return role === "client" ? "Cliente" : "Programador";
}

function MetricCard({ icon, label, value, accent }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#242838] bg-[#121520] p-5">
      <div
        className="absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, ${accent}00, ${accent}, ${accent}00)`,
        }}
      />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-3xl font-black text-white">{value}</p>
        </div>
        <span
          className="flex h-10 w-10 items-center justify-center rounded-xl border"
          style={{
            borderColor: `${accent}55`,
            background: `${accent}14`,
            color: accent,
          }}
        >
          {icon}
        </span>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [updatingId, setUpdatingId] = useState("");
  const [updateError, setUpdateError] = useState("");

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      setError("");

      try {
        const me = await fetchJson("/api/auth/me");

        if (!active) return;

        if (me.res.status === 401) {
          router.replace("/inicio");
          return;
        }

        if (!me.res.ok || !me.data?.success || !me.data?.user) {
          throw new Error(me.data?.error || `API respondió ${me.res.status}`);
        }

        if (!me.data.user.isAdmin) {
          router.replace("/");
          return;
        }

        setSession(me.data.user);

        const result = await fetchJson("/api/admin/users");

        if (!active) return;

        if (!result.res.ok || !result.data?.success) {
          throw new Error(
            result.data?.error || `API respondió ${result.res.status}`,
          );
        }

        setUsers(Array.isArray(result.data.users) ? result.data.users : []);
        setMetrics(result.data.metrics || null);
      } catch (bootstrapError) {
        if (!active) return;
        console.error("Error al cargar el panel de administración:", bootstrapError);
        setError(
          bootstrapError?.message ||
            "No se pudo cargar el panel de administración.",
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    bootstrap();

    return () => {
      active = false;
    };
  }, [router, reload]);

  const derivedMetrics = useMemo(() => {
    if (metrics) return metrics;

    const freeUsers = users.filter((user) => user.plan !== "pro").length;
    return {
      totalUsers: users.length,
      freeUsers,
      proUsers: users.length - freeUsers,
      activeProjects: users.reduce(
        (total, user) => total + (Number(user.projectCount) || 0),
        0,
      ),
    };
  }, [metrics, users]);

  const updatePlan = async (user, plan) => {
    if (!user || user.plan === plan || updatingId) return;

    setUpdatingId(user.id);
    setUpdateError("");

    const previousUsers = users;
    setUsers((prev) =>
      prev.map((item) =>
        item.id === user.id ? { ...item, plan } : item,
      ),
    );

    try {
      const { res, data } = await fetchJson("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, plan }),
      });

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "No se pudo actualizar el plan.");
      }

      setMetrics(null);
    } catch (updatePlanError) {
      console.error("Error al actualizar el plan:", updatePlanError);
      setUsers(previousUsers);
      setUpdateError(
        updatePlanError?.message || "No se pudo actualizar el plan.",
      );
    } finally {
      setUpdatingId("");
    }
  };

  if (loading) {
    return <FixeaLoader fullScreen label="Verificando permisos" />;
  }

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0C14] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-[#FF003C]/40 bg-[#121520] p-6 text-center">
          <p className="text-sm font-bold text-[#FF003C]">
            No pudimos verificar tu acceso
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {error || "Volvé a iniciar sesión para continuar."}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
              className="cursor-pointer rounded-xl border border-[#00E5FF]/60 px-4 py-2 text-xs font-bold text-[#00E5FF] hover:border-[#00E5FF] hover:text-white"
            >
              Reintentar
            </button>
            <Link
              href="/"
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:border-slate-500 hover:text-white"
            >
              Ir al dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0C14] text-white">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <header className="flex flex-col gap-4 border-b border-[#242838] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Link href="/" aria-label="Volver al dashboard" className="shrink-0">
              <Image
                src="/Logo.png"
                alt="Fixea"
                width={104}
                height={28}
                priority
                style={{ width: "auto", height: "auto" }}
              />
            </Link>
            <div className="h-8 w-px bg-[#242838]" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-black tracking-tight sm:text-xl">
                  Panel de administración
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#7000FF]/50 bg-[#7000FF]/12 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#C4B5FD]">
                  <ShieldCheck size={10} />
                  Superadmin
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {session.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#2A2C38] bg-[#121520] px-3 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-[#00E5FF]/60 hover:text-white"
            >
              <RefreshCw size={13} />
              Actualizar
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A2C38] bg-[#121520] px-3 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-[#00E5FF]/60 hover:text-white"
            >
              <ArrowLeft size={13} />
              Dashboard
            </Link>
          </div>
        </header>

        {error && (
          <p className="mt-4 rounded-xl border border-[#FF003C]/40 bg-[#FF003C]/10 px-4 py-2.5 text-xs font-semibold text-[#FFB3C5]">
            {error}
          </p>
        )}

        {updateError && (
          <p className="mt-4 rounded-xl border border-[#FFEA00]/40 bg-[#FFEA00]/10 px-4 py-2.5 text-xs font-semibold text-[#FFEA00]">
            {updateError}
          </p>
        )}

        <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={<Users size={18} />}
            label="Usuarios totales"
            value={derivedMetrics.totalUsers}
            accent="#00E5FF"
          />
          <MetricCard
            icon={<BadgeCheck size={18} />}
            label="Plan Free"
            value={derivedMetrics.freeUsers}
            accent="#FF007F"
          />
          <MetricCard
            icon={<Crown size={18} />}
            label="Plan Pro"
            value={derivedMetrics.proUsers}
            accent="#00FF66"
          />
          <MetricCard
            icon={<FolderKanban size={18} />}
            label="Proyectos activos"
            value={derivedMetrics.activeProjects}
            accent="#7000FF"
          />
        </section>

        <section className="mt-6 overflow-hidden rounded-2xl border border-[#242838] bg-[#121520]">
          <div className="flex items-center justify-between gap-3 border-b border-[#242838] px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-white">Usuarios</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Cambiá el plan de cada cuenta. El plan Free permite 1 proyecto
                activo.
              </p>
            </div>
            <span className="rounded-full border border-[#2A2C38] bg-[#0B0C10] px-2.5 py-1 text-[10px] font-bold text-slate-400">
              {users.length} en total
            </span>
          </div>

          {users.length === 0 ? (
            <p className="px-5 py-10 text-center text-xs text-slate-500">
              Todavía no hay usuarios registrados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#242838] text-[10px] uppercase tracking-[0.14em] text-slate-500">
                    <th className="px-5 py-3 font-semibold">Usuario</th>
                    <th className="px-5 py-3 font-semibold">Rol</th>
                    <th className="px-5 py-3 font-semibold">Proyectos</th>
                    <th className="px-5 py-3 font-semibold">Alta</th>
                    <th className="px-5 py-3 text-right font-semibold">Plan</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const isPro = user.plan === "pro";
                    const updating = updatingId === user.id;

                    return (
                      <tr
                        key={user.id}
                        className="border-b border-[#1E2130] last:border-0 hover:bg-white/[0.02]"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#2A2C38] bg-[#0B0C10] text-xs font-bold text-[#00E5FF]">
                              {(user.name || user.email || "?")
                                .charAt(0)
                                .toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-xs font-semibold text-white">
                                  {user.name || "Sin nombre"}
                                </p>
                                {user.isAdmin && (
                                  <ShieldCheck
                                    size={12}
                                    className="shrink-0 text-[#C4B5FD]"
                                    aria-label="Administrador"
                                  />
                                )}
                              </div>
                              <p className="truncate text-[11px] text-slate-500">
                                {user.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="rounded-full border border-[#2A2C38] bg-[#0B0C10] px-2.5 py-1 text-[10px] font-semibold text-slate-300">
                            {roleLabel(user.role)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-300">
                          {user.projectCount ?? 0}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-400">
                          {formatDate(user.createdAt) || "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex justify-end">
                            <div className="inline-flex items-center rounded-full border border-[#2A2C38] bg-[#0B0C10] p-0.5">
                              <button
                                type="button"
                                disabled={updating}
                                onClick={() => updatePlan(user, "free")}
                                className={`cursor-pointer rounded-full px-3 py-1.5 text-[10px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                                  !isPro
                                    ? "bg-[#FF007F]/15 text-[#FF8FBF]"
                                    : "text-slate-500 hover:text-slate-300"
                                }`}
                              >
                                Free
                              </button>
                              <button
                                type="button"
                                disabled={updating}
                                onClick={() => updatePlan(user, "pro")}
                                className={`cursor-pointer rounded-full px-3 py-1.5 text-[10px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                                  isPro
                                    ? "bg-[#00FF66]/15 text-[#7CFFB2]"
                                    : "text-slate-500 hover:text-slate-300"
                                }`}
                              >
                                {updating ? "…" : "Pro"}
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="mt-6 text-center text-[10px] text-slate-600">
          FIXEA · El plan Free limita a 1 proyecto activo. Los administradores
          no tienen límite.
        </p>
      </div>
    </div>
  );
}
