'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import FixeaBolt from './FixeaBolt';
import {
  Circle,
  BarChart2,
  History,
  FileSpreadsheet,
  FileText,
  Contrast,
  Headphones,
  User,
  MoreHorizontal,
  Bell,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { formatRelativeTime } from '@/lib/formatDate';

const NEON_BUTTON =
  'cursor-pointer text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.9)] transition-transform hover:scale-110';

function Logo() {
  return (
    <Image
      src="/Logo.png"
      alt="Fixea"
      width={112}
      height={30}
      priority
      style={{ width: 'auto', height: 'auto' }}
    />
  );
}

export default function Sidebar({
  isOpen = true,
  setIsOpen,
  projects = [],
  activeProject = null,
  setActiveProject,
  onCreateProject,
  user,
  theme,
  onToggleTheme,
  onLogOut,
  loggingOut = false,
  logoutError = '',
  notifications = [],
  unreadCount = 0,
  notificationsOpen = false,
  setNotificationsOpen,
  notificationsLoading = false,
  onMarkAllRead,
  onSelectNotification,
}) {
  const pathname = usePathname();

  const badge = unreadCount > 9 ? '9+' : String(unreadCount);

  // El backend ya compara ADMIN_EMAIL (trim + lower) en /api/auth/me y expone
  // `isAdmin`. Aceptamos también role admin por compatibilidad.
  const isAdmin = Boolean(user?.isAdmin || user?.role === 'admin');

  const bellButton = (
    <button
      type="button"
      data-fixea-bell
      onClick={() => setNotificationsOpen && setNotificationsOpen(!notificationsOpen)}
      aria-label={
        unreadCount > 0
          ? `Notificaciones (${unreadCount} sin leer)`
          : 'Notificaciones'
      }
      aria-expanded={notificationsOpen}
      title="Notificaciones"
      className="relative cursor-pointer text-gray-400 transition-colors hover:text-white"
    >
      <Bell size={16} />
      {unreadCount > 0 && (
        <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF007F] px-1 text-[9px] font-bold leading-none text-white shadow-[0_0_10px_rgba(255,0,127,0.55)]">
          {badge}
        </span>
      )}
    </button>
  );

  const panel = notificationsOpen ? (
    <NotificationsPanel
      notifications={notifications}
      unreadCount={unreadCount}
      loading={notificationsLoading}
      onMarkAllRead={onMarkAllRead}
      onSelectNotification={onSelectNotification}
    />
  ) : null;

  if (!isOpen) {
    return (
      <>
        <div className="fixed left-4 top-4 z-40 flex items-center gap-3 select-none">
          <Link href="/" aria-label="Ir al inicio" className="flex items-center">
            <Logo />
          </Link>
          {bellButton}
          {isAdmin && (
            <Link
              href="/admin"
              aria-label="Abrir panel de administración"
              title="Panel Admin"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[#7000FF]/50 bg-[#7000FF]/15 text-[#C4B5FD] transition-colors hover:border-[#7000FF] hover:text-white"
            >
              <ShieldCheck size={15} aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setIsOpen && setIsOpen(true)}
            aria-label="Abrir barra lateral"
            title="Abrir barra lateral"
            className={NEON_BUTTON}
          >
            <PanelLeftOpen size={18} aria-hidden="true" />
          </button>
        </div>
        {panel}
      </>
    );
  }

  // EXPANDIDA
  return (
    <>
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-64 select-none flex-col justify-between overflow-hidden border-r border-[#F1F5F9] bg-[#0F1015] p-3 text-white">
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* HEADER */}
        <div className="flex items-center justify-between px-1">
          <Link href="/" aria-label="Ir al inicio" className="flex items-center">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            {bellButton}
            <button
              type="button"
              onClick={() => setIsOpen && setIsOpen(false)}
              aria-label="Colapsar barra lateral"
              title="Colapsar barra lateral"
              className={NEON_BUTTON}
            >
              <PanelLeftClose size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* PROYECTOS */}
        <div className="flex min-h-0 flex-col gap-1">
          <div className="flex items-center justify-between px-2 py-1 text-xs font-medium text-gray-400">
            <span>Proyectos</span>
            <button
              type="button"
              onClick={onCreateProject}
              aria-label="Crear proyecto"
              className="cursor-pointer text-base hover:text-white"
            >
              +
            </button>
          </div>
          <div className="flex flex-col gap-0.5">
            {projects.map((project) => {
              const isActive = project.id === activeProject;

              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => setActiveProject && setActiveProject(project.id)}
                  className={`flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-sm transition-all ${
                    isActive
                      ? 'bg-[#1E1F28] font-medium text-white'
                      : 'text-gray-400 hover:bg-[#15161D] hover:text-gray-200'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <Circle
                      size={14}
                      className={
                        isActive ? 'fill-[#00E5FF]/20 text-[#00E5FF]' : 'text-gray-500'
                      }
                    />
                    <span className="truncate">{project.name}</span>
                  </div>
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-gray-700/50 bg-[#1E1F28] font-mono text-[11px] text-gray-300">
                    {project.count ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ESTADÍSTICAS */}
        <div className="flex flex-col gap-1 border-t border-gray-800/60 pt-2">
          <span className="px-2 py-1 text-xs font-medium text-gray-400">
            Estadísticas
          </span>
          <NavEntry href="/rendimiento" active={pathname === '/rendimiento'} icon={<BarChart2 size={16} />} label="Rendimiento" />
          <NavEntry href="/tiempo" active={pathname === '/tiempo'} icon={<History size={16} />} label="Tiempo" />
          <NavEntry href="/reportes" active={pathname === '/reportes'} icon={<FileSpreadsheet size={16} />} label="Reportes" />
        </div>
      </div>

      {/* FOOTER */}
      <div className="flex flex-col gap-2 border-t border-gray-800/60 pt-2">
        <NavEntry href="/documentacion" active={pathname === '/documentacion'} icon={<FileText size={16} />} label="Documentación" />
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm text-gray-400 transition-all hover:bg-[#15161D] hover:text-gray-200"
          >
            <Contrast size={16} />
            <span>Cambiar tema: {theme === 'light' ? 'Oscuro' : 'Claro'}</span>
          </button>
        )}
        {isAdmin && (
          <Link
            href="/admin"
            aria-label="Abrir panel de administración"
            title="Panel Admin"
            className={`flex items-center gap-2.5 rounded-lg border px-2 py-1.5 text-sm font-semibold transition-all ${
              pathname === '/admin'
                ? 'border-[#7000FF] bg-[#7000FF]/20 text-white'
                : 'border-[#7000FF]/40 bg-[#7000FF]/10 text-[#C4B5FD] hover:border-[#7000FF] hover:text-white'
            }`}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Panel Admin</span>
          </Link>
        )}
        <NavEntry href="/soporte" active={pathname === '/soporte'} icon={<Headphones size={16} />} label="Soporte" />

        <div className="my-1">
          <Link
            href="/planes"
            aria-label="Ver planes de FIXEA"
            title="Ver planes de FIXEA"
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/55 bg-[#161822] px-3 py-2 text-xs text-[#F4F4F6] shadow-[0_4px_16px_rgba(0,0,0,0.45)] transition-colors hover:border-white/85"
          >
            <FixeaBolt className="h-4 w-4" gradientId="fixea-bolt-sidebar" />
            <span>
              {user?.plan === "pro" ? (
                <>
                  Plan{" "}
                  <span className="font-medium italic text-[#F4F4F6]">
                    FIXEA PRO
                  </span>{" "}
                  activo
                </>
              ) : (
                <>
                  Plan Gratuito o{" "}
                  <span className="font-medium italic text-[#F4F4F6]">
                    FIXEA PRO
                  </span>
                </>
              )}
            </span>
          </Link>
        </div>

        <div className="rounded-2xl bg-gradient-to-b from-[#00E5FF] via-[#7000FF] to-[#FF007F] p-[1px] shadow-[0_0_16px_rgba(112,0,255,0.18)]">
        <div className="flex items-center justify-between gap-2 rounded-[15px] bg-[#0D0E14] p-2">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F4F4F6] text-[#0D0E14]">
              <User size={16} />
            </div>
            <div className="flex flex-col truncate">
              <span className="truncate text-xs font-semibold leading-tight text-[#F4F4F6]">
                {user?.name || user?.email || ''}
              </span>
              <span className="truncate text-[10px] text-slate-400">
                {user?.email || ''}
              </span>
            </div>
          </div>

          {onLogOut ? (
            <button
              type="button"
              onClick={onLogOut}
              disabled={loggingOut}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="cursor-pointer text-gray-400 transition-colors hover:text-[#FF003C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LogOut size={16} />
            </button>
          ) : (
            <MoreHorizontal size={16} className="ml-1 shrink-0 cursor-pointer text-gray-400 hover:text-white" />
          )}
        </div>
        </div>

        {logoutError && (
          <p role="alert" className="px-1 text-[10px] font-semibold text-[#FF003C]">
            {logoutError}
          </p>
        )}
      </div>
    </aside>
    {panel}
    </>
  );
}

function NotificationsPanel({
  notifications = [],
  unreadCount = 0,
  loading = false,
  onMarkAllRead,
  onSelectNotification,
}) {
  return (
    <div
      data-fixea-notifications
      className="fixed left-3 top-16 z-[60] w-[320px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl bg-gradient-to-b from-[#00E5FF] via-[#7000FF] to-[#FF007F] p-[1px] shadow-[0_18px_50px_rgba(0,0,0,0.65)]"
    >
      <div className="rounded-[15px] bg-[#0F1015]">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell size={14} className="text-[#00E5FF]" />
            <span className="text-sm font-semibold text-white">Notificaciones</span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[#00E5FF]/15 px-2 py-0.5 text-[10px] font-bold text-[#00E5FF]">
                {unreadCount}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onMarkAllRead}
            disabled={unreadCount === 0}
            className="cursor-pointer text-[10px] font-semibold text-[#00E5FF] transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Marcar como leídas
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto">
          {loading && notifications.length === 0 && (
            <p className="px-4 py-6 text-center text-[11px] text-slate-500">
              Cargando notificaciones…
            </p>
          )}

          {!loading && notifications.length === 0 && (
            <p className="px-4 py-8 text-center text-[11px] text-slate-500">
              Sin notificaciones por ahora.
            </p>
          )}

          {notifications.map((notification) => {
            const reopened =
              notification.type === 'ticket_reopened' ||
              notification.type === 'ticket_feedback';
            return (
              <button
                key={notification.id}
                type="button"
                onClick={() => onSelectNotification && onSelectNotification(notification)}
                className={`flex w-full items-start gap-3 border-b border-white/[0.04] px-4 py-3 text-left transition-colors hover:bg-white/[0.04] ${
                  notification.read ? '' : 'bg-[#00E5FF]/[0.04]'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                    reopened
                      ? 'border-[#FF007F]/40 bg-[#FF007F]/10 text-[#FF007F]'
                      : 'border-[#00E5FF]/40 bg-[#00E5FF]/10 text-[#00E5FF]'
                  }`}
                >
                  {reopened ? <AlertTriangle size={13} /> : <Bell size={13} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-xs font-semibold text-white">
                      {notification.title}
                    </span>
                    {!notification.read && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#00E5FF]" />
                    )}
                  </span>
                  <span className="mt-0.5 block line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                    {notification.message}
                  </span>
                  <span className="mt-1 block text-[10px] text-slate-500">
                    {formatRelativeTime(notification.createdAt)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function NavEntry({ href, active, icon, label }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-all ${
        active
          ? 'bg-[#1E1F28] font-medium text-white'
          : 'text-gray-400 hover:bg-[#15161D] hover:text-gray-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </Link>
  );
}