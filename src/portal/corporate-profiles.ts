export const corporateProfiles = {
  SUPERADMIN: 'SuperAdmin',
  JEFE: 'Jefe',
  LIDER_CORPORATIVO: 'Coordinador/Líder Corporativo',
  EJECUTIVO_CORP: 'Ejecutivo Corporativo',
  EJECUTIVO_B2B_STORE: 'Ejecutivo B2B Store',
} as const;

export type CorporateProfile = keyof typeof corporateProfiles;
export const superAdminApproval = 'APROBAR_SUPERADMIN';

type StaffAccess = { rol: string; perfil_corporativo?: string | null };

export function isCorporateProfile(value: unknown): value is CorporateProfile {
  return typeof value === 'string' && Object.hasOwn(corporateProfiles, value);
}

export function corporateAccessRole(profile: CorporateProfile) {
  return profile === 'SUPERADMIN' ? 'ADMIN' : 'SOPORTE';
}

export function canViewCommercialTeam(user: StaffAccess) {
  return user.rol === 'ADMIN' || (user.rol === 'SOPORTE' &&
    (user.perfil_corporativo === 'JEFE' || user.perfil_corporativo === 'LIDER_CORPORATIVO'));
}

export function canEditCommercialRecord(user: StaffAccess & { id: number }, ownerId: unknown) {
  return user.rol === 'ADMIN' || (user.rol === 'SOPORTE' && user.id === Number(ownerId));
}

export function staffProfileLabel(role: unknown, profile?: unknown) {
  if (isCorporateProfile(profile) && corporateAccessRole(profile) === role) return corporateProfiles[profile];
  if (role === 'ADMIN') return corporateProfiles.SUPERADMIN;
  return role === 'SOPORTE' ? 'Soporte' : 'Cliente';
}
