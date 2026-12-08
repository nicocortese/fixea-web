"use client";

import { ChevronDown, Clock, Video } from "lucide-react";
import { formatDateTime } from "@/lib/formatDate";
import IdeaGlowIcon, { quoteComment } from "./IdeaGlowIcon";

const PRIORITY_CONFIG = {
  Alta: {
    text: "#FF003C",
    dotBg: "#FF003C",
    glow: "0 0 10px #FF003C",
  },
  Media: {
    text: "#FFEA00",
    dotBg: "#FFEA00",
    glow: "0 0 10px #FFEA00",
  },
  Baja: {
    text: "#00FF66",
    dotBg: "#00FF66",
    glow: "0 0 10px #00FF66",
  },
};

export default function TicketCard({ ticket, onClick, className = "" }) {
  const title = ticket?.title?.trim() || "Sin descripción";
  const author = ticket?.author?.trim() || "Cliente";
  const priority = ticket?.priority || "Baja";
  const initial = author.charAt(0).toUpperCase();
  const screenshot =
    ticket?.screenshotUrl || ticket?.screenshot || ticket?.imageUrl || null;
  const projectInitial = (ticket?.project || "F").charAt(0).toUpperCase();
  // `hasVideo` lo calcula el servidor según la grabación realmente guardada;
  // `type === "video"` sin grabación (`videoMissing`) no debe prometer un video.
  const hasVideo = Boolean(ticket?.hasVideo || ticket?.videoUrl);
  const videoMissing = !hasVideo && ticket?.type === "video";
  const formattedCreatedAt = formatDateTime(ticket?.createdAt);
  const formattedUpdatedAt = formatDateTime(ticket?.updatedAt);
  const hasUpdate =
    formattedUpdatedAt && formattedUpdatedAt !== formattedCreatedAt;
  const priorityConfig = PRIORITY_CONFIG[priority] || {
    text: "#94a3b8",
    dotBg: "#94a3b8",
    glow: "0 0 10px #94a3b8",
  };

  return (
    <article
      onClick={onClick}
      className={`flex min-w-0 cursor-pointer select-none flex-col overflow-hidden rounded-xl border bg-[#0B0C10] hover:-translate-y-0.5 ${className}`}
    >
      <div className="flex items-center gap-2 bg-[#F1F5F9] px-3 py-2">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#334155,#1F2029)] text-[10px] font-black text-white ring-1 ring-white/40">
          {initial}
        </div>
        <span className="truncate text-[11px] font-bold text-[#0F121D]">
          {author}
        </span>
      </div>

      <div className="relative h-28 w-full border-b border-[#1F2029] bg-[#1F2029]">
        {screenshot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={screenshot}
            alt={`Vista previa del reporte de ${author}`}
            className="h-full w-full object-cover object-top"
            loading="lazy"
          />
        ) : hasVideo ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[radial-gradient(circle_at_50%_35%,rgba(0,229,255,0.16),#0B0C10)]">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#FF007F]/50 bg-[#FF007F]/15 text-[#FF8FBF]">
              <Video size={16} />
            </span>
            <span className="rounded-full border border-[#FF007F]/40 bg-[#FF007F]/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#FF8FBF]">
              Video
            </span>
          </div>
        ) : videoMissing ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[#0B0C10]">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-600 bg-slate-800/60 text-slate-400">
              <Video size={16} />
            </span>
            <span className="rounded-full border border-slate-600 bg-slate-800/60 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Video no recibido
            </span>
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[linear-gradient(135deg,#1F2029,#0B0C10)]">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#00E5FF]/30 bg-[#00E5FF]/10 text-sm font-black text-[#00E5FF]">
              {projectInitial}
            </span>
          </div>
        )}

        {hasVideo && screenshot && (
          <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full border border-[#FF007F]/50 bg-[#0B0C10]/85 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-[#FF8FBF] shadow-[0_4px_14px_rgba(0,0,0,0.5)]">
            <Video size={10} />
            Video
          </span>
        )}
      </div>

      <div className="mx-2 mt-2 flex h-8 items-center justify-between rounded-lg border border-[#3A3B45] bg-[#1F2029] px-2.5">
        <span className="text-[11px] text-slate-300">Prioridad</span>

        <div className="flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-full transition-all"
            style={{
              backgroundColor: priorityConfig.dotBg,
              boxShadow: priorityConfig.glow,
            }}
          />
          <span
            className="text-[11px] font-bold"
            style={{ color: priorityConfig.text }}
          >
            {priority}
          </span>
          <ChevronDown className="ml-0.5 h-3.5 w-3.5 text-[#F1F5F9]" />
        </div>
      </div>

      <div className="flex min-h-12 items-center gap-2 px-3 pb-2 pt-2">
        <span className="flex shrink-0 items-center justify-center rounded-md border border-[#FFD600]/25 bg-[#FFD600]/10 p-1">
          <IdeaGlowIcon className="h-3.5 w-3.5" />
        </span>
        <p className="line-clamp-2 min-w-0 text-[11px] italic leading-snug text-[#E5E7EB]">
          {quoteComment(title)}
        </p>
      </div>

      {(formattedCreatedAt || hasUpdate) && (
        <div className="flex flex-col gap-0.5 border-t border-[#1F2029] px-3 py-2 text-[10px] text-slate-500">
          {formattedCreatedAt && (
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3 shrink-0" />
              <span className="truncate">{formattedCreatedAt}</span>
            </span>
          )}

          {hasUpdate && (
            <span className="truncate pl-4 text-slate-600">
              Act. {formattedUpdatedAt}
            </span>
          )}
        </div>
      )}
    </article>
  );
}
