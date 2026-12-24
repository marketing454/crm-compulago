export const opportunitySolutions = [
  'COMPUTO',
  'IMPRESION',
  'SERVER Y ALMACENAMIENTO',
  'LICENCIAMIENTO',
  'PROTECCION Y SEGURIDAD',
  'IMAGEN Y VIDEO',
  'RESPALDO ENERGETICO',
  'SERVICIOS E IMPLEMENTACION',
  'CONECTIVIDAD',
  'OTROS',
] as const;

export const opportunityStages = {
  ES: 'Estudio',
  POC: 'Por orden de compra',
  CO: 'Con orden de compra',
  PF: 'Por facturar',
  F: 'Facturado',
} as const;

export const opportunityWorkflow = { ...opportunityStages, PERDIDA: 'Perdido' } as const;
export type OpportunityStage = keyof typeof opportunityWorkflow;

export const forecastStageStates: Record<OpportunityStage, string[]> = {
  ES: ['ES', 'NUEVA', 'EN SEGUIMIENTO', 'COTIZADA'],
  POC: ['POC'],
  CO: ['CO'],
  PF: ['PF'],
  F: ['F', 'GANADA'],
  PERDIDA: ['PERDIDA', 'ABANDONADA'],
};

const activeForecastStates = new Set([
  ...forecastStageStates.ES,
  ...forecastStageStates.POC,
  ...forecastStageStates.CO,
  ...forecastStageStates.PF,
]);

export function isActiveForecastOpportunity(state: unknown) {
  return typeof state === 'string' && activeForecastStates.has(state);
}

export function isOpportunityWorkflowStage(value: string): value is OpportunityStage {
  return Object.hasOwn(opportunityWorkflow, value);
}

export const legacyOpportunityStates = ['NUEVA', 'EN SEGUIMIENTO', 'COTIZADA', 'GANADA', 'PERDIDA', 'ABANDONADA'];
export const opportunityStates = [...Object.keys(opportunityStages), ...legacyOpportunityStates];

export function isOpportunityStage(value: string): value is keyof typeof opportunityStages {
  return Object.hasOwn(opportunityStages, value);
}

export function opportunityStateLabel(value: string) {
  return value === 'PERDIDA' ? opportunityWorkflow.PERDIDA : isOpportunityStage(value) ? value + ' — ' + opportunityStages[value] : value;
}

// Preserve the field order of opportunity forms opened before the catalog update.
const legacySolutions = new Map([
  ['Server', 'SERVER Y ALMACENAMIENTO'],
  ['Computadores', 'COMPUTO'],
  ['Impresión', 'IMPRESION'],
  ['Protección energética', 'RESPALDO ENERGETICO'],
  ['CCTV / Seguridad modular', 'PROTECCION Y SEGURIDAD'],
  ['Software', 'LICENCIAMIENTO'],
  ['Video / Imagen', 'IMAGEN Y VIDEO'],
]);

export function savedOpportunitySolutions(lines: unknown) {
  return String(lines ?? '').split(',').map((line) => line.trim()).filter(Boolean);
}

export function canonicalOpportunitySolution(line: string) {
  return legacySolutions.get(line) ?? line;
}

export function selectedOpportunitySolutions(form: Record<string, unknown>) {
  const legacySelections = new Set([...legacySolutions.values()].filter((_, index) => form['solucion_' + index] === 'on'));
  return opportunitySolutions.filter((line, index) => form['solucion_' + index] === line || legacySelections.has(line));
}

const plainDecimal = '[0-9]{1,13}\\.[0-9]{1,2}';
const pesos = '(?:[0-9]{1,13}|[1-9][0-9]{0,2}(?:\\.[0-9]{3}){1,3}|[1-9](?:\\.[0-9]{3}){4})';
export const opportunityAmountPattern = `(?:${pesos}(?:,[0-9]{1,2})?|${plainDecimal})`;
const validOpportunityAmount = new RegExp('^' + opportunityAmountPattern + '$');
const canonicalDecimal = new RegExp('^' + plainDecimal + '$');

export function parseOpportunityAmount(text: string) {
  if (!validOpportunityAmount.test(text)) return;
  if (canonicalDecimal.test(text)) return text;
  return text.replaceAll('.', '').replace(',', '.');
}

export function formatOpportunityAmount(text: string) {
  const parsed = parseOpportunityAmount(text);
  if (parsed === undefined) return text;
  const [integer, cents] = parsed.split('.');
  const grouped = integer.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return cents ? grouped + ',' + cents : grouped;
}

export function opportunityToday(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(now);
}

export function validOpportunityDate(value: string) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

// Both dates are calendar dates in Colombia. UNIX_TIMESTAMP respects the DB session time zone.
export const opportunityCreatedDay = "DATE(DATE_ADD('1970-01-01 00:00:00', INTERVAL (UNIX_TIMESTAMP(o.creado_en) - 18000) SECOND))";
export const opportunityBillingDay =
  "COALESCE(o.fecha_facturacion, DATE(DATE_ADD('1970-01-01 00:00:00', INTERVAL (UNIX_TIMESTAMP(COALESCE(o.actualizado_en, o.creado_en)) - 18000) SECOND)))";
export const opportunityAge = `DATEDIFF(DATE(UTC_TIMESTAMP() - INTERVAL 5 HOUR), ${opportunityCreatedDay})`;

export function opportunityCurrentMonth(now = new Date()) {
  return opportunityToday(now).slice(0, 7);
}

export function opportunityMonthLabel(monthKey: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 15));
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', month: 'short', year: 'numeric' })
    .format(date)
    .replace(/\./g, '')
    .replace(/\s+de\s+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isMonthlyInvoicedScope(filters: { desde?: string; hasta?: string; periodo?: string }) {
  return !filters.desde && !filters.hasta && filters.periodo !== 'todo';
}

export function isInvoicedOpportunityInPeriod(
  row: Record<string, unknown>,
  filters: { desde?: string; hasta?: string; periodo?: string } = {},
  now = new Date(),
) {
  if (filters.periodo === 'todo') return true;
  const rawDate = String(row.fecha_facturacion || row.fecha_facturacion_efectiva || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return true;
  if (filters.desde || filters.hasta) {
    if (filters.desde && rawDate < filters.desde) return false;
    if (filters.hasta && rawDate > filters.hasta) return false;
    return true;
  }
  return rawDate.slice(0, 7) === opportunityCurrentMonth(now);
}

const probabilities = {
  ALTA: 'Alta',
  MEDIA: 'Media',
  BAJA: 'Baja',
  PERDIDA: 'Perdida',
} as const;

export function opportunityProbability(age: unknown) {
  if (age == null || !Number.isFinite(Number(age))) return null;
  const days = Math.max(0, Number(age));
  const code = days <= 15 ? 'ALTA' : days <= 30 ? 'MEDIA' : days <= 60 ? 'BAJA' : 'PERDIDA';
  return { days, code, label: probabilities[code] };
}

export function isWonOpportunity(state: unknown) {
  return state === 'F' || state === 'GANADA';
}

export function isInvoicedForecastOpportunity(state: unknown) {
  return state === 'F';
}

const wonStates = ['F', 'GANADA'];
export const closedOpportunityStates = [...wonStates, 'ABANDONADA', 'PERDIDA'];
export const opportunityGroups = {
  abiertas: { label: 'Abiertas', states: closedOpportunityStates, exclude: true },
  ganadas: { label: 'Ganadas', states: wonStates, exclude: false },
  abandonadas: { label: 'Abandonadas', states: ['ABANDONADA'], exclude: false },
  perdidas: { label: 'Perdidas', states: ['PERDIDA'], exclude: false },
};

export function isOpportunityGroup(value: string): value is keyof typeof opportunityGroups {
  return Object.hasOwn(opportunityGroups, value);
}

export function isOpenOpportunity(state: unknown) {
  return !closedOpportunityStates.includes(String(state));
}
