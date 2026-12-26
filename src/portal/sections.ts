import type { User } from './portal.store';
import { isPlpHibernating, plpSections } from '../loyalty/plp-access';
import { canViewCommercialTeam, commercialAccountOwnerSql, commercialOpportunityOwnerSql, delegatedOpportunitySql, executiveOpportunitySql, isCommercialExecutive, isSuperAdmin } from './corporate-profiles';
import { canVisitModulePath } from './module-access';
import { forecastStageStates, opportunityAge, opportunityBillingDay, opportunityCreatedDay, opportunityGroups, type OpportunityStage } from './opportunities';

export interface ModuleSubItem {
  slug: string;
  label: string;
  icon: string;
  href: string;
  description: string;
  sidebar?: boolean;
}

export interface ModuleGroup {
  key: 'dashboard' | 'metas' | 'cuentas' | 'oportunidades' | 'informes' | 'calendario' | 'plp' | 'usuarios' | 'permisos' | 'configuracion';
  label: string;
  icon: string;
  href: string;
  description: string;
  adminOnly?: boolean;
  items?: ModuleSubItem[];
}

export const moduleGroups: ModuleGroup[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    icon: 'LayoutDashboard',
    href: '/dashboard',
    description: 'Resumen de la actividad comercial.',
  },
  {
    key: 'metas',
    label: 'Metas comerciales',
    icon: 'Goal',
    href: '/metas-comerciales',
    description: 'Metas del equipo y de los ejecutivos corporativos.',
  },
  {
    key: 'cuentas',
    label: 'Cuentas',
    icon: 'Briefcase',
    href: '/portal/clientes',
    description: 'Gestión de empresas, contactos y seguimiento comercial.',
    items: [
      {
        slug: 'estado',
        label: 'Estado (Pipeline)',
        icon: 'Columns3',
        href: '/app/cuentas/estado',
        description: 'Cuentas agrupadas por estado comercial.',
        sidebar: true,
      },
    ],
  },
  {
    key: 'oportunidades',
    label: 'Oportunidades',
    icon: 'Target',
    href: '/portal/oportunidades',
    description: 'Reporte de oportunidades de asesores de tienda, trazabilidad GAP, pipeline y forecast.',
    items: [
      {
        slug: 'forecast',
        label: 'Forecast (Pipeline)',
        icon: 'TrendingUp',
        href: '/app/oportunidades/forecast',
        description: 'Proyección de ventas por prioridad, plazo y período fiscal.',
        sidebar: true,
      },
      {
        slug: 'b2b-store',
        label: 'B2B Store',
        icon: 'Store',
        href: '/app/oportunidades/b2b-store',
        description: 'Oportunidades de tienda pendientes de asignación.',
        sidebar: true,
      },
    ],
  },
  {
    key: 'calendario',
    label: 'Calendario',
    icon: 'CalendarDays',
    href: '/app/calendario',
    description: 'Agenda comercial, citas con clientes y recordatorios de seguimiento.',
    items: [
      {
        slug: '',
        label: 'Agenda comercial',
        icon: 'CalendarDays',
        href: '/app/calendario',
        description: 'Vista mensual y semanal de reuniones y hitos comerciales.',
      },
      {
        slug: 'actividades',
        label: 'Actividades',
        icon: 'CalendarClock',
        href: '/app/calendario/actividades',
        description: 'Tareas programadas, llamadas y vencimientos por responsable.',
      },
    ],
  },
  {
    key: 'informes',
    label: 'Informes',
    icon: 'ChartColumn',
    href: '/app/informes',
    description: 'Reportes ejecutivos, analítica de conversión y desempeño por cuenta y oportunidad.',
    items: [
      {
        slug: '',
        label: 'Informes de oportunidades',
        icon: 'FileBarChart2',
        href: '/app/informes',
        description: 'Indicadores de conversión, embudo y velocidad de cierre.',
      },
      {
        slug: 'cuentas',
        label: 'Informes de cuentas',
        icon: 'ChartSpline',
        href: '/app/informes/cuentas',
        description: 'Análisis de cartera, actividad comercial y crecimiento por cuenta.',
      },
    ],
  },
  {
    key: 'plp',
    label: 'PLP',
    icon: 'Crown',
    href: '/plp',
    description: 'Programa de fidelización Compulago VIP, tickets y beneficios.',
  },
  {
    key: 'usuarios',
    label: 'Usuarios',
    icon: 'Users',
    href: '/portal/usuarios',
    adminOnly: true,
    description: 'Administración de usuarios internos (administradores y agentes), departamentos, accesos y auditoría.',
  },
  {
    key: 'permisos',
    label: 'Permisos por perfil',
    icon: 'ShieldCheck',
    href: '/permisos-perfil',
    description: 'Visibilidad de módulos y secciones por perfil.',
    adminOnly: true,
  },
  {
    key: 'configuracion',
    label: 'Configuración',
    icon: 'Settings',
    href: '/perfil',
    description: 'Datos de la cuenta y contraseña.',
  },
];

export function visibleModuleGroups(user: Pick<User, 'rol' | 'perfil_corporativo' | 'secciones_ocultas'>) {
  return moduleGroups.flatMap((group) => {
    if (group.key === 'permisos' && !isSuperAdmin(user)) return [];
    if (group.key === 'plp' && isPlpHibernating() && user.rol !== 'ADMIN') return [];
    if (user.rol === 'CLIENTE' && group.key !== 'configuracion' && group.key !== 'plp') return [];
    if (group.adminOnly && user.rol !== 'ADMIN') return [];
    const items = group.items?.filter((item) => canVisitModulePath(user, item.href));
    const href = canVisitModulePath(user, group.href) ? group.href : items?.[0]?.href;
    return href ? [{ ...group, href, items }] : [];
  });
}

export const companyTypes = ['SoHo', 'PyME', 'TPyME', 'ESI', 'Especialistas'];
export const verticalSegments = [
  'EDUCACIÓN', 'SALUD', 'POS & ROOM', 'INDUSTRIA', 'COMERCIO',
  'FINANCIERO', 'CONSTRUCCIÓN', 'PORTUARIO', 'OTRO',
];
export const segmentLabels: Record<string, string> = { 'POS & ROOM': 'POS And Rooms', OTRO: 'Otros' };
export const accountStatuses = [
  'NUEVO',
  'APERTURA',
  'REACTIVACIÓN',
  'RECORDACIÓN',
  'SEGUIMIENTO',
  'FORECAST',
];
export const contactRoles = ['GERENCIA', 'COMPRAS', 'IT', 'ADMINISTRATIVO', 'COMERCIAL', 'OTRO'];

export const compulagoStores: { city: string; stores: string[] }[] = [
  {
    city: 'Cartagena',
    stores: [
      'Cartagena · Sede Principal Cartagena',
      'Cartagena · Sede Centro Uno TOO',
      'Cartagena · Sede La Plazuela In',
      'Cartagena · Sede Paseo de la Castellana',
    ],
  },
  {
    city: 'Montería',
    stores: ['Montería · Sede Centro', 'Montería · Alamedas'],
  },
  {
    city: 'Santa Marta',
    stores: ['Santa Marta · Ocean Mall', 'Santa Marta · Plazuela 23'],
  },
  {
    city: 'Valledupar',
    stores: ['Valledupar · Sede Principal Valledupar'],
  },
  {
    city: 'Riohacha',
    stores: ['Riohacha · Suchiimma'],
  },
  {
    city: 'Otros canales',
    stores: ['Canal Web / Corporativo'],
  },
];
export const allCompulagoStores = compulagoStores.flatMap((g) => g.stores);

export const opportunityProfiles = ['ADMINISTRATIVO', 'COMPRAS', 'IT', 'COMERCIAL'];

export const categories = [
  'Datacenter/Servidores',
  'Conectividad',
  'Computo',
  'Proteccion y Seguridad',
  'Impresion',
  'Software',
  'Imagen y video',
  'OTROS',
];
export const states = ['ABIERTO', 'EN PROCESO', 'PRIORIDAD', 'ESCALADO', 'FINALIZADO'];
export const isClosed = (state: string) => ['CERRADO', 'FINALIZADO'].includes(state);

export interface SectionFilter {
  cliente?: number;
  agente?: number;
  departamento?: number;
  usuario?: number;
  nivel?: string;
  rol?: string;
  estado?: string;
  etapa?: OpportunityStage;
  grupo?: keyof typeof opportunityGroups;
  desde?: string;
  hasta?: string;
  categoria?: string;
  tipo_empresa?: string;
  segmento?: string;
  tipo_cuenta?: string;
  cuenta?: string;
}

export function opportunityListScope(user: Pick<User, 'id' | 'rol' | 'perfil_corporativo'>, filter: SectionFilter) {
  const where = [executiveOpportunitySql];
  const params: (number | string)[] = [];
  const advisor = canViewCommercialTeam(user) ? filter.agente : user.id;
  const periodDay = filter.etapa === 'F' ? opportunityBillingDay : opportunityCreatedDay;
  for (const [column, value] of [
    [commercialOpportunityOwnerSql(user) + '=?', advisor],
    ['o.cliente_id=?', filter.cliente],
    ['o.estado=?', filter.estado],
    [periodDay + '>=?', filter.desde],
    [periodDay + '<=?', filter.hasta],
    ['c.segmento_vertical=?', filter.categoria],
  ] as const) {
    if (!value) continue;
    where.push(column);
    params.push(value);
  }
  if (filter.etapa) {
    const states = forecastStageStates[filter.etapa];
    where.push(`o.estado IN (${states.map(() => '?').join(',')})`);
    params.push(...states);
  }
  if (filter.grupo) {
    const group = opportunityGroups[filter.grupo];
    where.push(`o.estado ${group.exclude ? 'NOT IN' : 'IN'} (${group.states.map(() => '?').join(',')})`);
    params.push(...group.states);
  }
  return { where: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
}

export function commercialOpportunityAccount(user: Pick<User, 'rol' | 'perfil_corporativo'>) {
  const personal = isCommercialExecutive(user);
  return {
    join: 'LEFT JOIN usuarios c ON c.id=o.cliente_id' + (personal ? ' AND (' + commercialAccountOwnerSql(user, 'c') + ')=(' + commercialOpportunityOwnerSql(user) + ')' : ''),
    name: personal ? `COALESCE(NULLIF(c.nombre_empresa,''),c.nombre,CASE WHEN ${delegatedOpportunitySql} THEN o.razon_social ELSE 'Cuenta fuera de tu cartera' END)`
      : "COALESCE(NULLIF(c.nombre_empresa,''),c.nombre,o.razon_social)",
    nit: personal ? `COALESCE(c.tax_id,CASE WHEN ${delegatedOpportunitySql} THEN NULLIF(o.nit_cc,'') END)`
      : "COALESCE(c.tax_id,NULLIF(o.nit_cc,''))",
  };
}

export function sections(user: User, filter: SectionFilter = {}) {
  const admin = user.rol === 'ADMIN';
  const support = user.rol === 'SOPORTE';
  const team = canViewCommercialTeam(user);
  const plpActive = !isPlpHibernating();
  const sections: Record<string, { title: string; icon: string; sql: string; params?: (number | string)[] }> =
    {};
  if (admin || support) {
    const where = ["rol='CLIENTE'"];
    const params: (number | string)[] = [];
    if (!team) {
      where.push(commercialAccountOwnerSql(user) + '=?');
      params.push(user.id);
    } else if (filter.agente) {
      where.push('agente_id=?');
      params.push(filter.agente);
    }
    if (plpActive && filter.nivel) {
      where.push('nivel=?');
      params.push(filter.nivel);
    }
    if (filter.tipo_empresa) {
      where.push('tipo_empresa=?');
      params.push(filter.tipo_empresa);
    }
    if (filter.segmento) {
      where.push('segmento_vertical=?');
      params.push(filter.segmento);
    }
    if (filter.tipo_cuenta) {
      where.push('tipo_cuenta=?');
      params.push(filter.tipo_cuenta);
    }
    if (filter.cuenta) {
      where.push('(LOCATE(?,tax_id)>0 OR LOCATE(?,nombre)>0 OR LOCATE(?,nombre_empresa)>0)');
      params.push(filter.cuenta, filter.cuenta, filter.cuenta);
    }
    sections.clientes = {
      title: team ? 'Cuentas' : 'Mis cuentas',
      icon: 'Building2',
      sql:
        "SELECT id _id,id _cliente,agente_id _agente,(SELECT a.nombre FROM usuarios a WHERE a.id=usuarios.agente_id) Agente,nombre Cuenta,nombre_empresa Empresa,tax_id NIT,tipo_empresa Tipo,segmento_vertical Segmento,tipo_cuenta `Estado de cuenta`,fuente_contacto Fuente,etiquetas Etiquetas,COALESCE((SELECT ct.correo FROM cuenta_contactos ct WHERE ct.cuenta_id=usuarios.id AND ct.correo IS NOT NULL ORDER BY ct.id LIMIT 1),email) Correo,telefono Teléfono," +
        (plpActive ? 'nivel Nivel,nivel_proyectado Proyección,' : '') +
        " (SELECT COUNT(*) FROM tickets t WHERE t.usuario_id=usuarios.id AND t.estado NOT IN ('CERRADO','FINALIZADO')) Tickets FROM usuarios WHERE " +
        where.join(' AND ') +
        ' ORDER BY nombre',
      params,
    };
    const opportunityScope = opportunityListScope(user, filter);
    const account = commercialOpportunityAccount(user);
    sections.oportunidades = {
      title: 'Oportunidades',
      icon: 'Target',
      sql:
        `SELECT o.id _id,c.id _cliente,o.asesor_id _agente,o.creada_por _autor,o.tienda _tienda,o.asignada_por_equipo _asignada_equipo,${opportunityAge} _dias,o.id ID,
          ${account.nit} NIT,${account.name} Cuenta,
          o.valor_estimado Valor,DATE_FORMAT(${opportunityCreatedDay},'%d/%m/%Y') \`Fecha de creación\`,
          o.estado Estado,o.lineas_solucion Soluciones,o.descripcion Descripción,o.fecha_cierre \`Fecha estimada de cierre\`,
          o.orden_compra \`Número de orden de compra\`,o.orden_ensamble \`Número de orden de ensamble\`,o.fecha_facturacion \`Fecha de facturación\`,o.numero_factura \`Número de factura\`,o.motivo_perdida \`Motivo de pérdida\`,
          u.nombre Ejecutivo
          FROM oportunidades o LEFT JOIN usuarios u ON u.id=o.asesor_id ${account.join} ` +
        opportunityScope.where + ' ' +
        'ORDER BY o.id DESC',
      params: opportunityScope.params,
    };
  }
  if (support) {
    sections.registros = {
      title: 'Solicitudes de acceso',
      icon: 'UserPlus',
      sql: `SELECT (SELECT u.id FROM usuarios u WHERE u.email=r.email AND u.rol='CLIENTE' AND ${commercialAccountOwnerSql(user, 'u')}=? LIMIT 1) _cliente,r.nombre_empresa Empresa,r.email Correo,r.rol_solicitado Perfil,r.estado Estado FROM solicitudes_registro r WHERE r.solicitante_id=? ORDER BY r.id DESC`,
      params: [user.id, user.id],
    };
  }
  if (admin) {
    const userWhere = ["rol IN ('ADMIN','SOPORTE')"];
    const userParams: (number | string)[] = [];
    if (filter.departamento) {
      userWhere.push('departamento_id=?');
      userParams.push(filter.departamento);
    }
    if (filter.rol) {
      userWhere.push('rol=?');
      userParams.push(filter.rol);
    }
    sections.usuarios = {
      title: 'Usuarios',
      icon: 'Users',
      sql:
        "SELECT id _id,CASE WHEN rol='SOPORTE' THEN id END _agente,departamento_id _departamento,perfil_corporativo _perfil,nombre Usuario,rol Rol,email Correo,telefono Teléfono,(SELECT nombre FROM departamentos WHERE id=usuarios.departamento_id) Departamento,(SELECT COUNT(*) FROM usuarios c WHERE c.rol='CLIENTE' AND c.agente_id=usuarios.id) Cuentas,(SELECT COUNT(*) FROM tickets t WHERE t.soporte_id=usuarios.id AND t.estado NOT IN ('CERRADO','FINALIZADO')) Tickets FROM usuarios WHERE " +
        userWhere.join(' AND ') +
        " ORDER BY FIELD(rol,'ADMIN','SOPORTE'), nombre",
      params: userParams,
    };
    sections.agentes = {
      title: 'Agentes',
      icon: 'Headset',
      sql:
        "SELECT id _id,id _agente,departamento_id _departamento,nombre Agente,email Correo,telefono Teléfono,(SELECT nombre FROM departamentos WHERE id=usuarios.departamento_id) Departamento,(SELECT COUNT(*) FROM usuarios c WHERE c.rol='CLIENTE' AND c.agente_id=usuarios.id) Clientes,(SELECT COUNT(*) FROM tickets t WHERE t.soporte_id=usuarios.id AND t.estado NOT IN ('CERRADO','FINALIZADO')) Tickets FROM usuarios WHERE rol='SOPORTE' " +
        (filter.departamento ? 'AND departamento_id=? ' : '') +
        'ORDER BY nombre',
      params: filter.departamento ? [filter.departamento] : [],
    };
    sections.departamentos = {
      title: 'Departamentos',
      icon: 'Building2',
      sql: "SELECT id _id,id _departamento,nombre Departamento,(SELECT COUNT(*) FROM usuarios u WHERE u.rol='SOPORTE' AND u.departamento_id=departamentos.id) Agentes,(SELECT COUNT(*) FROM tickets t WHERE t.departamento_id=departamentos.id AND t.estado NOT IN ('CERRADO','FINALIZADO')) Tickets FROM departamentos ORDER BY nombre",
    };
    sections.registros = {
      title: 'Solicitudes de acceso',
      icon: 'UserPlus',
      sql: "SELECT r.id _id,(SELECT u.id FROM usuarios u WHERE u.email=r.email AND u.rol='CLIENTE' LIMIT 1) _cliente,r.solicitante_id _agente,r.nombre_empresa Empresa,r.nit_cedula Documento,r.email Correo,r.rol_solicitado Perfil,(SELECT a.nombre FROM usuarios a WHERE a.id=r.solicitante_id AND a.rol='SOPORTE') Solicitante,r.estado Estado FROM solicitudes_registro r ORDER BY r.id DESC",
    };
    const approvalWhere = ["s.tipo_cambio='NIVEL'"];
    const approvalParams: (number | string)[] = [];
    if (filter.cliente) {
      approvalWhere.push('s.usuario_id=?');
      approvalParams.push(filter.cliente);
    }
    if (filter.agente) {
      approvalWhere.push('s.solicitante_id=?');
      approvalParams.push(filter.agente);
    }
    sections.aprobaciones = {
      title: 'Aprobaciones',
      icon: 'ListChecks',
      sql:
        'SELECT s.id _id,s.usuario_id _cliente,s.solicitante_id _agente,u.nombre Cliente,sol.nombre Solicitante,s.tipo_cambio Cambio,s.valor_anterior Anterior,s.valor_nuevo Nuevo,s.comentario_admin Motivo,s.estado Estado FROM solicitudes_cambio s JOIN usuarios u ON u.id=s.usuario_id LEFT JOIN usuarios sol ON sol.id=s.solicitante_id ' +
        'WHERE ' + approvalWhere.join(' AND ') + ' ' +
        'ORDER BY s.id DESC',
      params: approvalParams,
    };
    sections.catalogo = {
      title: 'Beneficios VIP',
      icon: 'Gift',
      sql: "SELECT b.id _id,b.nombre Beneficio,b.descripcion Descripción,GROUP_CONCAT(n.nivel ORDER BY FIELD(n.nivel,'PLATA','ORO','DIAMANTE')) Niveles,(SELECT COUNT(*) FROM usuario_beneficios ub WHERE ub.beneficio_id=b.id) Individuales FROM beneficios b LEFT JOIN beneficios_nivel n ON b.id=n.beneficio_id GROUP BY b.id,b.nombre,b.descripcion",
    };
    sections.auditoria = {
      title: 'Auditoría',
      icon: 'History',
      sql:
        "SELECT a.id _id,a.user_id _usuario,u.rol _rol,a.created_at Fecha,COALESCE(u.nombre,'Público') Usuario,a.event_type Evento,a.description Descripción FROM audit_logs a LEFT JOIN usuarios u ON u.id=a.user_id " +
        (filter.usuario ? 'WHERE a.user_id=? ' : '') +
        'ORDER BY a.id DESC',
      params: filter.usuario ? [filter.usuario] : [],
    };
  }
  sections.noticias = {
    title: 'Noticias',
    icon: 'Newspaper',
    sql:
      'SELECT id _id,estado Estado,titulo Título,categoria Categoría,resumen Resumen,contenido Contenido FROM noticias ' +
      (admin ? '' : "WHERE estado='publicado' ") +
      'ORDER BY id DESC',
  };
  if (!plpActive) for (const key of plpSections) delete sections[key];
  return sections;
}

export function currentPeriod() {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts();
  const month = Number(date.find((part) => part.type === 'month')!.value);
  return {
    year: Number(date.find((part) => part.type === 'year')!.value),
    semester: month <= 6 ? 'H1' : 'H2',
  };
}
