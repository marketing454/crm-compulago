export const invalidAccountDocument = 'Revisa el formato del ID o NIT. Si incluyes el dígito de verificación, sepáralo con un guion.';
export const duplicateAccountDocument = 'Ya existe una cuenta con este ID o NIT.';

export const invalidAccountDocumentFields = 'Revisa el ID / NIT. Si indicas un DV, debe ser un solo dígito.';

export function accountDocument(value: unknown, digit?: unknown) {
  if (typeof value !== 'string' || value.length > 50) return;
  if (digit !== undefined && (typeof digit !== 'string' || !/^\d?$/.test(digit.trim()))) return;
  const normalized = value.trim().replace(/[. ]/g, '').replace(/[‐‑‒–—]/g, '-');
  const match = /^(\d{1,15})(?:-(\d))?$/.exec(normalized);
  if (!match || !/[1-9]/.test(match[1])) return;
  const supplied = typeof digit === 'string' ? digit.trim() : '';
  if (supplied && match[2] && supplied !== match[2]) return;
  const key = match[1];
  const verificationDigit = supplied || match[2] || '';
  return { key, verificationDigit, formatted: verificationDigit ? `${key}-${verificationDigit}` : key };
}

export function isDuplicateAccountDocument(error: unknown) {
  const sqlError = error as { code?: string; message?: string } | undefined;
  return sqlError?.code === 'ER_DUP_ENTRY' && sqlError.message?.includes('uq_cuenta_documento');
}

export function validContactPhone(phone: string) {
  return phone.length <= 50 && /^\d{7,20}$/.test(phone.replace(/[+(). -]/g, ''));
}
