export const corporateProfiles = {
  SUPERADMIN: 'SuperAdmin',
  JEFE: 'Jefe',
  LIDER_CORPORATIVO: 'Coordinador/Líder Corporativo',
  EJECUTIVO_CORP: 'Ejecutivo Corporativo',
  EJECUTIVO_B2B_STORE: 'Ejecutivo B2B Store',
} as const;

export type CorporateProfile = keyof typeof corporateProfiles;
export const managedCorporateProfiles = ['JEFE', 'LIDER_CORPORATIVO', 'EJECUTIVO_CORP', 'EJECUTIVO_B2B_STORE'] as const;
export type ManagedCorporateProfile = typeof managedCorporateProfiles[number];
export const superAdminApproval = 'APROBAR_SUPERADMIN';

type StaffAccess = { rol: string; perfil_corporativo?: string | null };

export function isCorporateProfile(value: unknown): value is CorporateProfile {
  return typeof value === 'string' && Object.hasOwn(corporateProfiles, value);
}

export function isManagedCorporateProfile(value: unknown): value is ManagedCorporateProfile {
  return managedCorporateProfiles.some((profile) => profile === value);
}

export function isSuperAdmin(user: StaffAccess) {
  return user.rol === 'ADMIN' && (user.perfil_corporativo == null || user.perfil_corporativo === 'SUPERADMIN');
}

export function corporateAccessRole(profile: CorporateProfile) {
  return profile === 'SUPERADMIN' ? 'ADMIN' : 'SOPORTE';
}

export function canViewCommercialTeam(user: StaffAccess) {
  return user.rol === 'ADMIN' || (user.rol === 'SOPORTE' &&
    (user.perfil_corporativo === 'JEFE' || user.perfil_corporativo === 'LIDER_CORPORATIVO'));
}

export function canManageCommercialGoals(user: StaffAccess) {
  return isSuperAdmin(user) || (user.rol === 'SOPORTE' && canViewCommercialTeam(user));
}

export function isCommercialExecutive(user: StaffAccess) {
  return user.rol === 'SOPORTE' &&
    (user.perfil_corporativo === 'EJECUTIVO_CORP' || user.perfil_corporativo === 'EJECUTIVO_B2B_STORE');
}

export function isB2BStoreExecutive(user: StaffAccess) {
  return user.rol === 'SOPORTE' && user.perfil_corporativo === 'EJECUTIVO_B2B_STORE';
}

export function canCreateCommercialAccount(user: StaffAccess) {
  return canViewCommercialTeam(user) || isCommercialExecutive(user);
}

export function commercialAccountOwnerColumn(user: StaffAccess) {
  return isCommercialExecutive(user) ? 'cuenta_creada_por' : 'agente_id';
}

export const pendingStoreOpportunitySql = "o.asesor_id IS NULL AND NULLIF(o.tienda,'') IS NOT NULL";
export const executiveOpportunitySql = `NOT (${pendingStoreOpportunitySql})`;

export function commercialOpportunityOwnerSql(user: StaffAccess) {
  return isCommercialExecutive(user)
    ? "CASE WHEN NULLIF(o.tienda,'') IS NOT NULL THEN o.asesor_id ELSE o.creada_por END"
    : 'o.asesor_id';
}

export function commercialOpportunityOwnerId(user: StaffAccess, advisor: unknown, creator: unknown, store: unknown) {
  return isCommercialExecutive(user) && !store ? creator : advisor;
}

export function canEditCommercialOpportunity(user: StaffAccess & { id: number }, advisor: unknown, creator: unknown, store: unknown) {
  return canEditCommercialRecord(user, advisor, store ? advisor : creator);
}

export function canEditCommercialRecord(user: StaffAccess & { id: number }, ownerId: unknown, creatorId?: unknown) {
  return user.rol === 'ADMIN' || (user.rol === 'SOPORTE' &&
    user.id === Number(isCommercialExecutive(user) ? creatorId : ownerId));
}

export function staffProfileLabel(role: unknown, profile?: unknown) {
  if (isCorporateProfile(profile) && corporateAccessRole(profile) === role) return corporateProfiles[profile];
  if (role === 'ADMIN') return corporateProfiles.SUPERADMIN;
  return role === 'SOPORTE' ? 'Soporte' : 'Cliente';
}
