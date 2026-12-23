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

export function mustAssignCommercialExecutive(user: StaffAccess) {
  return user.rol === 'SOPORTE' &&
    (user.perfil_corporativo === 'JEFE' || user.perfil_corporativo === 'LIDER_CORPORATIVO');
}

export function canViewCommercialTeam(user: StaffAccess) {
  return user.rol === 'ADMIN' || mustAssignCommercialExecutive(user);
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

export function commercialAccountOwnerSql(user: StaffAccess, alias = '') {
  const prefix = alias ? alias + '.' : '';
  const advisor = prefix + 'agente_id';
  return isCommercialExecutive(user)
    ? `CASE WHEN ${prefix}asignada_por_equipo=1 THEN ${advisor} ELSE ${prefix}cuenta_creada_por END`
    : advisor;
}

export function commercialAccountOwnerId(user: StaffAccess, advisor: unknown, creator: unknown, assignedByTeam: unknown) {
  return isCommercialExecutive(user) && !assignedByTeam ? creator : advisor;
}

export const pendingStoreOpportunitySql = "o.asesor_id IS NULL AND NULLIF(o.tienda,'') IS NOT NULL";
export const executiveOpportunitySql = `NOT (${pendingStoreOpportunitySql})`;
export const delegatedOpportunitySql = "(o.asignada_por_equipo=1 OR NULLIF(o.tienda,'') IS NOT NULL)";
export const corporateExecutivesSql = "rol='SOPORTE' AND perfil_corporativo='EJECUTIVO_CORP'";

export function commercialOpportunityOwnerSql(user: StaffAccess) {
  return isCommercialExecutive(user)
    ? `CASE WHEN ${delegatedOpportunitySql} THEN o.asesor_id ELSE o.creada_por END`
    : 'o.asesor_id';
}

export function commercialOpportunityOwnerId(user: StaffAccess, advisor: unknown, creator: unknown, store: unknown, assignedByTeam?: unknown) {
  return isCommercialExecutive(user) && !store && !assignedByTeam ? creator : advisor;
}

export function canEditCommercialOpportunity(user: StaffAccess & { id: number }, advisor: unknown, creator: unknown, store: unknown, assignedByTeam?: unknown) {
  return canEditCommercialRecord(user, advisor, creator, store || assignedByTeam);
}

export function canEditCommercialRecord(user: StaffAccess & { id: number }, ownerId: unknown, creatorId?: unknown, assignedByTeam?: unknown) {
  return user.rol === 'ADMIN' || (user.rol === 'SOPORTE' &&
    user.id === Number(commercialAccountOwnerId(user, ownerId, creatorId, assignedByTeam)));
}

export function staffProfileLabel(role: unknown, profile?: unknown) {
  if (isCorporateProfile(profile) && corporateAccessRole(profile) === role) return corporateProfiles[profile];
  if (role === 'ADMIN') return corporateProfiles.SUPERADMIN;
  return role === 'SOPORTE' ? 'Soporte' : 'Cliente';
}
