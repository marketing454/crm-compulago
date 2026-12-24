import { opportunityToday, validOpportunityDate } from './opportunities';

export const activityTypes = {
  REUNION: { label: 'Reunión', icon: 'Video', tone: 'blue' },
  LLAMADA: { label: 'Llamada', icon: 'Phone', tone: 'emerald' },
  SEGUIMIENTO: { label: 'Seguimiento', icon: 'RefreshCw', tone: 'violet' },
  VISITA: { label: 'Visita', icon: 'MapPin', tone: 'amber' },
  TAREA: { label: 'Tarea', icon: 'CheckSquare', tone: 'slate' },
} as const;

export type ActivityType = keyof typeof activityTypes;

export const activityLocationLabels: Record<ActivityType, string> = {
  REUNION: 'Enlace o sala',
  LLAMADA: 'Teléfono o canal',
  SEGUIMIENTO: 'Canal de seguimiento',
  VISITA: 'Dirección o sede',
  TAREA: 'Referencia',
};

export const activityPriorities = {
  ALTA: { label: 'Alta', tone: 'rose' },
  MEDIA: { label: 'Media', tone: 'amber' },
  BAJA: { label: 'Baja', tone: 'slate' },
} as const;

export type ActivityPriority = keyof typeof activityPriorities;

export const activityStatuses = {
  PENDIENTE: { label: 'Pendiente', tone: 'blue' },
  COMPLETADA: { label: 'Completada', tone: 'emerald' },
  CANCELADA: { label: 'Cancelada', tone: 'slate' },
} as const;

export type ActivityStatus = keyof typeof activityStatuses;

export interface CalendarActivity {
  id: number;
  titulo: string;
  tipo: ActivityType;
  fecha: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  estado: ActivityStatus;
  prioridad: ActivityPriority;
  cuenta_id: number | null;
  cuenta_nombre?: string | null;
  cuenta_nit?: string | null;
  oportunidad_id: number | null;
  oportunidad_solucion?: string | null;
  oportunidad_estado?: string | null;
  responsable_id: number;
  responsable_nombre?: string | null;
  creado_por: number;
  creador_nombre?: string | null;
  ubicacion: string | null;
  notas: string | null;
  resultado: string | null;
}

export interface ForecastMilestone {
  id: number;
  cliente_id: number | null;
  razon_social: string;
  nit: string;
  estado: string;
  fecha_cierre: string;
  valor_estimado: number;
  lineas_solucion: string;
  asesor: string;
  asesor_id: number | null;
  creada_por: number | null;
  tienda: string | null;
  asignada_por_equipo: number;
}

export function isActivityType(value: unknown): value is ActivityType {
  return typeof value === 'string' && Object.hasOwn(activityTypes, value);
}

export function isActivityPriority(value: unknown): value is ActivityPriority {
  return typeof value === 'string' && Object.hasOwn(activityPriorities, value);
}

export function isActivityStatus(value: unknown): value is ActivityStatus {
  return typeof value === 'string' && Object.hasOwn(activityStatuses, value);
}

export function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(trimmed);
  return match ? `${match[1]}:${match[2]}` : null;
}

export function formatTimeRange(start?: string | null, end?: string | null) {
  const s = normalizeTime(start);
  const f = normalizeTime(end);
  if (!s) return 'Todo el día';
  const fmt = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    const suffix = h >= 12 ? 'p. m.' : 'a. m.';
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
  };
  return f ? `${fmt(s)} – ${fmt(f)}` : fmt(s);
}

export function parseActivityForm(form: Record<string, unknown>) {
  const text = (key: string, max: number) => {
    const raw = typeof form[key] === 'string' ? form[key].trim() : '';
    if (raw.length > max) throw new Error(`El campo ${key} supera el máximo de ${max} caracteres.`);
    return raw;
  };
  const titulo = text('titulo', 180);
  if (!titulo) throw new Error('Ingresa un título para la actividad.');
  const tipo = isActivityType(form.tipo) ? form.tipo : 'SEGUIMIENTO';
  const fecha = text('fecha', 10);
  if (!validOpportunityDate(fecha)) throw new Error('Selecciona una fecha válida para la actividad.');

  const rawStart = typeof form.hora_inicio === 'string' ? form.hora_inicio.trim() : '';
  const rawEnd = typeof form.hora_fin === 'string' ? form.hora_fin.trim() : '';
  const hora_inicio = rawStart ? normalizeTime(rawStart) : null;
  const hora_fin = rawEnd ? normalizeTime(rawEnd) : null;
  if (rawStart && !hora_inicio) throw new Error('Ingresa una hora de inicio válida.');
  if (rawEnd && !hora_fin) throw new Error('Ingresa una hora de fin válida.');
  if (hora_inicio && hora_fin && hora_fin < hora_inicio) {
    throw new Error('La hora de fin debe ser igual o posterior a la hora de inicio.');
  }

  const prioridad = isActivityPriority(form.prioridad) ? form.prioridad : 'MEDIA';
  const estado = isActivityStatus(form.estado) ? form.estado : 'PENDIENTE';
  const cuenta_id = /^\d+$/.test(String(form.cuenta_id ?? '')) && Number(form.cuenta_id) > 0 ? Number(form.cuenta_id) : null;
  const oportunidad_id = /^\d+$/.test(String(form.oportunidad_id ?? '')) && Number(form.oportunidad_id) > 0 ? Number(form.oportunidad_id) : null;
  const responsable_id = /^\d+$/.test(String(form.responsable_id ?? '')) && Number(form.responsable_id) > 0 ? Number(form.responsable_id) : null;
  const ubicacion = text('ubicacion', 255) || null;
  const notas = text('notas', 4000) || null;
  const resultado = text('resultado', 4000) || null;

  return {
    titulo,
    tipo,
    fecha,
    hora_inicio,
    hora_fin,
    prioridad,
    estado,
    cuenta_id,
    oportunidad_id,
    responsable_id,
    ubicacion,
    notas,
    resultado,
  };
}

function utcDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function isoFromUtc(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, delta: number) {
  const d = utcDate(iso);
  d.setUTCDate(d.getUTCDate() + delta);
  return isoFromUtc(d);
}

export function shiftMonthKey(monthKey: string, delta: number) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function calendarMonthGrid(monthKey: string, today = opportunityToday()) {
  const safeMonth = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : today.slice(0, 7);
  const firstDay = `${safeMonth}-01`;
  const firstDate = utcDate(firstDay);
  const mondayOffset = (firstDate.getUTCDay() + 6) % 7;
  const start = addDays(firstDay, -mondayOffset);

  const [y, m] = safeMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;

  const cells: { date: string; day: number; inMonth: boolean; isToday: boolean }[] = [];
  for (let i = 0; i < totalCells; i++) {
    const date = addDays(start, i);
    cells.push({
      date,
      day: Number(date.slice(8, 10)),
      inMonth: date.slice(0, 7) === safeMonth,
      isToday: date === today,
    });
  }
  return {
    monthKey: safeMonth,
    rangeStart: cells[0].date,
    rangeEnd: cells[cells.length - 1].date,
    prevMonth: shiftMonthKey(safeMonth, -1),
    nextMonth: shiftMonthKey(safeMonth, 1),
    cells,
  };
}

export function calendarWeekRange(anchorDate: string, today = opportunityToday()) {
  const anchor = validOpportunityDate(anchorDate) ? anchorDate : today;
  const d = utcDate(anchor);
  const mondayOffset = (d.getUTCDay() + 6) % 7;
  const start = addDays(anchor, -mondayOffset);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return {
      date,
      day: Number(date.slice(8, 10)),
      isToday: date === today,
    };
  });
  return {
    anchor,
    rangeStart: days[0].date,
    rangeEnd: days[6].date,
    prevWeek: addDays(start, -7),
    nextWeek: addDays(start, 7),
    days,
  };
}

export function formatCalendarMonthTitle(monthKey: string) {
  const [y, m] = monthKey.split('-').map(Number);
  const text = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', month: 'long', year: 'numeric' })
    .format(new Date(Date.UTC(y, m - 1, 15)))
    .replace(/\s+de\s+/i, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatCalendarWeekTitle(start: string, end: string) {
  const s = utcDate(start);
  const f = utcDate(end);
  const fmtDay = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  const startText = fmtDay.format(s).replace(/\./g, '');
  const endText = fmtDay.format(f).replace(/\./g, '');
  return `${startText} – ${endText} ${f.getUTCFullYear()}`;
}

export function formatDisplayDate(iso: string) {
  if (!validOpportunityDate(iso)) return iso;
  const text = new Intl.DateTimeFormat('es-CO', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(utcDate(iso));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatShortDate(iso: string) {
  if (!validOpportunityDate(iso)) return iso;
  return iso.split('-').reverse().join('/');
}

function bogotaUtcStamp(isoDate: string, hhmm: string) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  // Colombia is UTC-5 year-round (no DST)
  const utc = new Date(Date.UTC(y, m - 1, d, hh + 5, mm, 0));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${utc.getUTCFullYear()}${pad(utc.getUTCMonth() + 1)}${pad(utc.getUTCDate())}T${pad(utc.getUTCHours())}${pad(utc.getUTCMinutes())}00Z`;
}

function defaultEndTime(start: string) {
  const [h, m] = start.split(':').map(Number);
  const endMinutes = Math.min(23 * 60 + 59, h * 60 + m + 45);
  return `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
}

function activityDetailsText(activity: Pick<CalendarActivity, 'tipo' | 'cuenta_nombre' | 'oportunidad_id' | 'notas' | 'responsable_nombre'>) {
  const lines: string[] = [];
  lines.push(`Tipo: ${activityTypes[activity.tipo]?.label ?? activity.tipo}`);
  if (activity.cuenta_nombre) lines.push(`Cuenta: ${activity.cuenta_nombre}`);
  if (activity.oportunidad_id) lines.push(`Oportunidad: OPT-${activity.oportunidad_id}`);
  if (activity.responsable_nombre) lines.push(`Responsable: ${activity.responsable_nombre}`);
  if (activity.notas) lines.push('', activity.notas);
  return lines.join('\n');
}

export function googleCalendarUrl(activity: CalendarActivity) {
  const startTime = normalizeTime(activity.hora_inicio);
  let dates: string;
  if (startTime) {
    const endTime = normalizeTime(activity.hora_fin) ?? defaultEndTime(startTime);
    dates = `${bogotaUtcStamp(activity.fecha, startTime)}/${bogotaUtcStamp(activity.fecha, endTime)}`;
  } else {
    const startCompact = activity.fecha.replaceAll('-', '');
    const endCompact = addDays(activity.fecha, 1).replaceAll('-', '');
    dates = `${startCompact}/${endCompact}`;
  }
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${activityTypes[activity.tipo]?.label ?? 'Actividad'}: ${activity.titulo}`,
    dates,
    details: activityDetailsText(activity),
    ctz: 'America/Bogota',
  });
  if (activity.ubicacion) params.set('location', activity.ubicacion);
  return 'https://calendar.google.com/calendar/render?' + params.toString();
}

function escapeIcsText(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function activityIcs(activity: CalendarActivity) {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const startTime = normalizeTime(activity.hora_inicio);
  const dtLines = startTime
    ? [
        `DTSTART:${bogotaUtcStamp(activity.fecha, startTime)}`,
        `DTEND:${bogotaUtcStamp(activity.fecha, normalizeTime(activity.hora_fin) ?? defaultEndTime(startTime))}`,
      ]
    : [
        `DTSTART;VALUE=DATE:${activity.fecha.replaceAll('-', '')}`,
        `DTEND;VALUE=DATE:${addDays(activity.fecha, 1).replaceAll('-', '')}`,
      ];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Compulago CRM//Agenda Comercial//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:actividad-${activity.id}@crm.compulago.com`,
    `DTSTAMP:${nowStamp}`,
    ...dtLines,
    `SUMMARY:${escapeIcsText(`${activityTypes[activity.tipo]?.label ?? 'Actividad'}: ${activity.titulo}`)}`,
    `DESCRIPTION:${escapeIcsText(activityDetailsText(activity))}`,
    ...(activity.ubicacion ? [`LOCATION:${escapeIcsText(activity.ubicacion)}`] : []),
    `STATUS:${activity.estado === 'CANCELADA' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

export function isOverdueActivity(activity: Pick<CalendarActivity, 'estado' | 'fecha'>, today = opportunityToday()) {
  return activity.estado === 'PENDIENTE' && activity.fecha < today;
}
