const RUES_ENDPOINT = 'https://www.datos.gov.co/resource/c82u-588k.json';
const DIAN_WEIGHTS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX = 200;

export interface RuesRawRecord {
  codigo_camara?: string;
  camara_comercio?: string;
  matricula?: string;
  razon_social?: string;
  primer_nombre?: string;
  segundo_nombre?: string;
  primer_apellido?: string;
  segundo_apellido?: string;
  codigo_clase_identificacion?: string;
  clase_identificacion?: string;
  numero_identificacion?: string;
  nit?: string;
  digito_verificacion?: string;
  cod_ciiu_act_econ_pri?: string;
  ultimo_ano_renovado?: string;
  tipo_sociedad?: string;
  organizacion_juridica?: string;
  codigo_categoria_matricula?: string;
  categoria_matricula?: string;
  codigo_estado_matricula?: string;
  estado_matricula?: string;
  representante_legal?: string;
  fecha_actualizacion?: string;
}

export interface RuesCompanyInfo {
  nit: string;
  dv: string;
  razonSocial: string;
  representanteLegal: string;
  estadoMatricula: string;
  camaraComercio: string;
  organizacionJuridica: string;
  ciiuPrincipal: string;
  matricula: string;
  ultimoAnoRenovado: string;
  fechaActualizacion: string;
  fuente: string;
}

const cache = new Map<string, { value: RuesCompanyInfo | null; ts: number }>();

/**
 * Calcula el dígito de verificación oficial DIAN (Colombia, módulo 11).
 */
export function dianVerificationDigit(nit: string): string {
  const digits = String(nit ?? '').replace(/\D/g, '');
  if (!digits || digits.length > DIAN_WEIGHTS.length || !/[1-9]/.test(digits)) return '';
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]);
    sum += digit * DIAN_WEIGHTS[i];
  }
  const remainder = sum % 11;
  return String(remainder > 1 ? 11 - remainder : remainder);
}

const LOWER_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'en', 'para', 'por', 'con']);
const UPPER_ABBR = new Set(['S.A.S.', 'S.A.S', 'SAS', 'S.A.', 'S.A', 'LTDA', 'LTDA.', 'E.U.', 'ESAL', 'NIT']);

export function formatColombiaTitle(value: string | undefined | null): string {
  const clean = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  return clean
    .split(' ')
    .map((word, idx) => {
      const upper = word.toUpperCase();
      if (UPPER_ABBR.has(upper)) return upper;
      const lower = word.toLocaleLowerCase('es-CO');
      if (idx > 0 && LOWER_WORDS.has(lower)) return lower;
      return lower.charAt(0).toLocaleUpperCase('es-CO') + lower.slice(1);
    })
    .join(' ');
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function onlyDigits(value: unknown): string {
  return cleanText(value).replace(/\D/g, '');
}

function isReliableMatch(record: RuesRawRecord, queryDigits: string): boolean {
  const recNit = onlyDigits(record.nit);
  const recNum = onlyDigits(record.numero_identificacion);
  const clase = cleanText(record.codigo_clase_identificacion);
  const cat = cleanText(record.codigo_categoria_matricula);
  const hasName = Boolean(cleanText(record.razon_social));
  if (!hasName) return false;
  if (recNum === queryDigits) return true;
  // Evita falsos positivos donde personas naturales comparten un NIT de tercero en RUES con distinta cédula.
  if (recNit === queryDigits && (clase === '02' || cat === '01')) return true;
  return false;
}

function scoreRecord(record: RuesRawRecord, queryDigits: string): number {
  let score = 0;
  const estado = cleanText(record.estado_matricula).toUpperCase();
  const codEstado = cleanText(record.codigo_estado_matricula);
  if (estado === 'ACTIVA' || codEstado === '01') score += 120;
  else if (estado.includes('ACTIV')) score += 80;

  if (cleanText(record.codigo_clase_identificacion) === '02') score += 45;
  if (onlyDigits(record.numero_identificacion) === queryDigits) score += 35;
  if (cleanText(record.codigo_categoria_matricula) === '01') score += 25;
  if (cleanText(record.representante_legal)) score += 15;

  const year = Number(onlyDigits(record.ultimo_ano_renovado).slice(0, 4)) || 0;
  if (year >= 1990 && year <= 2100) score += (year - 1990) * 0.5;
  return score;
}

export function selectBestRuesRecord(records: RuesRawRecord[], queryDigits: string): RuesCompanyInfo | null {
  if (!Array.isArray(records) || !records.length) return null;
  const valid = records.filter((r) => isReliableMatch(r, queryDigits));
  if (!valid.length) return null;

  valid.sort((a, b) => {
    const diff = scoreRecord(b, queryDigits) - scoreRecord(a, queryDigits);
    if (diff !== 0) return diff;
    return cleanText(b.fecha_actualizacion).localeCompare(cleanText(a.fecha_actualizacion));
  });

  const best = valid[0];
  const nit = onlyDigits(best.nit) || onlyDigits(best.numero_identificacion) || queryDigits;
  const rawDv = onlyDigits(best.digito_verificacion).slice(0, 1);
  const dv = rawDv || dianVerificationDigit(nit);
  const razonSocial = cleanText(best.razon_social);
  const repRaw = cleanText(best.representante_legal);
  const representanteLegal = repRaw ? formatColombiaTitle(repRaw) : '';
  const camaraRaw = cleanText(best.camara_comercio);
  const orgRaw = cleanText(best.organizacion_juridica) || cleanText(best.tipo_sociedad);

  return {
    nit,
    dv,
    razonSocial,
    representanteLegal,
    estadoMatricula: cleanText(best.estado_matricula).toUpperCase() || 'SIN ESTADO',
    camaraComercio: camaraRaw ? formatColombiaTitle(camaraRaw) : '',
    organizacionJuridica: orgRaw ? formatColombiaTitle(orgRaw) : '',
    ciiuPrincipal: cleanText(best.cod_ciiu_act_econ_pri),
    matricula: cleanText(best.matricula),
    ultimoAnoRenovado: cleanText(best.ultimo_ano_renovado),
    fechaActualizacion: cleanText(best.fecha_actualizacion).slice(0, 10),
    fuente: 'RUES · Confecámaras (datos.gov.co)',
  };
}

export function clearRuesCache() {
  cache.clear();
}

export async function lookupColombiaCompanyByNit(
  nitDigits: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ company: RuesCompanyInfo | null; unavailable?: boolean }> {
  const key = onlyDigits(nitDigits);
  if (!key || key.length < 5 || key.length > 15) return { company: null };
  if (process.env.CRM_DISABLE_RUES_LOOKUP === '1') return { company: null };

  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { company: cached.value };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'Compulago-CRM/2.0',
  };
  const appToken = process.env.CRM_RUES_APP_TOKEN?.trim();
  if (appToken) headers['X-App-Token'] = appToken;

  const queryRues = async (field: 'nit' | 'numero_identificacion') => {
    const url = `${RUES_ENDPOINT}?${field}=${encodeURIComponent(key)}&$limit=10`;
    const response = await fetchImpl(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error(`RUES HTTP ${response.status}`);
    const data = (await response.json()) as unknown;
    return Array.isArray(data) ? (data as RuesRawRecord[]) : [];
  };

  try {
    let rows = await queryRues('nit');
    let company = selectBestRuesRecord(rows, key);
    if (!company) {
      rows = await queryRues('numero_identificacion');
      company = selectBestRuesRecord(rows, key);
    }
    cache.delete(key);
    cache.set(key, { value: company, ts: Date.now() });
    if (cache.size > CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return { company };
  } catch {
    return { company: null, unavailable: true };
  }
}
