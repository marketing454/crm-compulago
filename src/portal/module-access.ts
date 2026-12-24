import { canManageCommercialGoals, isManagedCorporateProfile, isSuperAdmin } from './corporate-profiles';

type ModuleAccess = {
  rol: string;
  perfil_corporativo?: string | null;
  secciones_ocultas?: readonly string[];
};

export const profileModuleCatalog = [
  { key: 'dashboard', label: 'Dashboard', sections: [] },
  { key: 'metas', label: 'Metas comerciales', sections: [] },
  { key: 'cuentas', label: 'Cuentas', sections: [
    { key: 'cuentas.listado', label: 'Listado de cuentas' },
    { key: 'cuentas.estado', label: 'Estado (Pipeline)' },
  ] },
  { key: 'oportunidades', label: 'Oportunidades', sections: [
    { key: 'oportunidades.listado', label: 'Listado de oportunidades' },
    { key: 'oportunidades.forecast', label: 'Forecast (Pipeline)' },
    { key: 'oportunidades.b2b', label: 'B2B Store' },
  ] },
  { key: 'calendario', label: 'Calendario', sections: [
    { key: 'calendario.agenda', label: 'Agenda comercial' },
    { key: 'calendario.actividades', label: 'Actividades' },
  ] },
  { key: 'informes', label: 'Informes', sections: [
    { key: 'informes.oportunidades', label: 'Informes de oportunidades' },
    { key: 'informes.cuentas', label: 'Informes de cuentas' },
  ] },
  { key: 'plp', label: 'PLP', sections: [] },
  { key: 'soporte', label: 'Soporte', sections: [
    { key: 'soporte.tickets', label: 'Tickets' },
    { key: 'soporte.plantillas', label: 'Respuestas rápidas' },
  ] },
  { key: 'solicitudes', label: 'Solicitudes de acceso', sections: [] },
  { key: 'configuracion', label: 'Configuración de la cuenta', sections: [] },
] as const;

export const profileModuleKeys: readonly string[] =
  profileModuleCatalog.flatMap(({ key, sections }) => [key, ...sections.map((section) => section.key)]);

export function hiddenProfileSections(value: unknown): string[] {
  if (typeof value === 'string') value = JSON.parse(value) as unknown;
  if (!Array.isArray(value)) throw new Error('Configuración de visibilidad no válida.');
  return profileModuleKeys.filter((key) => value.includes(key));
}

export function canSeeSection(user: ModuleAccess, key: string) {
  if (user.rol !== 'SOPORTE' || !isManagedCorporateProfile(user.perfil_corporativo)) return true;
  const parent = key.split('.')[0];
  return !user.secciones_ocultas?.some((section) => section === parent || section === key);
}

export function canSeeAccounts(user: ModuleAccess) {
  return canSeeSection(user, 'cuentas.listado') || canSeeSection(user, 'cuentas.estado');
}

export function canSeeOpportunities(user: ModuleAccess) {
  return canSeeSection(user, 'oportunidades.listado') || canSeeSection(user, 'oportunidades.forecast');
}

export function canVisitModulePath(user: ModuleAccess, url: string) {
  let path: string;
  try {
    path = decodeURIComponent(url.split(/[?#]/, 1)[0]).replace(/\/+$/, '');
  } catch {
    return false;
  }
  if (path === '/permisos-perfil') return isSuperAdmin(user);
  if (path === '/app/oportunidades/forecast/historial' || path === '/app/cuentas/estado/historial') {
    return isSuperAdmin(user);
  }
  if (path === '/metas-comerciales') return canManageCommercialGoals(user) && canSeeSection(user, 'metas');
  if (path === '/dashboard') return canSeeSection(user, 'dashboard');
  if (path === '/app/cuentas/estado/oportunidades') {
    return canSeeSection(user, 'cuentas.estado') && canSeeSection(user, 'oportunidades.listado');
  }
  if (path === '/app/cuentas/estado' || path.startsWith('/app/cuentas/estado/')) return canSeeSection(user, 'cuentas.estado');
  if (path.startsWith('/clientes/') || path === '/portal/clientes/consultar-documento' || path === '/portal/clientes/alta-rapida') {
    return canSeeAccounts(user);
  }
  if (path === '/portal/clientes' || path === '/portal/clientes/exportar') return canSeeSection(user, 'cuentas.listado');
  if (path === '/app/oportunidades/b2b-store' || path.startsWith('/app/oportunidades/b2b-store/')) {
    return (user.rol === 'ADMIN' || user.rol === 'SOPORTE') && canSeeSection(user, 'oportunidades.b2b');
  }
  if (path === '/app/oportunidades' || path === '/app/oportunidades/forecast' || path.startsWith('/app/oportunidades/forecast/')) {
    return canSeeSection(user, 'oportunidades.forecast');
  }
  if (path === '/portal/oportunidades' || path === '/portal/oportunidades/exportar') return canSeeSection(user, 'oportunidades.listado');
  if (path === '/app/calendario') return canSeeSection(user, 'calendario.agenda');
  if (path === '/app/calendario/actividades') return canSeeSection(user, 'calendario.actividades');
  if (path.startsWith('/app/calendario/')) {
    return canSeeSection(user, 'calendario.agenda') || canSeeSection(user, 'calendario.actividades');
  }
  if (path === '/app/informes') return canSeeSection(user, 'informes.oportunidades');
  if (path === '/app/informes/cuentas') return canSeeSection(user, 'informes.cuentas');
  if (path === '/plp' || path.startsWith('/app/plp') || path === '/beneficios') return canSeeSection(user, 'plp');
  if (path === '/tickets/plantillas') return canSeeSection(user, 'soporte.plantillas');
  if (path === '/tickets/nuevo') return canSeeAccounts(user) && canSeeSection(user, 'soporte.tickets');
  if (path === '/tickets' || path.startsWith('/tickets/')) return canSeeSection(user, 'soporte.tickets');
  if (path === '/portal/registros') return canSeeSection(user, 'solicitudes');
  if (path === '/perfil') return canSeeSection(user, 'configuracion');
  return true;
}
