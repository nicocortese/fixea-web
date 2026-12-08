"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, X, CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import useIsMounted from "../lib/useIsMounted";
import Sidebar from "./components/Sidebar";
import TicketCard from "./components/TicketCard";
import TicketModal from "./components/TicketModal";
import ProjectDropdown from "./components/ProjectDropdown";
import InviteCodeResult from "./components/InviteCodeResult";
import FixeaLoader from "./components/FixeaLoader";
import JoinProjectForm from "./components/JoinProjectForm";
import Image from "next/image";

function validateTargetUrl(url) {
  const clean = typeof url === "string" ? url.trim() : "";
  if (!clean) {
    return { error: null, value: "" };
  }
  let cleanUrl = clean;
  if (!/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = /^(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(cleanUrl)
      ? `http://${cleanUrl}`
      : `https://${cleanUrl}`;
  }
  return { error: null, value: cleanUrl };
}

const REQUEST_TIMEOUT_MS = 10000;

async function fetchJsonWithTimeout(
  url,
  options = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const data = await res.json().catch(() => null);
    return { res, data };
  } finally {
    clearTimeout(timer);
  }
}

async function requestProjectInvite(projectId, email) {
  try {
    const { res, data } = await fetchJsonWithTimeout("/api/projects/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, email }),
    });

    if (!res.ok || !data?.success) {
      return {
        email,
        code: "",
        emailSent: false,
        warning: data?.error || "No se pudo enviar la invitación.",
      };
    }

    return {
      email: data.email || email,
      code: data.code || "",
      emailSent: Boolean(data.emailSent),
      warning: data.warning || "",
    };
  } catch (error) {
    return {
      email,
      code: "",
      emailSent: false,
      warning: error?.message || "No se pudo enviar la invitación.",
    };
  }
}

const PRIORITY_FILTERS = [
  { value: "TODAS", label: "Todas", dot: null },
  { value: "Alta", label: "Alta", dot: "bg-[#FF003C]" },
  { value: "Media", label: "Media", dot: "bg-[#FFEA00]" },
  { value: "Baja", label: "Baja", dot: "bg-[#00FF66]" },
];

function CoffeeIcon() {
  return (
    <div className="mx-auto flex justify-center">
      <Image
        src="/taza.png"
        alt="Sin tickets"
        width={80}
        height={80}
        priority
        className="h-auto w-auto object-contain drop-shadow-[0_0_12px_rgba(0,229,255,0.4)]"
      />
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div className="col-span-full flex flex-col items-center justify-center py-12 text-center select-none font-sans">
      <CoffeeIcon />
      <p className="mt-4 text-sm font-semibold text-[#F1F5F9]/90 tracking-wide">
        {message || "¡Todo al día! No tenés tickets pendientes."}
      </p>
    </div>
  );
}

const EMPTY_PROJECT_FORM = {
  name: "",
  targetUrl: "",
  inviteEmail: "",
};

const EXTENSION_ENVIRONMENT_KEYS = [
  "fixea_projects",
  "fixea_project_id",
  "fixea_project",
  "fixea_project_target_url",
];

function setStoredValue(key, value) {
  if (window.localStorage.getItem(key) !== value) {
    window.localStorage.setItem(key, value);
  }
}

function removeStoredValue(key) {
  if (window.localStorage.getItem(key) !== null) {
    window.localStorage.removeItem(key);
  }
}

let lastEnvironmentSnapshot = null;

function persistProjectEnvironment(projectList, activeProject, options = {}) {
  if (typeof window === "undefined") return;

  try {
    setStoredValue("fixea_dashboard_origin", window.location.origin);

    const list = Array.isArray(projectList) ? projectList : [];

    if (list.length === 0) {
      EXTENSION_ENVIRONMENT_KEYS.forEach(removeStoredValue);
    } else {
      setStoredValue(
        "fixea_projects",
        JSON.stringify(
          list.map((project) => ({
            id: project.id,
            name: project.name,
            targetUrl: project.targetUrl || "",
            accessKey: project.accessKey || "",
          })),
        ),
      );

      if (activeProject && !activeProject.isUnassigned) {
        setStoredValue("fixea_project_id", activeProject.id);
        setStoredValue("fixea_project", activeProject.name);
        setStoredValue(
          "fixea_project_target_url",
          activeProject.targetUrl || "",
        );
      } else {
        [
          "fixea_project_id",
          "fixea_project",
          "fixea_project_target_url",
        ].forEach(removeStoredValue);
      }
    }

    const snapshot = EXTENSION_ENVIRONMENT_KEYS.map((key) =>
      window.localStorage.getItem(key),
    ).join("\u0000");

    if (options.force || snapshot !== lastEnvironmentSnapshot) {
      lastEnvironmentSnapshot = snapshot;
      window.dispatchEvent(new CustomEvent("fixea:environment-synced"));
    }
  } catch (error) {
    console.warn("No se pudo sincronizar el entorno con la extensión:", error);
  }
}

function syncExtensionEnvironment(projectList, activeProject) {
  return new Promise((resolve) => {
    let settled = false;

    let timer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener("fixea:environment-sync-done", finish);
      resolve();
    };

    timer = setTimeout(finish, 1500);
    window.addEventListener("fixea:environment-sync-done", finish, {
      once: true,
    });

    persistProjectEnvironment(projectList, activeProject, { force: true });
  });
}

function WelcomeState({ error, onCreate, onRetry, onJoin }) {
  return (
    <section className="mx-auto mt-4 w-full max-w-3xl">
      <div className="rounded-3xl bg-[linear-gradient(135deg,#00E5FF_0%,#7000FF_50%,#FF007F_100%)] p-[1.5px] shadow-[0_0_60px_rgba(112,0,255,0.28)]">
        <div className="rounded-[22px] bg-[#12131A] px-6 py-7 text-center sm:px-10">
          {error ? (
            <>
              <h2 className="text-2xl font-black text-white">
                No pudimos cargar tus proyectos
              </h2>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
                Revisá la conexión con el servidor e intentá de nuevo.
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-6 cursor-pointer rounded-xl border border-[#00E5FF]/60 bg-[#1F2029] px-5 py-2.5 text-sm font-bold text-[#00E5FF] transition-colors hover:border-[#00E5FF] hover:text-white"
              >
                Reintentar
              </button>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-black text-white">
                ¡Bienvenido a FIXEA!
              </h2>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-400">
                Creá tu proyecto y, si querés, invitá al usuario con su
                email. Le enviamos el código de acceso por correo.
              </p>

              <div className="mx-auto mt-5 max-w-sm text-left">
                <div className="flex flex-col rounded-2xl border border-slate-800 bg-[#1F2029] p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF] shadow-[0_0_20px_rgba(0,229,255,0.2)]">
                    <Plus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-sm font-black uppercase tracking-wider text-white">
                    Crear nuevo proyecto
                  </h3>
                  <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-400">
                    Indicá el nombre, la URL del sitio (Vercel o localhost) y el
                    email de la otra parte: le enviamos el código de acceso.
                  </p>
                  <button
                    type="button"
                    onClick={onCreate}
                    className="mt-5 inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[linear-gradient(135deg,#00E5FF_0%,#7000FF_50%,#FF007F_100%)] px-5 py-2.5 text-sm font-black text-[#0B0C10] shadow-[0_0_30px_rgba(0,229,255,0.3)] transition-transform hover:scale-[1.02]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Crear nuevo proyecto
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onJoin}
                className="mt-6 cursor-pointer text-[11px] font-semibold text-slate-500 underline underline-offset-2 transition-colors hover:text-[#00E5FF]"
              >
                ¿Recibiste un código de invitación por mail? Ingresalo acá
              </button>

              <div className="mx-auto mt-5 grid max-w-2xl gap-2 text-left text-[11px] text-slate-500 sm:grid-cols-3">
                <span className="rounded-lg border border-slate-800 px-3 py-2">
                  1. Creá el proyecto e invitá a la otra parte
                </span>
                <span className="rounded-lg border border-slate-800 px-3 py-2">
                  2. Instalá la extensión de Chrome
                </span>
                <span className="rounded-lg border border-slate-800 px-3 py-2">
                  3. Reportá sobre el sitio real
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

const UNASSIGNED_PROJECT = {
  id: "__unassigned__",
  name: "Sin proyecto",
  clientName: "",
  targetUrl: "",
  status: "active",
  isUnassigned: true,
};

function normalizeProject(project) {
  const targetUrl =
    project?.targetUrl || project?.url || project?.siteUrl || "";
  return {
    id: String(project.id ?? project._id),
    name: typeof project.name === "string" ? project.name : "",
    clientName:
      typeof project.clientName === "string" ? project.clientName : "",
    targetUrl: typeof targetUrl === "string" ? targetUrl.trim() : "",
    status: project.status || "active",
    accessKey: typeof project.accessKey === "string" ? project.accessKey : "",
    membership: project.membership || "owner",
    ownerEmail: typeof project.ownerEmail === "string" ? project.ownerEmail : "",
    collaboratorEmails: Array.isArray(project.collaboratorEmails)
      ? project.collaboratorEmails.filter(Boolean)
      : [],
    invitedEmails: Array.isArray(project.invitedEmails)
      ? project.invitedEmails.filter(Boolean)
      : [],
  };
}

function counterpartEmail(project) {
  if (!project) return "";
  if (project.membership === "owner") {
    return (
      project.collaboratorEmails?.[0] || project.invitedEmails?.[0] || ""
    );
  }
  return project.ownerEmail || "";
}

function normalizeName(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

const VALID_TICKET_STATUSES = ["PENDIENTE", "EN_PROCESO", "FINALIZADO"];

function normalizeTicketStatus(value) {
  const normalized =
    typeof value === "string"
      ? value.trim().toUpperCase().replace(/\s+/g, "_")
      : "";

  return VALID_TICKET_STATUSES.includes(normalized) ? normalized : "PENDIENTE";
}

function getTicketIdentityKeys(ticket) {
  return [
    ticket?._id != null ? String(ticket._id) : "",
    ticket?.id != null ? String(ticket.id) : "",
  ].filter(Boolean);
}

function ticketBelongsToProject(ticket, project) {
  if (!project) return false;
  if (ticket.projectId != null && String(ticket.projectId) !== "") {
    return String(ticket.projectId) === String(project.id);
  }
  return normalizeName(ticket.project) === normalizeName(project.name);
}

export default function Dashboard() {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState("");
  const [ticketsReload, setTicketsReload] = useState(0);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [priorityFilter, setPriorityFilter] = useState("TODAS");
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useRef(null);
  const deepLinkHandledRef = useRef(false);

  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState("");
  const [projectsReload, setProjectsReload] = useState(0);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [createView, setCreateView] = useState("create");
  const [joinNotice, setJoinNotice] = useState("");
  const [fixNotice, setFixNotice] = useState("");

  useEffect(() => {
    if (!joinNotice) return undefined;
    const timer = setTimeout(() => setJoinNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [joinNotice]);

  useEffect(() => {
    if (!fixNotice) return undefined;
    const timer = setTimeout(() => setFixNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [fixNotice]);

  useEffect(() => {
    let invite = "";
    try {
      invite = new URLSearchParams(window.location.search).get("invite") || "";
    } catch {
      invite = "";
    }
    if (!invite) return undefined;

    const timer = setTimeout(() => setJoinOpen(true), 0);
    return () => clearTimeout(timer);
  }, []);
  const [createForm, setCreateForm] = useState(EMPTY_PROJECT_FORM);
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);
  const [createResult, setCreateResult] = useState(null);

  const [session, setSession] = useState(null);
  const [sessionError, setSessionError] = useState("");
  const [sessionReload, setSessionReload] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(true);

  const mounted = useIsMounted();

  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      setSessionError("");

      try {
        const { res, data } = await fetchJsonWithTimeout("/api/auth/me", {
          cache: "no-store",
        });

        if (!active) return;

        if (res.status === 401) {
          router.replace("/inicio");
          return;
        }

        if (!res.ok || !data?.success || !data?.user) {
          throw new Error(data?.error || `API respondió ${res.status}`);
        }

        setSession(data.user);
      } catch (error) {
        if (!active) return;

        console.error("Error al cargar la sesión:", error);
        setSessionError(
          error?.name === "AbortError"
            ? "La verificación de la sesión tardó demasiado."
            : "No se pudo verificar la sesión.",
        );
      }
    };

    loadSession();
    return () => {
      active = false;
    };
  }, [router, sessionReload]);

  useEffect(() => {
    if (!profileOpen) return;
    const handlePointerDown = (event) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target)
      ) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setProfileOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!notificationsOpen) return undefined;

    const handlePointerDown = (event) => {
      const target = event.target;
      if (
        target instanceof Element &&
        (target.closest("[data-fixea-notifications]") ||
          target.closest("[data-fixea-bell]"))
      ) {
        return;
      }
      setNotificationsOpen(false);
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [notificationsOpen]);

  useEffect(() => {
    if (!session) return undefined;

    let active = true;
    let inFlight = false;

    const loadNotifications = async () => {
      if (inFlight) return;
      inFlight = true;

      try {
        const { res, data } = await fetchJsonWithTimeout("/api/notifications", {
          cache: "no-store",
        });

        if (!active || !res.ok || !data?.success) return;

        setNotifications(
          Array.isArray(data.notifications) ? data.notifications : [],
        );
        setUnreadCount(Number(data.unreadCount) || 0);
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.error("Error al cargar notificaciones:", error);
        }
      } finally {
        inFlight = false;
        if (active) setNotificationsLoading(false);
      }
    };

    loadNotifications();

    const poll = setInterval(() => {
      if (document.visibilityState === "visible") loadNotifications();
    }, 10000);

    const onFocus = () => loadNotifications();

    window.addEventListener("focus", onFocus);

    return () => {
      active = false;
      clearInterval(poll);
      window.removeEventListener("focus", onFocus);
    };
  }, [session]);

  useEffect(() => {
    if (!createOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !creating) setCreateOpen(false);
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [createOpen, creating]);

useEffect(() => {
  if (!session) return;
  let isMounted = true;
  const loadProjects = async () => {
    setProjectsLoading(true);
    setProjectsError("");
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) throw new Error(`Estado ${res.status}`);
      const data = await res.json();
      if (!isMounted || !data?.success || !Array.isArray(data.projects)) return;
      const normalized = data.projects.map(normalizeProject).filter((p) => p.id && p.name);
      setProjects(normalized);
      
      const storedId = localStorage.getItem("fixea_project_id");
      setActiveProjectId(normalized.some((p) => p.id === storedId) ? storedId : null);
    } catch (error) {
      if (isMounted) setProjectsError("No se pudieron cargar los proyectos.");
    } finally {
      if (isMounted) setProjectsLoading(false);
    }
  };
  loadProjects();
  return () => { isMounted = false; };
}, [session, projectsReload]);

  useEffect(() => {
    if (!session) return;

    let isMounted = true;
    let inFlight = false;
    let firstLoad = true;

    const loadTickets = async () => {
      if (inFlight) return;
      inFlight = true;
      if (firstLoad) setLoading(true);

      try {
        const { res, data } = await fetchJsonWithTimeout("/api/tickets?omitVideo=1", {
          cache: "no-store",
        });

        if (!res.ok || !data?.success || !Array.isArray(data.tickets)) {
          throw new Error(data?.error || `La API respondió ${res.status}`);
        }

        if (!isMounted) return;

        setTicketsError("");
        setTickets(
          data.tickets.map((ticket) => ({
            ...ticket,
            id: ticket.id ?? ticket._id?.toString?.() ?? ticket._id,
          })),
        );
      } catch (error) {
        if (!isMounted) return;
        console.error("Error al obtener tickets de la base de datos:", error);
        setTicketsError(
          error?.name === "AbortError"
            ? "La carga de tickets tardó demasiado."
            : "No se pudieron cargar los tickets.",
        );
      } finally {
        inFlight = false;
        firstLoad = false;
        if (isMounted) setLoading(false);
      }
    };

    loadTickets();

    const onChanged = () => loadTickets();
    const onStorage = (event) => {
      if (event.key === "fixea_tickets_rev") loadTickets();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") loadTickets();
    };

    window.addEventListener("fixea:tickets-changed", onChanged);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onChanged);
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") loadTickets();
    }, 4000);

    return () => {
      isMounted = false;
      window.removeEventListener("fixea:tickets-changed", onChanged);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onChanged);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(poll);
    };
  }, [session, ticketsReload]);

  useEffect(() => {
    if (deepLinkHandledRef.current || !session || tickets.length === 0) return;

    let ticketId = "";
    try {
      ticketId = new URLSearchParams(window.location.search).get("ticket") || "";
    } catch {
      ticketId = "";
    }
    if (!ticketId) return;

    const found = tickets.find(
      (ticket) =>
        String(ticket._id ?? "") === ticketId ||
        String(ticket.id ?? "") === ticketId,
    );

    if (!found) return;

    deepLinkHandledRef.current = true;

    queueMicrotask(() => {
      setSelectedTicket(found);
      setIsModalOpen(true);
    });

    try {
      const params = new URLSearchParams(window.location.search);
      params.delete("ticket");
      const query = params.toString();
      router.replace(query ? `/?${query}` : "/", { scroll: false });
    } catch {
      // Ignorar errores de history.
    }
  }, [tickets, session, router]);

  const unassignedTickets = useMemo(() => {
    return tickets.filter(
      (t) => !projects.some((p) => ticketBelongsToProject(t, p)),
    );
  }, [tickets, projects]);

  const projectOptions = useMemo(() => {
    return unassignedTickets.length > 0
      ? [...projects, UNASSIGNED_PROJECT]
      : projects;
  }, [projects, unassignedTickets.length]);

  const resolvedProject = useMemo(() => {
    return (
      projectOptions.find((p) => p.id === activeProjectId) ??
      projectOptions[0] ??
      null
    );
  }, [projectOptions, activeProjectId]);

  useEffect(() => {
    if (projectsLoading || projectsError) return;
    persistProjectEnvironment(projects, resolvedProject);
  }, [projects, resolvedProject, projectsLoading, projectsError]);

  const projectCounts = useMemo(() => {
    const counts = projects.reduce((acc, p) => {
      acc[p.id] = tickets.filter((t) => ticketBelongsToProject(t, p)).length;
      return acc;
    }, {});
    if (unassignedTickets.length > 0)
      counts[UNASSIGNED_PROJECT.id] = unassignedTickets.length;
    return counts;
  }, [projects, tickets, unassignedTickets.length]);

  const sidebarProjects = useMemo(() => {
    const list = projects.map((p) => ({
      id: p.id,
      name: p.name,
      count: projectCounts[p.id] || 0,
    }));
    if (unassignedTickets.length > 0) {
      list.push({
        id: UNASSIGNED_PROJECT.id,
        name: UNASSIGNED_PROJECT.name,
        count: unassignedTickets.length,
      });
    }
    return list;
  }, [projects, projectCounts, unassignedTickets.length]);

  const openTicket = (ticket) => {
    setSelectedTicket(ticket);
    setIsModalOpen(true);
  };

  const handleUpdateEstado = async (ticketId, newStatus) => {
    if (!ticketId || !newStatus) return;

    const previousStatus = tickets.find(
      (ticket) => ticket.id === ticketId,
    )?.status;

    setTickets((prev) =>
      prev.map((ticket) =>
        ticket.id === ticketId ? { ...ticket, status: newStatus } : ticket,
      ),
    );
    setSelectedTicket((prev) =>
      prev && prev.id === ticketId ? { ...prev, status: newStatus } : prev,
    );

    try {
      const { res, data } = await fetchJsonWithTimeout(
        `/api/tickets/${encodeURIComponent(ticketId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: newStatus }),
        },
      );

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "No se pudo actualizar el ticket");
      }

      if (data.ticket) {
        handleTicketUpdated(ticketId, data.ticket);
      }
    } catch (error) {
      console.error("Error al actualizar el estado del ticket:", error);
      setTicketsError(
        error?.message || "No se pudo actualizar el estado del ticket",
      );

      if (previousStatus) {
        setTickets((prev) =>
          prev.map((ticket) =>
            ticket.id === ticketId
              ? { ...ticket, status: previousStatus }
              : ticket,
          ),
        );
        setSelectedTicket((prev) =>
          prev && prev.id === ticketId
            ? { ...prev, status: previousStatus }
            : prev,
        );
      }
    }
  };

  const handleTicketUpdated = (ticketId, updatedTicket) => {
    if (!ticketId || !updatedTicket) return;

    setTickets((prev) =>
      prev.map((ticket) =>
        String(ticket.id) === String(ticketId)
          ? { ...ticket, ...updatedTicket, id: ticket.id }
          : ticket,
      ),
    );
    setSelectedTicket((prev) =>
      prev && String(prev.id) === String(ticketId)
        ? { ...prev, ...updatedTicket, id: prev.id }
        : prev,
    );
  };

  const markNotificationsRead = async (ids, all = false) => {
    const targetIds = (Array.isArray(ids) ? ids : []).map(String);
    if (!all && targetIds.length === 0) return;

    const targetSet = new Set(targetIds);
    const newlyRead = notifications.filter(
      (notification) =>
        !notification.read &&
        (all || targetSet.has(String(notification.id))),
    ).length;

    setNotifications((prev) =>
      prev.map((notification) =>
        all || targetSet.has(String(notification.id))
          ? { ...notification, read: true }
          : notification,
      ),
    );
    setUnreadCount((prev) => Math.max(0, prev - newlyRead));

    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(all ? { all: true } : { ids: targetIds }),
      });
    } catch (error) {
      console.error("No se pudieron marcar las notificaciones:", error);
    }
  };

  const handleSelectNotification = async (notification) => {
    if (!notification) return;

    setNotificationsOpen(false);

    if (!notification.read) {
      markNotificationsRead([notification.id]);
    }

    if (notification.projectId) {
      setActiveProjectId(notification.projectId);
    }

    const matches = (ticket) => {
      const remoteId = String(notification.ticketId || "");
      const localId =
        notification.ticketLocalId != null
          ? String(notification.ticketLocalId)
          : "";

      return (
        (remoteId &&
          (String(ticket._id ?? "") === remoteId ||
            String(ticket.id ?? "") === remoteId)) ||
        (localId && String(ticket.id ?? "") === localId)
      );
    };

    let target = tickets.find(matches);

    if (!target && notification.projectId) {
      try {
        const { res, data } = await fetchJsonWithTimeout(
          `/api/tickets?projectId=${encodeURIComponent(notification.projectId)}`,
          { cache: "no-store" },
        );

        if (res.ok && data?.success && Array.isArray(data.tickets)) {
          const list = data.tickets.map((ticket) => ({
            ...ticket,
            id: ticket.id ?? ticket._id?.toString?.() ?? ticket._id,
          }));

          setTickets((prev) => {
            const byId = new Map(
              prev.map((ticket) => [String(ticket.id), ticket]),
            );
            list.forEach((ticket) => byId.set(String(ticket.id), ticket));
            return [...byId.values()];
          });

          target = list.find(matches);
        }
      } catch (error) {
        console.error("No se pudo abrir el ticket notificado:", error);
      }
    }

    if (target) openTicket(target);
  };

  const openCreateProject = () => {
    setCreateForm(EMPTY_PROJECT_FORM);
    setCreateError("");
    setCreateResult(null);
    setCreateView("create");
    setCreateOpen(true);
  };

  const closeCreateFlow = () => {
    if (creating) return;
    setCreateOpen(false);
    setCreateView("create");
    setCreateResult(null);
    setCreateForm(EMPTY_PROJECT_FORM);
    setCreateError("");
  };

  const handleProjectJoined = (project, { alreadyMember } = {}) => {
    const id = String(project?.id ?? "");
    try {
      if (id) window.localStorage.setItem("fixea_project_id", id);
    } catch {
    }
    if (id && project?.name) {
      const joined = normalizeProject({ membership: "collaborator", ...project, id });
      setProjects((prev) =>
        prev.some((item) => item.id === id) ? prev : [...prev, joined],
      );
    }
    if (id) setActiveProjectId(id);
    setJoinOpen(false);
    setCreateOpen(false);
    setCreateView("create");
    setJoinNotice(
      alreadyMember
        ? `Ya formabas parte de "${project.name}".`
        : `Te uniste a "${project.name}".`,
    );
    setProjectsReload((value) => value + 1);

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has("invite")) {
        params.delete("invite");
        const query = params.toString();
        router.replace(query ? `/?${query}` : "/", { scroll: false });
      }
    } catch {
    }
  };

  const handleCreateProject = async (event) => {
    event.preventDefault();

    if (creating) return;

    const name = createForm.name.trim();

    if (!name) {
      setCreateError("El nombre del proyecto es obligatorio");
      return;
    }

    const targetUrlResult = validateTargetUrl(createForm.targetUrl);

    if (targetUrlResult.error) {
      setCreateError(targetUrlResult.error);
      return;
    }

    const targetUrl = targetUrlResult.value;
    const inviteEmail = createForm.inviteEmail.trim();

    setCreating(true);
    setCreateError("");

    try {
      const { res, data } = await fetchJsonWithTimeout("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          targetUrl,
          status: "active",
        }),
      });

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "No se pudo crear el proyecto");
      }

      const project = normalizeProject(data.project);
      const nextProjects = [project, ...projects];

      await syncExtensionEnvironment(nextProjects, project);

      setProjects(nextProjects);
      setActiveProjectId(project.id);
      setProjectsError("");
      setProjectsReload((value) => value + 1);
      setCreateError("");
      setCreateForm(EMPTY_PROJECT_FORM);

      if (inviteEmail) {
        const invite = await requestProjectInvite(project.id, inviteEmail);
        setCreateResult({ projectName: project.name, ...invite });
        return;
      }

      setCreateOpen(false);
    } catch (error) {
      setCreateError(error.message || "No se pudo crear el proyecto");
    } finally {
      setCreating(false);
    }
  };

  const handleLogOut = async () => {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError("");

    try {
      const { res } = await fetchJsonWithTimeout(
        "/api/auth/logout",
        { method: "POST" },
        8000,
      );

      if (!res.ok) {
        throw new Error(`La API respondió ${res.status}`);
      }

      await syncExtensionEnvironment([], null);

      router.replace("/login");
      router.refresh();
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
      setLogoutError("No se pudo cerrar sesión. Intentá de nuevo.");
    } finally {
      setLoggingOut(false);
    }
  };

  const visibleTickets = useMemo(() => {
    return tickets.filter((ticket) => {
      if (ticket.deleted || ticket.isDeleted) return false;
      const matchesProject = resolvedProject?.isUnassigned
        ? !projects.some((p) => ticketBelongsToProject(ticket, p))
        : ticketBelongsToProject(ticket, resolvedProject);
      if (!matchesProject) return false;
      if (priorityFilter !== "TODAS" && ticket.priority !== priorityFilter)
        return false;
      return true;
    });
  }, [tickets, projects, resolvedProject, priorityFilter]);

  const columns = useMemo(() => {
    const grouped = { PENDIENTE: [], EN_PROCESO: [], FINALIZADO: [] };
    const seen = new Set();

    for (const ticket of visibleTickets) {
      const identityKeys = getTicketIdentityKeys(ticket);
      if (identityKeys.some((key) => seen.has(key))) continue;
      identityKeys.forEach((key) => seen.add(key));

      grouped[normalizeTicketStatus(ticket.status)].push(ticket);
    }

    return [
      {
        key: "PENDIENTE",
        title: "PENDIENTE",
        tickets: grouped.PENDIENTE,
        emptyMessage: "¡Todo al día! No tenés bugs pendientes.",
        sectionClass: "opacity-100",
        headerClass: "opacity-100 text-white",
        cardClass:
          "opacity-100 border-[#00E5FF]/60 shadow-[0_0_18px_rgba(0,229,255,0.22)] hover:shadow-[0_0_26px_rgba(0,229,255,0.35)] transition-all duration-200",
        headerGlow:
          "shadow-[0_0_26px_rgba(0,229,255,0.24),0_0_46px_rgba(255,0,127,0.12)]",
      },
      {
        key: "EN_PROCESO",
        title: "EN PROCESO",
        tickets: grouped.EN_PROCESO,
        emptyMessage: "No hay tareas en proceso.",
        sectionClass:
          "opacity-75 transition-opacity duration-200 hover:opacity-100",
        headerClass: "opacity-75 text-white/80",
        cardClass:
          "border-[#3A3B45] transition-opacity duration-200 hover:opacity-100",
        headerGlow: "shadow-[0_0_20px_rgba(0,229,255,0.18)]",
      },
      {
        key: "FINALIZADO",
        title: "FINALIZADO",
        tickets: grouped.FINALIZADO,
        emptyMessage: "No hay tickets finalizados.",
        sectionClass:
          "opacity-45 saturate-50 transition-all duration-200 hover:opacity-100 hover:saturate-100",
        headerClass: "text-[#F4F4F6]",
        cardClass:
          "border-[#00FF66]/20 transition-all duration-200 hover:opacity-100 hover:saturate-100",
        headerGlow: "shadow-[0_0_20px_rgba(0,255,102,0.18)]",
      },
    ];
  }, [visibleTickets]);

  if (!mounted) return <FixeaLoader fullScreen label="Cargando" />;

  if (!session) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[var(--Negro-fondo-1,#0B0C10)] px-4 text-white">
        <div className="w-full max-w-sm rounded-2xl border border-[#00E5FF]/30 bg-[#1F2029] p-6 text-center shadow-[0_0_30px_rgba(0,229,255,0.12)]">
          {sessionError ? (
            <>
              <p className="text-sm font-bold text-[#FF003C]">
                No pudimos verificar tu sesión
              </p>
              <p className="mt-1 text-xs text-slate-400">{sessionError}</p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSessionReload((value) => value + 1)}
                  className="cursor-pointer rounded-xl border border-[#00E5FF]/60 bg-[#1F2029] px-4 py-2 text-xs font-bold text-[#00E5FF] transition-colors hover:border-[#00E5FF] hover:text-white"
                >
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={() => router.replace("/inicio")}
                  className="cursor-pointer rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
                >
                  Ir al inicio
                </button>
              </div>
            </>
          ) : (
            <FixeaLoader size={36} label="Verificando sesión…" className="justify-center" />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen w-full overflow-x-hidden bg-[var(--Negro-fondo-1,#0B0C10)] text-white font-sans">
      <Sidebar
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        activeProject={resolvedProject?.id ?? null}
        setActiveProject={setActiveProjectId}
        projects={sidebarProjects}
        onCreateProject={openCreateProject}
        user={session}
        onLogOut={handleLogOut}
        loggingOut={loggingOut}
        logoutError={logoutError}
        notifications={notifications}
        unreadCount={unreadCount}
        notificationsOpen={notificationsOpen}
        setNotificationsOpen={setNotificationsOpen}
        notificationsLoading={notificationsLoading}
        onMarkAllRead={() => markNotificationsRead([], true)}
        onSelectNotification={handleSelectNotification}
      />

      <main
        className={`min-w-0 flex-1 overflow-x-hidden pb-6 pt-5 transition-all duration-300 ${
          sidebarOpen ? "ml-64 px-5 sm:px-8" : "ml-0 pl-5 pr-5 sm:pr-8"
        }`}
      >
        {fixNotice && (
          <div
            role="status"
            className="fixed left-1/2 top-5 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-[#00FF66]/45 bg-[#161822]/95 px-4 py-2.5 text-xs font-semibold text-[#F1F5F9] shadow-[0_18px_40px_rgba(0,0,0,0.65)] backdrop-blur"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#00FF66]/15 text-[#00FF66]">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
            <span>{fixNotice}</span>
          </div>
        )}

        {/* HEADER */}
        <header
          className={`mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between ${
            sidebarOpen ? "" : "pt-12 sm:pl-[212px] sm:pt-0"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {projectOptions.length > 0 ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <ProjectDropdown
                  options={projectOptions}
                  value={resolvedProject?.id ?? ""}
                  onChange={(id) => setActiveProjectId(id || null)}
                />
                {resolvedProject && !resolvedProject.isUnassigned && (
                  <span
                    className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-[#2A2C38] bg-[#161822] px-3 py-1.5 text-xs"
                    title="Cuenta del cliente vinculada a este proyecto"
                  >
                    <Mail
                      size={13}
                      aria-hidden="true"
                      className="shrink-0 text-[#FF007F] drop-shadow-[0_0_6px_rgba(255,0,127,0.6)]"
                    />
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Cliente
                    </span>
                    {counterpartEmail(resolvedProject) ? (
                      <span className="whitespace-nowrap text-[#F4F4F6]">
                        {counterpartEmail(resolvedProject)}
                      </span>
                    ) : (
                      <span className="whitespace-nowrap text-slate-500">
                        Sin cliente vinculado
                      </span>
                    )}
                  </span>
                )}
              </div>
            ) : (
              <span className="rounded-xl border border-[#2A2C38] bg-[#161822] px-3 py-2 text-sm font-bold text-slate-500">
                Sin proyectos
              </span>
            )}

            {session?.isAdmin && (
              <Link
                href="/admin"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#7000FF]/50 bg-[#7000FF]/10 px-3 py-1.5 text-xs font-bold text-[#C4B5FD] transition-colors hover:border-[#7000FF] hover:text-white"
                title="Abrir panel de administración"
              >
                <ShieldCheck size={13} aria-hidden="true" />
                Admin
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {PRIORITY_FILTERS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setPriorityFilter(option.value)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                  priorityFilter === option.value
                    ? "border-[#00E5FF] bg-[#00E5FF]/15 text-white shadow-[0_0_14px_rgba(0,229,255,0.25)]"
                    : "border-slate-700 bg-[#1F2029] text-slate-400 hover:border-slate-500 hover:text-white"
                }`}
              >
                {option.dot && (
                  <span className={`h-2 w-2 rounded-full ${option.dot}`} />
                )}
                {option.label}
              </button>
            ))}
          </div>
        </header>

        {joinNotice && (
          <p
            role="status"
            className="-mt-4 mb-6 rounded-xl border border-[#00FF66]/40 bg-[#00FF66]/10 px-4 py-2 text-xs font-bold text-[#7CFFB2]"
          >
            {joinNotice}
          </p>
        )}

        {/* TABLERO KANBAN */}
        {projectsLoading && projects.length === 0 ? (
          <div className="mx-auto mt-10 flex max-w-2xl justify-center rounded-2xl border border-slate-800 bg-[#1F2029] px-6 py-10">
            <FixeaLoader size={32} label="Cargando proyectos…" />
          </div>
        ) : projects.length === 0 ? (
          <WelcomeState
            error={projectsError}
            onCreate={openCreateProject}
            onRetry={() => setProjectsReload((value) => value + 1)}
            onJoin={() => setJoinOpen(true)}
          />
        ) : (
          <div className="space-y-9">
            {ticketsError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FF007F]/50 bg-[#FF007F]/10 px-4 py-3 text-sm font-semibold text-[#FF8FC7]"
              >
                <span>{ticketsError}</span>
                <button
                  type="button"
                  onClick={() => setTicketsReload((value) => value + 1)}
                  className="cursor-pointer rounded-lg border border-[#FF007F]/60 px-3 py-1 text-xs font-bold text-white hover:border-[#FF007F]"
                >
                  Reintentar
                </button>
              </div>
            )}
            {loading && tickets.length === 0 && !ticketsError && (
              <div className="flex justify-center py-2">
                <FixeaLoader size={22} label="Cargando tickets…" />
              </div>
            )}
            {columns.map((column) => (
              <section key={column.key} className={column.sectionClass}>
                <div
                  className={`rounded-2xl bg-[linear-gradient(90deg,#00E5FF,#7000FF,#FF007F)] p-[1.5px] ${column.headerGlow}`}
                >
                  <div className="flex h-14 items-center rounded-[14px] bg-[#0B0C10] px-5">
                    <h2
                      className={`text-base font-black uppercase tracking-[0.08em] sm:text-lg ${column.headerClass}`}
                    >
                      {column.title}
                    </h2>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 pb-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                  {column.tickets.length === 0 ? (
                    <EmptyState message={column.emptyMessage} />
                  ) : (
                    column.tickets.map((ticket, index) => (
                      <TicketCard
                        key={ticket.id || index}
                        ticket={ticket}
                        className={column.cardClass}
                        onClick={() => openTicket(ticket)}
                      />
                    ))
                  )}
                </div>
              </section>
            ))}
          </div>
        )}

        {joinOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ingresar código de invitación"
            onClick={() => setJoinOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0C10]/80 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[linear-gradient(135deg,#00E5FF_0%,#7000FF_50%,#FF007F_100%)] p-[1.5px] shadow-[0_0_40px_rgba(112,0,255,0.3)]"
            >
              <div className="rounded-[15px] bg-[#1F2029] p-6">
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-black text-white">
                      Ingresar código de invitación
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      Pegá el código FXI-… que te llegó por mail para unirte al
                      proyecto.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setJoinOpen(false)}
                    aria-label="Cerrar"
                    className="cursor-pointer rounded-lg p-1 text-slate-400 transition-colors hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <JoinProjectForm onJoined={handleProjectJoined} autoFocus compact />
              </div>
            </div>
          </div>
        )}

        {createOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={createView === "join" ? "Unirse a un proyecto" : "Nuevo proyecto"}
            onClick={closeCreateFlow}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0C10]/80 p-4 backdrop-blur-sm"
          >
            {createView === "join" ? (
              <div
                onClick={(event) => event.stopPropagation()}
                className="w-full max-w-md rounded-2xl border border-[#00E5FF]/40 bg-[#1F2029] p-6 shadow-[0_0_40px_rgba(0,229,255,0.18)]"
              >
                <div className="mb-5 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-black text-white">
                      Unirse a un proyecto
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Pegá el código que te llegó por mail.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeCreateFlow}
                    aria-label="Cerrar"
                    className="cursor-pointer text-slate-400 transition-colors hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <JoinProjectForm
                  onJoined={handleProjectJoined}
                  autoFocus
                  compact
                  submitLabel="Unirse"
                />
                <button
                  type="button"
                  onClick={() => setCreateView("create")}
                  className="mt-4 block cursor-pointer text-xs text-slate-400 underline transition-colors hover:text-[#00E5FF]"
                >
                  ← Volver
                </button>
              </div>
            ) : (
            <form
              onSubmit={handleCreateProject}
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-[#00E5FF]/40 bg-[#1F2029] p-6 shadow-[0_0_40px_rgba(0,229,255,0.18)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-black text-white">
                    Nuevo proyecto
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Creá el proyecto y, si querés, enviá el código de invitación
                    al cliente por mail.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                  aria-label="Cerrar"
                  className="cursor-pointer text-slate-400 transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {createResult ? (
                <InviteCodeResult
                  projectName={createResult.projectName}
                  email={createResult.email}
                  code={createResult.code}
                  emailSent={createResult.emailSent}
                  warning={createResult.warning}
                  onClose={closeCreateFlow}
                />
              ) : (
                <>
                  <label className="mt-5 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Título del proyecto *
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={createForm.name}
                      onChange={(event) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          name: event.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-[#1F2029] px-3 py-2 text-sm text-white focus:border-[#00E5FF] focus:outline-none"
                    />
                  </label>

                  <label className="mt-4 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    URL del proyecto
                    <input
                      type="text"
                      inputMode="url"
                      placeholder="https://mi-app.vercel.app o localhost:3000"
                      value={createForm.targetUrl}
                      onChange={(event) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          targetUrl: event.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-[#1F2029] px-3 py-2 text-sm text-white focus:border-[#00E5FF] focus:outline-none"
                    />
                    <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-slate-500">
                      Opcional. Acepta localhost en cualquier puerto y dominios
                      públicos. Si omitís el protocolo, se agrega
                      automáticamente.
                    </span>
                  </label>

                  <label className="mt-4 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Email del cliente
                    <input
                      type="email"
                      autoComplete="email"
                      placeholder="cliente@empresa.com"
                      maxLength={254}
                      value={createForm.inviteEmail}
                      onChange={(event) =>
                        setCreateForm((prev) => ({
                          ...prev,
                          inviteEmail: event.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-[#1F2029] px-3 py-2 text-sm text-white focus:border-[#00E5FF] focus:outline-none"
                    />
                    <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-slate-500">
                      Opcional. Le enviamos el código de invitación por mail al
                      crear el proyecto.
                    </span>
                  </label>

                  {createError && (
                    <p className="mt-3 text-xs font-semibold text-[#FF003C]">
                      {createError}
                    </p>
                  )}

                  <div className="mt-6 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(false)}
                      disabled={creating}
                      className="cursor-pointer rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={creating}
                      className="cursor-pointer rounded-xl border border-[#00E5FF]/60 bg-[#1F2029] px-4 py-2 text-xs font-bold text-[#00E5FF] transition-colors hover:border-[#00E5FF] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {creating ? (
                        <span className="inline-flex items-center gap-2">
                          <FixeaLoader size={14} />
                          Creando…
                        </span>
                      ) : (
                        "Aceptar / Crear proyecto"
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCreateView("join")}
                    disabled={creating}
                    className="mx-auto mt-4 block cursor-pointer text-xs text-slate-400 underline transition-colors hover:text-[#00E5FF] disabled:cursor-not-allowed"
                  >
                    ¿Recibiste un código de invitación? Ingresalo acá
                  </button>
                </>
              )}
            </form>
            )}
          </div>
        )}

        <TicketModal
          isOpen={isModalOpen}
          ticket={selectedTicket}
          updateEstado={handleUpdateEstado}
          onTicketUpdated={handleTicketUpdated}
          onSolutionSent={() =>
            setFixNotice(
              "Corrección enviada. Se notificó al cliente para su revisión.",
            )
          }
          onClose={() => setIsModalOpen(false)}
        />
      </main>
    </div>
  );
}
