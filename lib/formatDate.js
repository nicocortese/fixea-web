const LOCALE = "es-AR";
const TIME_ZONE = "America/Argentina/Buenos_Aires";

function toValidDate(value) {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatTime(value) {
  const date = toValidDate(value);
  if (!date) return null;

  return date.toLocaleTimeString(LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
  });
}

export function formatDate(value) {
  const date = toValidDate(value);
  if (!date) return null;

  return date.toLocaleDateString(LOCALE, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: TIME_ZONE,
  });
}

export function formatDateTime(value) {
  const date = formatDate(value);
  const time = formatTime(value);

  if (!date || !time) return null;

  return `${date} ${time}`;
}

export function formatRelativeTime(value) {
  const date = toValidDate(value);
  if (!date) return "";

  const diffMs = Date.now() - date.getTime();
  const isFuture = diffMs < 0;
  const absMs = Math.abs(diffMs);
  const minutes = Math.floor(absMs / 60000);

  if (minutes < 1) return "Ahora";
  if (minutes < 60) {
    return isFuture ? `En ${minutes} min` : `Hace ${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return isFuture ? `En ${hours} h` : `Hace ${hours} h`;
  }

  const days = Math.floor(hours / 24);
  if (days < 7) {
    return isFuture ? `En ${days} d` : `Hace ${days} d`;
  }

  return formatDate(value);
}
