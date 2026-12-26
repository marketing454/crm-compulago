import { commercialPriorities } from './commercial-priorities';
import { activityTypes, type ActivityType } from './calendar';
import { icons } from 'lucide';
import { isPlpHibernating, plpSections } from '../loyalty/plp-access';
import { canCreateCommercialAccount, canEditCommercialOpportunity, canEditCommercialRecord, canViewCommercialTeam, commercialAccountOwnerId, commercialOpportunityOwnerId, corporateProfiles, isB2BStoreExecutive, isCommercialExecutive, isCorporateProfile, isSuperAdmin, staffProfileLabel } from './corporate-profiles';
import { User, Ticket, Benefit, PortalStore } from './portal.store';
import { canSeeAccounts, canSeeOpportunities, canVisitModulePath } from './module-access';
import {
  accountStatuses,
  companyTypes,
  contactRoles,
  isClosed,
  ModuleGroup,
  visibleModuleGroups,
  ModuleSubItem,
  segmentLabels,
  sections,
  states,
  verticalSegments,
} from './sections';
import {
  canonicalOpportunitySolution, isActiveForecastOpportunity, isInvoicedForecastOpportunity, isInvoicedOpportunityInPeriod, isMonthlyInvoicedScope, isWonOpportunity,
  forecastStageStates, opportunityCurrentMonth, opportunityMonthLabel, opportunityProbability, opportunityStateLabel, opportunityWorkflow, savedOpportunitySolutions, type OpportunityStage,
} from './opportunities';

export function escapeHtml(value: unknown) {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return String(value ?? '').replace(/[&<>"']/g, (c) => entities[c]);
}
const e = escapeHtml;
const cop = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
export const money = (amount: number | `${number}`) => '$' + cop.format(amount);
export function icon(name: string) {
  const paths = icons[name as keyof typeof icons];
  return `<svg class="icon" data-icon="${name}" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">${paths
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([k, v]) => `${k}="${v}"`)
          .join(' ')}/>`,
    )
    .join('')}</svg>`;
}
export function checkbox(attributes: string, checked = false) {
  return `<span class="task-checkbox"><input type="checkbox" ${attributes}${checked ? ' checked' : ''}><span class="task-checkbox-box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path class="task-checkbox-check" pathLength="1" d="M5 12.5L10 17.5L19 7.5"/><path class="task-checkbox-mixed" d="M5 12h14"/></svg></span></span>`;
}

export function labeledCheckbox(label: string, attributes: string, checked = false, className = 'check') {
  return `<label class="${className} task-checkbox-label">${checkbox(attributes, checked)}<span class="task-checkbox-text"><span>${e(label)}</span></span></label>`;
}

export function page(title: string, content: string, commercial = false) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)} · CRM Compulago Corporativo</title><link rel="icon" type="image/png" href="/public/favicon-crm.png"><link rel="apple-touch-icon" href="/public/favicon-crm.png"><link rel="stylesheet" href="/public/portal.css">${commercial ? '<link rel="stylesheet" href="/public/dashboard.css">' : ''}<link rel="stylesheet" href="/public/portal-select.css"><link rel="stylesheet" href="/public/portal-date.css"><script defer src="/public/portal.js"></script><script defer src="/public/portal-select.js"></script><script defer src="/public/portal-date.js"></script></head><body>${content}</body></html>`;
}
const logo = '<img class="logo" src="/public/logo-crm-blanco.png" alt="Compulago CRM">';
const csrf = (token: string) => `<input type="hidden" name="csrf" value="${e(token)}">`;
export function signinPage(title: string, form: string) {
  return page(
    title,
    `<main class="signin">
      <section class="cover" aria-labelledby="crm-title">
        <img class="cover-photo" src="/public/crm-equipo-comercial.webp" width="1440" height="960" alt="">
        ${logo}
        <div class="cover-copy">
          <h1 id="crm-title">CRM Compulago <span>Corporativo</span></h1>
          <p>Gestiona cuentas corporativas y da seguimiento a tus oportunidades comerciales.</p>
        </div>
      </section>
      <section class="access" aria-labelledby="signin-title">
        ${form}
      </section>
    </main>`,
  );
}

export function passwordInput(autocomplete: 'current-password' | 'new-password', maxlength: number, minlength?: number) {
  return `<span class="password"><input name="password" type="password" required autocomplete="${autocomplete}" placeholder="Tu contraseña" maxlength="${maxlength}"${minlength ? ' minlength="' + minlength + '"' : ''}><button type="button" aria-label="Mostrar contraseña" id="show">${icon('Eye')}</button></span>`;
}

export function loginPage(token: string, error = '', notice = '') {
  return signinPage('Ingreso', `<form method="post" action="/login">
          <h2 id="signin-title">Bienvenido de nuevo</h2>
          <p>Ingresa con tu cuenta corporativa.</p>
          ${notice ? `<p class="notice" role="status">${e(notice)}</p>` : ''}${error ? `<p role="alert">${e(error)}</p>` : ''}${csrf(token)}
          <label>Correo electrónico<input name="email" type="email" placeholder="nombre@empresa.com" required autocomplete="username" maxlength="254"></label>
          <label>Contraseña${passwordInput('current-password', 256)}</label>
          <button>Ingresar al CRM ${icon('ArrowRight')}</button>
          <a href="/olvide-clave">¿Olvidaste tu contraseña?</a>
          <a href="/registro">Solicitar acceso</a>
          <a href="/contacto">Contacto comercial</a>
        </form>`);
}
export function forgotPasswordPage(token: string, sent = false, error = '') {
  return page(
    'Recuperar contraseña',
    `<main class="registration"><a href="/login">← Volver al ingreso</a><form class="card fields" method="post" action="/olvide-clave"><h1>Recuperar contraseña</h1>${error ? `<p role="alert">${e(error)}</p>` : ''}${
      sent
        ? '<p class="notice" role="status">Si el correo está registrado, enviamos un enlace para restablecer tu contraseña (válido por 30 minutos).</p>'
        : `<p>Ingresa el correo de tu cuenta y te enviaremos un enlace seguro para definir una nueva contraseña.</p>${csrf(token)}<label>Correo electrónico<input name="email" type="email" placeholder="nombre@empresa.com" required autocomplete="email" maxlength="254"></label><button>${icon('Mail')}Enviar enlace de recuperación</button>`
    }</form></main>`,
  );
}
export function resetPasswordPage(
  token: string,
  resetToken: string,
  valid: boolean,
  error = '',
  email = '',
) {
  return page(
    'Restablecer contraseña',
    `<main class="registration"><a href="/login">← Volver al ingreso</a><form class="card fields" method="post" action="/restablecer-clave/${e(resetToken)}"><h1>Definir nueva contraseña</h1>${error ? `<p role="alert">${e(error)}</p>` : ''}${
      !valid
        ? '<p role="alert">Este enlace de restablecimiento no es válido o ya expiró.</p><a class="btn" href="/olvide-clave">Solicitar un nuevo enlace</a>'
        : `<p>Cuenta: <b>${e(email)}</b></p>${csrf(token)}<label>Nueva contraseña · mínimo 8 caracteres con letras y números<input name="nueva" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label><label>Confirmar nueva contraseña<input name="confirmar" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label><button>${icon('KeyRound')}Guardar nueva contraseña</button>`
    }</form></main>`,
  );
}
export function comingSoonPage(group: ModuleGroup, item: ModuleSubItem, user?: User) {
  const siblings = (group.items ?? [])
    .filter((sub) => !sub.sidebar)
    .map(
      (sub) =>
        `<a class="soon-item ${sub.href === item.href ? 'active' : ''}" href="${sub.href}"><i>${icon(sub.icon)}</i><div><strong>${e(sub.label)}</strong><small>${e(sub.description)}</small></div><span class="soon-tag">Próximamente</span></a>`,
    )
    .join('');
  const defaultBack = isPlpHibernating() ? '/dashboard' : '/plp';
  const back = user && !canVisitModulePath(user, defaultBack) ? '/inicio' : defaultBack;
  const backLabel = back === '/inicio' ? 'Ir al inicio' : back === '/dashboard' ? 'Ir al dashboard' : 'Ir a PLP';
  return `<section class="soon-wrap"><article class="card soon-hero"><div class="soon-badge">${icon('Clock')}Próximamente</div><div class="soon-icon">${icon(item.icon)}</div><h1>${e(item.label)}</h1><p>${e(item.description)}</p><p class="soon-meta">Módulo perteneciente a <b>${e(group.label)}</b>. ${e(group.description)}</p><div class="soon-actions"><a class="btn" href="${back}">${icon('ArrowLeft')}${backLabel}</a></div></article>${siblings ? `<section class="soon-list"><h2>Vistas planificadas en ${e(group.label)}</h2><div class="soon-grid">${siblings}</div></section>` : ''}</section>`;
}

export function plpHibernationPage() {
  return `<section class="soon-wrap plp-hibernation" aria-labelledby="plp-hibernation-title">
    <article class="card soon-hero">
      <div class="soon-icon" aria-hidden="true">${icon('LockKeyhole')}</div>
      <h1 id="plp-hibernation-title">PLP en hibernación</h1>
      <p>El módulo está temporalmente deshabilitado. Volverá a estar disponible cuando se reactive.</p>
      <div class="soon-actions"><a class="btn" href="/dashboard">${icon('ArrowLeft')}Volver al dashboard</a></div>
    </article>
  </section>`;
}

export function authenticatedPage(
  title: string,
  user: User,
  token: string,
  content: string,
  path: string,
  toast?: {
    title?: string;
    text: string;
    variant?: 'default' | 'success' | 'error' | 'warning';
    tone?: 'ok' | 'info' | 'warn' | 'error';
    highlightTitle?: boolean;
  },
) {
  const client = user.rol === 'CLIENTE';
  const admin = user.rol === 'ADMIN';
  const plpActive = !isPlpHibernating();
  const commercial = !client && path === '/dashboard';
  const visibleGroups = visibleModuleGroups(user);
  const relatedGroups: Record<string, ModuleGroup['key']> = {
    '/portal/agentes': 'usuarios',
    '/portal/departamentos': 'usuarios',
    '/portal/registros': admin ? 'usuarios' : 'plp',
    '/portal/auditoria': 'usuarios',
  };
  const relatedKey = path.startsWith('/clientes/') && !client ? 'cuentas' : relatedGroups[path];
  const activeGroup = visibleGroups.find((group) =>
    group.key === relatedKey || group.href === path || group.items?.some((item) => item.href === path),
  ) ?? (plpActive ? visibleGroups.find((group) => group.key === 'plp') : undefined) ?? visibleGroups[0];
  const breadcrumb = path === '/tickets' || path.startsWith('/tickets/') ? 'Tickets' : activeGroup?.label ?? 'CRM';
  const contextLink = (href: string, name: string, symbol: string) =>
    canVisitModulePath(user, href)
      ? `<a href="${e(href)}"${path === href ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${e(name)}</span></a>`
      : '';
  const sidebarLink = (href: string, label: string, symbol: string, active = '') =>
    `<a class="crm-nav-link" href="${e(href)}" aria-label="${e(label)}" data-tip="${e(label)}"${active ? ` aria-current="${active}"` : ''}>${icon(symbol)}<span>${e(label)}</span></a>`;
  const sidebarItems = visibleGroups.filter((group) => group.key !== 'configuracion').map((group) => {
    const children = group.items?.filter((item) => item.sidebar) ?? [];
    const childActive = children.some((item) => item.href === path);
    const current = group.href === path ? 'page' : group === activeGroup && !childActive ? 'location' : '';
    const groupLink = sidebarLink(group.href, group.label, group.icon, current);
    if (!children.length) return `<li>${groupLink}</li>`;

    const expanded = group === activeGroup;
    const listId = 'sidebar-' + group.key;
    return `<li>
      <div class="crm-nav-row${childActive ? ' crm-nav-parent' : ''}">
        ${groupLink}
        <button type="button" class="crm-nav-toggle" aria-label="Submenú de ${e(group.label)}" aria-expanded="${expanded}" aria-controls="${listId}">${icon('ChevronDown')}</button>
      </div>
      <ul class="crm-nav-children" id="${listId}"${expanded ? '' : ' hidden'}>${children.map((item) => `<li>${sidebarLink(item.href, item.label, item.icon, path === item.href ? 'page' : '')}</li>`).join('')}</ul>
    </li>`;
  }).join('');
  const settings = visibleGroups.find((group) => group.key === 'configuracion');
  const settingsLink = settings ? sidebarLink(settings.href, settings.label, settings.icon, path === settings.href ? 'page' : '') : '';
  const home = canVisitModulePath(user, '/dashboard') ? '/dashboard' : '/inicio';
  const userSections = sections(user);
  const ticketsLink = contextLink('/tickets', client ? 'Mis tickets' : 'Tickets', 'Ticket');
  const plpLinks = plpActive ?
    contextLink('/plp', 'Resumen PLP', 'Crown') +
    ticketsLink +
    (client
      ? contextLink('/clientes/' + user.id, 'Mi ficha VIP', 'ContactRound') +
        contextLink('/beneficios', 'Mis beneficios', 'Gift')
      : '') +
    [...plpSections, ...(!admin && !client ? ['registros'] : [])]
      .filter((key) => Object.hasOwn(userSections, key))
      .map((key) => contextLink('/portal/' + key, userSections[key].title, userSections[key].icon))
      .join('') : '';
  const usuariosLinks = admin
    ? contextLink('/portal/usuarios', 'Todos los usuarios', 'Users') +
      contextLink('/portal/usuarios?rol=ADMIN', 'Administradores', 'ShieldCheck') +
      contextLink('/portal/usuarios?rol=SOPORTE', 'Agentes', 'Headset') +
      contextLink('/portal/departamentos', 'Departamentos', 'Building2') +
      contextLink('/portal/registros', 'Solicitudes de acceso', 'UserPlus') +
      contextLink('/portal/auditoria', 'Auditoría', 'History')
    : '';
  const contextual: Partial<Record<ModuleGroup['key'], string>> = {
    plp: plpLinks,
    usuarios: usuariosLinks,
  };
  const contextLinks = activeGroup && contextual[activeGroup.key];
  const secondaryNav = contextLinks && activeGroup
    ? `<nav class="module-links" aria-label="Accesos de ${e(activeGroup.label)}">${contextLinks}</nav>`
    : '';
  const initials = user.nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();
  const toastVariant = toast
    ? (toast.variant ?? (toast.tone === 'warn' ? 'warning' : toast.tone === 'error' ? 'error' : toast.tone === 'info' ? 'default' : 'success'))
    : 'default';
  const toastIconName = toastVariant === 'success'
    ? 'CircleCheck'
    : toastVariant === 'error'
      ? 'CircleAlert'
      : toastVariant === 'warning'
        ? 'TriangleAlert'
        : 'Info';
  const initialToast = toast
    ? `<div class="toast toast--${toastVariant}" data-variant="${toastVariant}" role="status"><div class="toast-main"><span class="toast-icon" aria-hidden="true">${icon(toastIconName)}</span><div class="toast-copy">${toast.title ? `<h3 class="toast-title${toast.highlightTitle ? ' is-highlighted' : ''}">${e(toast.title)}</h3>` : ''}<p class="toast-message">${e(toast.text)}</p></div></div><div class="toast-actions"><button type="button" class="toast-close" aria-label="Cerrar notificación">${icon('X')}</button></div></div>`
    : '';
  const allFinderLinks =
    visibleGroups.flatMap((group) => [
      contextLink(group.href, group.label, group.icon),
      ...(group.items ?? []).map((item) => contextLink(item.href, item.label, item.icon)),
    ]).join('') +
    usuariosLinks +
    (canVisitModulePath(user, '/tickets/nuevo') && (!client || user.agente_id) ? newTicket : '') +
    (!client
      ? (canSeeAccounts(user) ? contextLink('/portal/oportunidades?nuevo=1', 'Nueva oportunidad', 'Target') : '') +
        contextLink('/tickets/plantillas', 'Respuestas rápidas', 'ContactRound')
      : '') +
    (canCreateCommercialAccount(user) ? contextLink('/portal/clientes?nuevo=1', 'Crear cuenta', 'Building2') : '') +
    (admin ? contextLink('/portal/usuarios?nuevo=1', 'Crear usuario', 'UserPlus') : '') +
    (plpActive ? plpLinks : ticketsLink +
      (user.rol === 'SOPORTE' ? contextLink('/portal/registros', 'Solicitudes de acceso', 'UserPlus') : ''));
  const badge = `<i>${e(initials)}</i><div>${e(user.nombre)}<small>${client && plpActive ? 'Cliente VIP' : e(staffProfileLabel(user.rol, user.perfil_corporativo))}</small></div>`;
  const accountLink = settings ? `<a class="account" href="/perfil">${badge}${icon('ChevronDown')}</a>`
    : `<div class="account">${badge}</div>`;
  const notices = canVisitModulePath(user, '/tickets')
    ? `<a class="bell" aria-label="Avisos pendientes: ${user.pendientes}" href="/tickets#avisos">${icon('Bell')}${user.pendientes ? '<b>' + user.pendientes + '</b>' : ''}</a>`
    : '';
  return page(
    title,
    `<aside id="menu" class="crm-sidebar">
    <div class="crm-sidebar-head"><a href="${home}" aria-label="Compulago" class="brand">${logo}</a><button class="sidebar-control" id="fold" type="button" aria-label="Contraer menú lateral" aria-controls="menu">${icon('PanelLeftClose')}</button></div>
      <nav class="crm-navigation" aria-label="Módulos principales"><ul>${sidebarItems}</ul></nav>
      <div class="crm-sidebar-foot">
        ${settingsLink}
        <form method="post" action="/logout">${csrf(token)}<button class="crm-nav-link" aria-label="Cerrar sesión" data-tip="Cerrar sesión">${icon('LogOut')}<span>Cerrar sesión</span></button></form>
      </div>
    </aside>
 <button class="shade" aria-label="Cerrar menú"></button>
 <div class="workspace${commercial ? ' commercial-page' : ''}"><header><button class="sidebar-control" id="unfold" type="button" aria-label="Expandir menú lateral" aria-controls="menu">${icon('PanelLeftOpen')}</button><button class="sidebar-control" id="toggle" type="button" aria-label="Abrir menú lateral" aria-expanded="false" aria-controls="menu">${icon('PanelLeftOpen')}</button>${path === '/dashboard' ? `<span class="co-breadcrumb-icon">${icon('LayoutDashboard')}</span>` : ''}<span>${e(breadcrumb)}</span> ${icon('ChevronRight')} <b>${e(title)}</b><button id="launch" aria-label="Buscar módulos" aria-haspopup="dialog">${icon('Search')}<span>Buscar módulos</span><kbd>Ctrl K</kbd></button>${notices}${accountLink}</header>
 <main>${secondaryNav}${content}</main></div>
 <div id="toasts" data-position="bottom-right" aria-live="polite" aria-atomic="false">${initialToast}</div>
 <dialog id="detail-drawer" aria-labelledby="drawer-title"><div class="drawer-head"><div class="drawer-heading"><div class="drawer-title-row"><h2 id="drawer-title">Información</h2><span id="drawer-badge"></span></div><p id="drawer-sub"></p></div><button type="button" class="icon-btn" data-close aria-label="Cerrar panel">${icon('X')}</button></div><div class="drawer-body" id="drawer-body"></div><div class="drawer-foot" id="drawer-foot"></div></dialog>
 <dialog id="confirm-modal" aria-labelledby="confirm-title" aria-describedby="confirm-desc"><div class="confirm-box"><div class="confirm-head"><i class="confirm-icon">${icon('TriangleAlert')}</i><div><h2 id="confirm-title">Confirmar acción</h2><p id="confirm-desc">¿Deseas continuar con esta acción?</p></div></div><div class="confirm-actions"><button type="button" class="ghost" data-cancel>Cancelar</button><button type="button" class="danger" data-ok>Confirmar</button></div></div></dialog>
 <dialog id="finder" aria-label="Buscar módulos"><div class="find-bar">${icon('Search')}<input id="term" placeholder="Buscar módulos y acciones…" aria-label="Buscar módulos y acciones" autocomplete="off" autofocus><button aria-label="Cerrar búsqueda">${icon('X')}</button></div>
 <div class="results">${allFinderLinks}</div><p role="status" hidden>Sin coincidencias</p></dialog>`,
    commercial,
  );
}
function heading(title: string, action = '') {
  return `<div class="row heading"><h1>${e(title)}</h1>${action}</div>`;
}
function pipelineColumn({
  index, key, title, subtitle = '', filter, list, listText, accent, tint, count, cards, empty, value,
}: {
  index: number; key: string; title: string; subtitle?: string; filter: string; list: string; listText: string;
  accent: string; tint: string; count: number; cards: string; empty: string;
  value?: { label: string; total: number };
}) {
  const fullLabel = subtitle ? `${title} · ${subtitle}` : title;
  return `<section class="account-stage" aria-labelledby="account-stage-${index}" data-account-stage="${e(key)}" style="--stage-accent:${accent};--stage-tint:${tint}">
    <div class="account-stage-head">
      <div class="account-stage-title${subtitle ? ' has-subtitle' : ''}">
        ${subtitle
          ? `<div class="account-stage-heading"><div class="account-stage-code-row"><h2 id="account-stage-${index}">${e(title)}</h2><span class="account-stage-count" data-stage-count>${count}</span></div><small class="account-stage-subtitle">${e(subtitle)}</small></div>`
          : `<h2 id="account-stage-${index}">${e(title)}</h2><span class="account-stage-count" data-stage-count>${count}</span>`}
        <details class="account-stage-options" data-pipeline-popover>
          <summary class="pipeline-action" aria-label="Opciones de ${e(fullLabel)}" data-pipeline-tip="Opciones de ${e(fullLabel)}">${icon('Ellipsis')}</summary>
          <div class="account-stage-menu">
            <button type="button" data-filter-stage="${e(filter)}">Filtrar por esta etapa</button>
            ${list ? `<a href="${e(list)}">${listText}</a>` : ''}
          </div>
        </details>
      </div>
      ${value ? `<div class="account-stage-stats"><span>${value.label}</span><strong data-stage-amount>${money(value.total)}</strong></div>` : ''}
    </div>
    <ul data-stage-cards>${cards}</ul>
    <div class="account-stage-empty" data-stage-empty${count ? ' hidden' : ''}>${icon('Inbox')}<span>${empty}</span></div>
  </section>`;
}

function pipelineMove(id: number, origin: unknown, token: string, action: string, options: Record<string, string>, label: string) {
  return `<details class="pipeline-card-move">
    <summary class="pipeline-action" aria-label="${label}" data-pipeline-tip="${label}">${icon('ArrowLeftRight')}</summary>
    <form class="pipeline-move-form" data-account-move method="post" action="${action}">
      ${csrf(token)}<input type="hidden" name="id" value="${id}"><input type="hidden" name="origen" value="${e(origin)}">
      <label>Etapa de destino<select name="estado" required><option value="" disabled selected>Seleccionar</option>${Object.entries(options).map(([key, name]) => `<option value="${e(key)}">${e(name)}</option>`).join('')}</select></label>
      <button type="submit">Mover</button>
    </form>
  </details>`;
}

function pipelineCardField(key: string, label: string, value: unknown, hidden = false) {
  return `<div${hidden ? ' hidden' : ''}><dt>${label}</dt><dd data-card-field="${key}" title="${e(value || '—')}">${e(value || '—')}</dd></div>`;
}

function pipelineCardDetails(fields: string) {
  return `<details class="pipeline-card-details">
    <summary><span class="pipeline-details-closed">Ver detalles</span><span class="pipeline-details-open">Ocultar detalles</span>${icon('ChevronDown')}</summary>
    <dl>${fields}</dl>
  </details>`;
}

function pipelineQuickLink(href: string, label: string, symbol: string) {
  return `<a class="pipeline-action" href="${e(href)}" aria-label="${label}" data-pipeline-tip="${label}">${icon(symbol)}</a>`;
}

function pipelineBoard({
  forecast = false, editable, title, count, stages, stageOptions, filters, columns, list, primaryAction = '', endAction = '', serverFiltered = false, historyButton = '', groupToggle = '',
}: {
  forecast?: boolean; editable: boolean; title: string; count: number; stages: number;
  stageOptions: string; filters: string; columns: string; list: string; primaryAction?: string; endAction?: string; serverFiltered?: boolean; historyButton?: string; groupToggle?: string;
}) {
  const entity = forecast ? (count === 1 ? 'oportunidad' : 'oportunidades') : (count === 1 ? 'cuenta' : 'cuentas');
  const search = forecast ? 'Buscar cuenta, NIT o ID' : 'Buscar cuenta o NIT';
  const board = forecast ? 'pipeline-forecast' : 'pipeline-cuentas';
  return `<div class="account-pipeline-page">
    <div class="pipeline-heading">
      <div><h1>${title}</h1><p data-pipeline-summary aria-live="polite">${count} ${entity} en ${stages} etapas</p></div>
      <div class="pipeline-tools">
        <label class="pipeline-search">${icon('Search')}<input type="search" maxlength="180" data-pipeline-search placeholder="${search}" aria-label="${search}"></label>
        ${primaryAction}
        ${editable ? `<button type="button" class="pipeline-tool pipeline-undo-btn" data-pipeline-undo hidden>${icon('Undo2')}<span>Deshacer</span></button>` : ''}
        ${groupToggle}
        ${historyButton}
        <details class="pipeline-filters${serverFiltered ? ' has-filters' : ''}" data-pipeline-popover${serverFiltered ? ' data-server-filtered' : ''}>
          <summary class="pipeline-tool">${icon('SlidersHorizontal')}Filtros</summary>
          <div class="pipeline-filter-panel">
            <label>Etapa<select data-pipeline-stage><option value="">Todas</option>${stageOptions}</select></label>
            ${filters}
          </div>
        </details>
        ${endAction || (list ? `<a class="pipeline-tool pipeline-list-link" href="${e(list)}">${icon('List')}Ver ${forecast ? 'oportunidades' : 'cuentas'}</a>` : '')}
        <div class="pipeline-scroll-controls" role="group" aria-label="Desplazar el embudo" hidden>
          <button type="button" class="pipeline-tool" data-pipeline-scroll="-1" aria-controls="${board}" aria-label="Etapas anteriores">${icon('ChevronLeft')}</button>
          <button type="button" class="pipeline-tool" data-pipeline-scroll="1" aria-controls="${board}" aria-label="Etapas siguientes">${icon('ChevronRight')}</button>
        </div>
      </div>
    </div>
    <p class="pipeline-feedback sr-only" data-pipeline-feedback role="status"></p>
    <div id="${board}" class="account-pipeline" data-account-pipeline${editable ? ' data-pipeline-editable' : ''}${forecast ? ' data-forecast-pipeline' : ''}
      role="region" aria-label="${forecast ? 'Pipeline de oportunidades' : 'Pipeline de cuentas'}" tabindex="0">${columns}</div>
  </div>`;
}

function pipelineHistoryDialog(forecast: boolean, token: string) {
  const historyUrl = forecast ? '/app/oportunidades/forecast/historial' : '/app/cuentas/estado/historial';
  const moveUrl = forecast ? '/app/oportunidades/forecast/mover' : '/app/cuentas/estado/mover';
  const subtitle = forecast
    ? 'Auditoría de movimientos y reversiones de etapas en Forecast'
    : 'Auditoría de movimientos y reversiones de estados en Cuentas';
  return `<dialog id="pipeline-history-dialog" class="pipeline-history-dialog" data-history-url="${historyUrl}" data-move-url="${moveUrl}" data-history-csrf="${e(token)}" data-history-kind="${forecast ? 'forecast' : 'accounts'}" aria-labelledby="pipeline-history-title">
    <div class="pipeline-history-shell">
      <div class="pipeline-history-head">
        <div class="pipeline-history-heading">
          <span class="pipeline-history-icon" aria-hidden="true">${icon('History')}</span>
          <div>
            <div class="pipeline-history-title-row">
              <h2 id="pipeline-history-title">Historial de cambios</h2>
              <span class="pipeline-history-role">SuperAdmin</span>
            </div>
            <p>${subtitle}</p>
          </div>
        </div>
        <div class="pipeline-history-head-actions">
          <button type="button" class="icon-btn" data-history-refresh title="Actualizar historial" aria-label="Actualizar historial">${icon('RotateCcw')}</button>
          <button type="button" class="icon-btn" data-history-close aria-label="Cerrar historial">${icon('X')}</button>
        </div>
      </div>
      <div class="pipeline-history-controls">
        <label class="pipeline-history-search">${icon('Search')}<input type="search" data-history-search placeholder="Buscar por cuenta, ID, etapa o usuario…" aria-label="Buscar en el historial de cambios"></label>
        <div class="pipeline-history-tabs" role="tablist" aria-label="Filtrar tipo de movimiento">
          <button type="button" role="tab" aria-selected="true" data-history-filter="all">Todos</button>
          <button type="button" role="tab" aria-selected="false" data-history-filter="moves">Movimientos</button>
          <button type="button" role="tab" aria-selected="false" data-history-filter="reverts">Reversiones</button>
        </div>
        <span class="pipeline-history-count" data-history-count>0 registros</span>
      </div>
      <div class="pipeline-history-body" data-history-body>
        <p class="pipeline-history-state" data-history-state>Cargando historial…</p>
        <ol class="pipeline-history-list" data-history-list hidden></ol>
      </div>
    </div>
  </dialog>`;
}

export function accountPipeline(accounts: Record<string, unknown>[], canEditAccount = false, token = '', user?: User) {
  const canCreate = user ? canCreateCommercialAccount(user) : canEditAccount;
  const canMove = canCreate;
  const canUseTeamAccounts = user && canViewCommercialTeam(user);
  const canListAccounts = !user || canVisitModulePath(user, '/portal/clientes');
  const canListOpportunities = !user || canVisitModulePath(user, '/portal/oportunidades');
  const canMoveToForecast = !user || canSeeOpportunities(user);
  const moveOptions = Object.fromEntries(accountStatuses
    .filter((status) => status !== 'FORECAST' || canMoveToForecast)
    .map((status) => [status, status]));
  const byStatus = new Map(accountStatuses.map((status) => [status, [] as Record<string, unknown>[]]));
  const unclassified: Record<string, unknown>[] = [];
  for (const account of accounts) {
    const column = byStatus.get(String(account['Estado de cuenta']));
    (column ?? unclassified).push(account);
  }
  const stages = [...byStatus];
  if (unclassified.length) stages.splice(stages.length - 1, 0, ['Sin estado actual', unclassified]);

  const stageColors: Record<string, [string, string]> = {
    NUEVO: ['#62768d', '#e2e9f0'],
    APERTURA: ['#008269', '#d4efe6'],
    REACTIVACIÓN: ['#8d56aa', '#eee3f6'],
    RECORDACIÓN: ['#a86a0d', '#f9eacf'],
    SEGUIMIENTO: ['#326dc1', '#deeafa'],
    FORECAST: ['#075b46', '#d3eee0'],
  };
  const label = (value: string) => value.charAt(0) + value.slice(1).toLocaleLowerCase('es-CO');
  const columns = stages.map(([status, rows], index) => {
    const validStage = accountStatuses.includes(status);
    const title = validStage ? label(status) : status;
    const stageFilter = validStage ? status : '__sin_estado';
    const stagePath = '/portal/clientes' + (validStage ? '?tipo_cuenta=' + encodeURIComponent(status) : '');
    const [accent, tint] = stageColors[status] ?? ['#75838b', '#e5ebe9'];
    const cards = rows.map((row) => {
      const id = Number(row._id);
      const path = '/clientes/' + id;
      const name = String(row.Cuenta || row.Empresa);
      const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
      const segment = segmentLabels[String(row.Segmento)] ?? row.Segmento;
      const manage = !user || canEditCommercialRecord(user, row._agente, row._autor, row._asignada_equipo);
      const movable = canMove && (canUseTeamAccounts || manage);
      const move = movable ? pipelineMove(id, row['Estado de cuenta'], token, '/app/cuentas/estado/mover',
        moveOptions, 'Mover cuenta') : '';
      return `<li class="pipeline-card" data-account-card data-record-id="${id}"${movable ? '' : ' data-pipeline-readonly'}
        data-board-name="${e([name, row.Empresa].filter(Boolean).join(' '))}"
        data-board-nit="${e(row.NIT)}" data-board-type="${e(row.Tipo)}" data-board-segment="${e(row.Segmento)}">
        <div class="pipeline-card-title">
          ${movable ? `<span class="pipeline-grip" data-account-grip aria-hidden="true" title="Arrastrar cuenta">${icon('GripVertical')}</span>` : ''}
          <span class="pipeline-avatar" aria-hidden="true">${e(initials)}</span>
          <a href="${path}" title="${e(name)}" data-pipeline-card-name>${e(name)}</a>
          ${canEditAccount ? `<button type="button" class="pipeline-action" data-edit-account="${id}" aria-label="Editar cuenta" data-pipeline-tip="Editar cuenta" aria-haspopup="dialog" aria-controls="quick-account-edit">${icon('SquarePen')}</button>` : ''}
        </div>
        <dl>
          ${pipelineCardField('company', 'Empresa', row.Empresa || name)}
          ${pipelineCardField('nit', 'ID / NIT', row.NIT)}
          ${pipelineCardField('owner', 'Asesor', row.Agente || 'Sin asignar')}
        </dl>
        ${pipelineCardDetails(`
          ${pipelineCardField('segment', 'Segmento', segment && (segment === row.Segmento ? label(String(segment)) : segment))}
          ${pipelineCardField('type', 'Tipo de empresa', row.Tipo)}
        `)}
        <div class="pipeline-card-actions pipeline-account-actions" aria-label="Acciones rápidas de ${e(name)}">
          ${pipelineQuickLink(path + '#contactos', 'Ver contactos', 'ContactRound')}
          ${canListOpportunities && (manage || canUseTeamAccounts) ? `<a class="pipeline-action pipeline-create-opportunity" href="/portal/oportunidades?nuevo=1&amp;cliente=${id}"
            data-create-opportunity="${id}" data-pipeline-tip="Crear oportunidad" aria-haspopup="dialog" aria-controls="quick-opportunity">${icon('Plus')}Crear oportunidad</a>` : ''}
          ${move}
        </div>
      </li>`;
    }).join('');
    return pipelineColumn({ index, key: validStage ? status : '', title, filter: stageFilter, list: canListAccounts ? stagePath : '',
      listText: validStage ? 'Ver etapa en Cuentas' : 'Ver todas las cuentas', accent, tint,
      count: rows.length, cards, empty: 'Sin cuentas' });
  }).join('');

  const superAdmin = Boolean(user && isSuperAdmin(user));
  return pipelineBoard({
    editable: canMove, title: 'Estado de cuentas', count: accounts.length, stages: stages.length, columns,
    list: canListAccounts ? '/portal/clientes' : '',
    primaryAction: canCreate ? `<button type="button" class="pipeline-tool pipeline-create-account" data-open-quick-account
      aria-haspopup="dialog" aria-controls="quick-account">${icon('Plus')}Crear cuenta</button>` : '',
    historyButton: superAdmin ? `<button type="button" class="pipeline-tool pipeline-history-btn" data-open-pipeline-history
      aria-label="Historial de cambios" title="Historial de cambios" data-pipeline-tip="Historial de cambios"
      aria-haspopup="dialog" aria-controls="pipeline-history-dialog">${icon('History')}</button>` : '',
    stageOptions: stages.map(([status]) => {
      const known = byStatus.has(status);
      return `<option value="${known ? e(status) : '__sin_estado'}">${e(known ? label(status) : status)}</option>`;
    }).join(''),
    filters: `<label>Tipo<select data-pipeline-type><option value="">Todos</option>${companyTypes.map((value) => `<option value="${e(value)}">${e(value)}</option>`).join('')}</select></label>
      <label>Segmento<select data-pipeline-segment><option value="">Todos</option>${verticalSegments.map((value) => `<option value="${e(value)}">${e(segmentLabels[value] ?? label(value))}</option>`).join('')}</select></label>
      <button type="button" class="pipeline-tool" data-clear-pipeline-filters>Limpiar filtros</button>`,
  }) + (canMove ? accountOpeningDialog() : '') + (superAdmin ? pipelineHistoryDialog(false, token) : '');
}

export function forecastPipeline(user: User, data: Awaited<ReturnType<PortalStore['commercialSummary']>>, token: string) {
  const { opportunities, filters, executives } = data;
  const path = '/app/oportunidades/forecast';
  const listPath = '/portal/oportunidades';
  const canList = canVisitModulePath(user, listPath);
  const canOpenAccounts = canSeeAccounts(user);
  const listParams = new URLSearchParams();
  if (filters.desde) listParams.set('desde', filters.desde);
  if (filters.hasta) listParams.set('hasta', filters.hasta);
  if (filters.categoria) listParams.set('categoria', filters.categoria);
  if (filters.ejecutivo) listParams.set('agente', String(filters.ejecutivo));
  const list = canList ? listPath + (listParams.size ? '?' + listParams.toString() : '') : '';
  const definitions = Object.entries(opportunityWorkflow) as [keyof typeof opportunityWorkflow, string][];
  const colors = ['#62768d', '#8d56aa', '#326dc1', '#a86a0d', '#008269', '#ac3f51'];
  const tints = ['#e2e9f0', '#eee3f6', '#deeafa', '#f9eacf', '#d4efe6', '#fae1e6'];
  const monthlyInvoiced = isMonthlyInvoicedScope(filters);
  const currentMonthLabel = opportunityMonthLabel(opportunityCurrentMonth());
  const groups = definitions.map(([code]) =>
    opportunities.filter((row) =>
      forecastStageStates[code].includes(row.estado) &&
      (code !== 'F' || isInvoicedOpportunityInPeriod(row, filters)),
    ),
  );
  const included = groups.reduce((sum, group) => sum + group.length, 0);

  const displayDate = (date: unknown) => typeof date === 'string' ? date.split('-').reverse().join('/') : '';
  const columns = definitions.map(([code, label], index) => {
    const rows = groups[index];
    const title = code === 'PERDIDA' ? label : code;
    const subtitle = code === 'PERDIDA'
      ? 'Cerrada sin venta'
      : code === 'F' && monthlyInvoiced
        ? `${label} · ${currentMonthLabel}`
        : label;
    const stageParams = new URLSearchParams(listParams);
    stageParams.set('etapa', code);
    const cards = rows.map((row) => {
      const id = Number(row.id);
      const edit = listPath + '?editar=' + id;
      const account = Number(row.cliente_id) ? '/clientes/' + Number(row.cliente_id) : '';
      const name = String(row.razon_social || 'Sin cuenta asociada');
      const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
      const probability = opportunityProbability(row.dias);
      const amount = Number(row.valor_estimado || 0);
      const editable = canEditCommercialOpportunity(user, row.asesor_id, row.creada_por, row.tienda, row.asignada_por_equipo);
      const movable = canViewCommercialTeam(user) || editable;
      const canOpenEditor = editable && canList && canOpenAccounts;
      const creatorName = String(row.creador || row.asesor || '').trim() || 'Sin asignar';
      const advisorName = String(row.asesor || '').trim();
      const ownerTooltip = advisorName && advisorName !== creatorName
        ? `Creada por ${creatorName} · Asignada a ${advisorName}`
        : `Creada por ${creatorName}`;
      const nitDigits = String(row.nit || '').replace(/\D/g, '');
      const groupKey = Number(row.cliente_id)
        ? 'c:' + Number(row.cliente_id)
        : nitDigits
          ? 'n:' + nitDigits
          : 't:' + name.trim().toLocaleLowerCase('es-CO');
      return `<li class="pipeline-card" data-account-card data-record-id="${id}" data-account-group="${e(groupKey)}" data-account-title="${e(name)}" data-account-initials="${e(initials)}" data-account-href="${e(account && canOpenAccounts ? account : '')}" data-account-solutions="${e(row.lineas_solucion || '')}" data-account-creator="${e(creatorName)}"${movable ? '' : ' data-pipeline-readonly'} data-amount="${amount}" data-board-name="${e([id, 'OPT-' + id, name, row.lineas_solucion].filter(Boolean).join(' '))}"
        data-board-nit="${e(row.nit)}" data-board-probability="${e(probability?.code)}">
        <div class="pipeline-card-title">
          ${movable ? `<span class="pipeline-grip" data-account-grip aria-hidden="true" title="Arrastrar oportunidad">${icon('GripVertical')}</span>` : ''}
          <span class="pipeline-avatar" aria-hidden="true">${e(initials)}</span>
          <div class="pipeline-card-identity">
            ${canOpenEditor ? `<a href="${edit}" title="${e(name)}" data-pipeline-card-name>${e(name)}</a>` : `<strong title="${e(name)}" data-pipeline-card-name>${e(name)}</strong>`}
            <span class="pipeline-card-owner" data-card-owner title="${e(ownerTooltip)}">${icon('UserRound')}<span>${e(creatorName)}</span></span>
          </div>
          <div class="pipeline-compact-meta">
            <div class="pipeline-compact-left">
              <span class="pipeline-compact-id">OPT-${id}</span>
              <span class="pipeline-compact-sol" title="${e(row.lineas_solucion || '—')}">${e(row.lineas_solucion || '—')}</span>
            </div>
            <strong class="pipeline-compact-amount">${money(amount)}</strong>
          </div>
          ${canOpenEditor ? pipelineQuickLink(edit, 'Editar oportunidad', 'SquarePen') : ''}
        </div>
        <dl>
          ${pipelineCardField('id', 'Oportunidad', 'OPT-' + id)}
          ${pipelineCardField('solutions', 'Soluciones', row.lineas_solucion)}
          <div class="pipeline-card-amount"><dt>Valor</dt><dd>${money(amount)}</dd></div>
        </dl>
        ${pipelineCardDetails(`
          ${row.fuente_cuenta ? pipelineCardField('source', 'Fuente de la cuenta', row.fuente_cuenta) : row.tienda ? pipelineCardField('store', 'Tienda', row.tienda) : ''}
          ${pipelineCardField('closing', 'Cierre previsto', displayDate(row.fecha_cierre) || 'Sin fecha')}
          ${pipelineCardField('probability', 'Probabilidad', probability ? probability.label + ' · ' + probability.days + (probability.days === 1 ? ' día' : ' días') : '')}
          ${pipelineCardField('order', 'Orden de compra', row.orden_compra, !row.orden_compra)}
          ${pipelineCardField('assembly-order', 'Orden de ensamble', row.orden_ensamble, !row.orden_ensamble)}
          ${pipelineCardField('invoice', 'Factura', row.numero_factura, !row.numero_factura)}
          ${pipelineCardField('invoice-date', 'Facturación', displayDate(row.fecha_facturacion), !row.fecha_facturacion)}
          ${pipelineCardField('loss-reason', 'Motivo de pérdida', row.motivo_perdida, !row.motivo_perdida)}
          ${row.estado !== code ? pipelineCardField('previous-status', 'Estado registrado', opportunityStateLabel(row.estado)) : ''}
        `)}
        <div class="pipeline-card-actions pipeline-forecast-actions" aria-label="Acciones rápidas de la oportunidad OPT-${id}">
          ${account && canOpenAccounts ? pipelineQuickLink(account, 'Ver cuenta', 'Building2') : ''}
          <span class="pipeline-card-nit" title="ID / NIT ${e(row.nit)}">${e(row.nit || 'Sin NIT')}</span>
          ${movable ? pipelineMove(id, row.estado, token, path + '/mover', opportunityWorkflow, 'Mover oportunidad') : ''}
        </div>
      </li>`;
    }).join('');
    return pipelineColumn({ index, key: code, title, subtitle, filter: code, list: canList ? listPath + '?' + stageParams.toString() : '',
      listText: code === 'F' ? 'Ver historial facturado' : 'Ver etapa en Oportunidades', accent: colors[index], tint: tints[index],
      count: rows.length, cards, empty: code === 'F' && monthlyInvoiced ? 'Sin facturadas este mes' : 'Sin oportunidades',
      value: { label: 'Valor total', total: rows.reduce((sum, row) => sum + Number(row.valor_estimado || 0), 0) } });
  }).join('');
  const choice = (value: string | number, selected: unknown, label: unknown) =>
    `<option value="${e(value)}"${value === selected ? ' selected' : ''}>${e(label)}</option>`;
  const superAdmin = isSuperAdmin(user);
  const createOpportunityBtn = canOpenAccounts
    ? `<button type="button" class="pipeline-tool pipeline-primary-btn" data-open-forecast-opportunity
      aria-haspopup="dialog" aria-controls="forecast-opportunity-dialog">${icon('Plus')}Crear oportunidad</button>`
    : '';
  const groupToggleBtn = `<button type="button" class="pipeline-tool pipeline-group-btn is-active" data-forecast-group-toggle
    aria-pressed="true" aria-label="Agrupar por cuenta" data-pipeline-tip="Agrupado por cuenta (clic para vista individual)">${icon('Layers')}</button>`;
  return pipelineBoard({
    forecast: true, editable: true, title: 'Forecast de oportunidades', count: included, stages: definitions.length, columns, list: canOpenAccounts ? '' : list,
    endAction: createOpportunityBtn,
    groupToggle: groupToggleBtn,
    historyButton: superAdmin ? `<button type="button" class="pipeline-tool pipeline-history-btn" data-open-pipeline-history
      aria-label="Historial de cambios" title="Historial de cambios" data-pipeline-tip="Historial de cambios"
      aria-haspopup="dialog" aria-controls="pipeline-history-dialog">${icon('History')}</button>` : '',
    stageOptions: definitions.map(([code, label]) => choice(code, undefined, code === 'PERDIDA' ? label : label + ' (' + code + ')')).join(''),
    serverFiltered: listParams.size > 0,
    filters: `<label>Probabilidad<select data-pipeline-probability><option value="">Todas</option><option value="ALTA">Alta</option><option value="MEDIA">Media</option><option value="BAJA">Baja</option><option value="PERDIDA">Perdida</option></select></label>
      <form class="pipeline-period-filters" method="get" action="${path}">
        <label>Desde<input type="date" name="desde" value="${e(filters.desde)}"></label>
        <label>Hasta<input type="date" name="hasta" value="${e(filters.hasta)}"></label>
        <label>Categoría<select name="categoria"><option value="">Todas</option>${verticalSegments.map((value) => choice(value, filters.categoria, segmentLabels[value] ?? value)).join('')}</select></label>
        ${canViewCommercialTeam(user) ? `<label>Ejecutivo<select name="ejecutivo"><option value="">Todos</option>${executives.map((user) => choice(Number(user.id), filters.ejecutivo, user.nombre)).join('')}</select></label>` : ''}
        <button type="submit" class="pipeline-tool">Aplicar</button>
      </form>
      ${listParams.size ? `<a href="${path}" class="pipeline-tool">Limpiar filtros</a>` : '<button type="button" class="pipeline-tool" data-clear-pipeline-filters>Limpiar filtros</button>'}`,
  }) + opportunityPurchaseOrderDialog() + opportunityBillingDialog() + opportunityLossDialog() + (superAdmin ? pipelineHistoryDialog(true, token) : '');
}

function opportunityPurchaseOrderDialog() {
  return `<dialog id="opportunity-order-dialog" class="pipeline-transition-dialog" aria-labelledby="order-dialog-title" aria-describedby="order-dialog-description">
    <form>
      <div class="account-opening-head">
        <h2 id="order-dialog-title">Registrar orden de compra</h2>
        <button type="button" class="icon-btn" data-move-cancel aria-label="Cerrar">${icon('X')}</button>
      </div>
      <div class="account-opening-body">
        <div class="account-opening-preview">
          <div class="account-opening-account">${icon('ReceiptText')}<strong data-move-title></strong></div>
          <div class="account-opening-preview-meta"><span data-move-origin-label>Estudio</span>${icon('ArrowRight')}<span data-move-dest-label>Con orden de compra</span><b data-move-nit hidden></b></div>
        </div>
        <p id="order-dialog-description">Ingresa el número de orden de compra para mover esta oportunidad a <span data-move-dest-text>Con orden de compra</span>.</p>
        <p class="account-opening-error" data-move-error role="alert" hidden></p>
        <label><span>Número de orden de compra <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="orden_compra" required maxlength="80" pattern=".*\\S.*" title="Ingresa un número de orden de compra válido." placeholder="Ej. OC-2026-001" autofocus></label>
      </div>
      <div class="account-opening-actions">
        <button type="button" class="btn secondary" data-move-cancel>Cancelar</button>
        <button type="submit" data-move-save disabled>Guardar y mover</button>
      </div>
    </form>
  </dialog>`;
}

function opportunityBillingDialog() {
  return `<dialog id="opportunity-billing-dialog" class="pipeline-transition-dialog" aria-labelledby="billing-dialog-title" aria-describedby="billing-dialog-description">
    <form>
      <div class="account-opening-head">
        <h2 id="billing-dialog-title">Facturar oportunidad</h2>
        <button type="button" class="icon-btn" data-move-cancel aria-label="Cerrar">${icon('X')}</button>
      </div>
      <div class="account-opening-body">
        <div class="account-opening-preview">
          <div class="account-opening-account">${icon('ReceiptText')}<strong data-move-title></strong></div>
          <div class="account-opening-preview-meta"><span data-move-origin-label>Por facturar</span>${icon('ArrowRight')}<span>Facturado</span><b data-move-nit hidden></b></div>
        </div>
        <p id="billing-dialog-description">Completa los datos de facturación para guardar el cambio de etapa.</p>
        <p class="account-opening-error" data-move-error role="alert" hidden></p>
        <label data-billing-order-field hidden><span>Número de orden de compra <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="orden_compra" maxlength="80" pattern=".*\\S.*" title="Ingresa un número de orden de compra válido." placeholder="Ej. OC-2026-001" disabled></label>
        <label><span>Número de orden de ensamble <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="orden_ensamble" required maxlength="80" pattern=".*\\S.*" title="Ingresa un número de orden de ensamble válido." placeholder="Ej. OE3340638" autofocus></label>
        <label><span>Fecha de facturación <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="fecha_facturacion" type="date" required></label>
        <label><span>Número de factura <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="numero_factura" required maxlength="80" pattern=".*\\S.*" title="Ingresa un número de factura válido." placeholder="Ej. ECGC15151"></label>
      </div>
      <div class="account-opening-actions">
        <button type="button" class="btn secondary" data-move-cancel>Cancelar</button>
        <button type="submit" data-move-save disabled>Guardar y mover</button>
      </div>
    </form>
  </dialog>`;
}

function opportunityLossDialog() {
  const presets = [
    'Precio / presupuesto',
    'Eligió competencia',
    'Proyecto cancelado',
    'Sin respuesta del cliente',
    'Tiempo de entrega',
  ];
  return `<dialog id="opportunity-loss-dialog" class="pipeline-transition-dialog" aria-labelledby="loss-dialog-title" aria-describedby="loss-dialog-description">
    <form>
      <div class="account-opening-head">
        <h2 id="loss-dialog-title">Registrar motivo de pérdida</h2>
        <button type="button" class="icon-btn" data-move-cancel aria-label="Cerrar">${icon('X')}</button>
      </div>
      <div class="account-opening-body">
        <div class="account-opening-preview is-loss">
          <div class="account-opening-account">${icon('TriangleAlert')}<strong data-move-title></strong></div>
          <div class="account-opening-preview-meta"><span data-move-origin-label>Estudio</span>${icon('ArrowRight')}<span>Perdida</span><b data-move-nit hidden></b></div>
        </div>
        <p id="loss-dialog-description">Explica brevemente por qué se perdió esta oportunidad antes de moverla a Perdida.</p>
        <p class="account-opening-error" data-move-error role="alert" hidden></p>
        <div class="loss-reason-presets" role="group" aria-label="Motivos frecuentes">
          ${presets.map((label) => `<button type="button" class="loss-preset-chip" data-loss-preset="${e(label)}">${e(label)}</button>`).join('')}
        </div>
        <label><span>Motivo o comentario de pérdida <span class="required-indicator" aria-hidden="true">*</span></span>
          <textarea name="motivo_perdida" required minlength="5" maxlength="1000" rows="4" placeholder="Ej. El cliente eligió otra propuesta por precio, canceló el proyecto o no hubo respuesta…" autofocus></textarea></label>
      </div>
      <div class="account-opening-actions">
        <button type="button" class="btn secondary" data-move-cancel>Cancelar</button>
        <button type="submit" data-move-save disabled>Guardar y mover</button>
      </div>
    </form>
  </dialog>`;
}

function accountOpeningDialog() {
  return `<dialog id="account-opening" class="pipeline-transition-dialog" aria-labelledby="account-opening-title" aria-describedby="account-opening-description">
    <form>
      <div class="account-opening-head">
        <h2 id="account-opening-title">Campos adicionales para la fase <span data-move-dest-text>Apertura</span></h2>
        <button type="button" class="icon-btn" data-move-cancel aria-label="Cerrar">${icon('X')}</button>
      </div>
      <div class="account-opening-body">
        <div class="account-opening-preview">
          <div class="account-opening-account">${icon('Building2')}<strong data-move-title></strong></div>
          <div class="account-opening-preview-meta"><span>Nuevo</span>${icon('ArrowRight')}<span data-move-dest-label>Apertura</span><b data-move-nit hidden></b></div>
        </div>
        <p id="account-opening-description">Registra los datos del contacto para mover esta cuenta a <span data-move-dest-text>Apertura</span>.</p>
        <p class="account-opening-error" data-move-error role="alert" hidden></p>
        <label><span>Nombre del contacto <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="contacto_nombre" required maxlength="150" autocomplete="section-empresa name" placeholder="Nombre del contacto" autofocus></label>
        <label><span>Teléfono del contacto <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="contacto_telefono" type="tel" required minlength="7" maxlength="50" autocomplete="section-empresa tel" placeholder="+57 300 000 0000"></label>
        <label><span>Correo del contacto <small>Opcional</small></span>
          <input name="contacto_correo" type="email" maxlength="254" autocomplete="section-empresa email" placeholder="correo@empresa.com"></label>
        <label><span>Cargo del contacto <span class="required-indicator" aria-hidden="true">*</span></span>
          <select name="contacto_cargo" required><option value="">Seleccionar cargo</option>${contactRoles.map((role) => `<option value="${e(role)}">${e(role[0] + role.slice(1).toLowerCase())}</option>`).join('')}</select></label>
      </div>
      <div class="account-opening-actions">
        <button type="button" class="btn secondary" data-move-cancel>Cancelar</button>
        <button type="submit" data-move-save disabled>Guardar</button>
      </div>
    </form>
  </dialog>`;
}
const newTicket = `<a class="btn" href="/tickets/nuevo">${icon('Plus')}Crear ticket</a>`;
function metric(label: string, value: string | number, symbol: string, href: string) {
  return `<a class="card metric" href="${href}"><i>${icon(symbol)}</i><div>${e(label)}<strong>${e(value)}</strong></div>${icon('ArrowUpRight')}</a>`;
}
export function commercialDashboard(
  user: User,
  data: Awaited<ReturnType<PortalStore['commercialSummary']>>,
) {
  const fitValue = (text: string) => {
    const digits = (text.match(/\d/g) ?? []).length;
    const separators = (text.match(/[.,\s]/g) ?? []).length;
    const symbols = text.length - digits - separators;
    const width = digits * 0.68 + separators * 0.34 + symbols * 0.86;
    return `<span class="co-fit-value" style="--co-value-width:${width.toFixed(2)}"${width > 9 ? ' data-co-wide' : ''}>${e(text)}</span>`;
  };
  const { filters, opportunities, accounts, executives, teamGoal, teamErpSales } = data;
  const accountsVisible = canSeeAccounts(user);
  const opportunitiesVisible = canSeeOpportunities(user);
  const opportunityListVisible = canVisitModulePath(user, '/portal/oportunidades');
  const canOpenOpportunity = accountsVisible && opportunityListVisible;
  if (!accountsVisible && !opportunitiesVisible) {
    return `<section class="card"><h1>Tablero comercial</h1><p>Tu perfil no tiene módulos comerciales habilitados.</p></section>`;
  }
  const teamAccess = canViewCommercialTeam(user);
  const advisors = executives.filter((executive) => executive.rol === 'SOPORTE' && executive.perfil_corporativo === 'EJECUTIVO_CORP');
  const advisorIds = new Set(advisors.map((advisor) => Number(advisor.id)));
  const personal = isCommercialExecutive(user);
  const accountOwner = (row: Record<string, unknown>) => commercialAccountOwnerId(user, row.agente_id, row.cuenta_creada_por, row.asignada_por_equipo);
  const opportunityOwner = (row: Record<string, unknown>) => commercialOpportunityOwnerId(user, row.asesor_id, row.creada_por, row.tienda, row.asignada_por_equipo);
  const href = '/dashboard';
  const amount = (row: Record<string, unknown>) => Number(row.valor_estimado || 0);
  const sum = (rows: Record<string, unknown>[]) => rows.reduce((total, row) => total + amount(row), 0);
  const percent = (numerator: number, denominator: number) => denominator ? Math.round(numerator / denominator * 100) : 0;
  const percentage = (numerator: number, denominator: number) => percent(numerator, denominator) + ' %';
  const ratio = (value: number) => value.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '×';
  const countLabel = (count: number, singular: string, plural: string) => `${count} ${count === 1 ? singular : plural}`;
  const monthlyInvoiced = isMonthlyInvoicedScope(filters);
  const currentMonthLabel = opportunityMonthLabel(opportunityCurrentMonth());
  const active = opportunities.filter((row) => isActiveForecastOpportunity(row.estado));
  const invoiced = opportunities.filter((row) => isInvoicedForecastOpportunity(row.estado) && isInvoicedOpportunityInPeriod(row, filters));
  const won = opportunities.filter((row) => isWonOpportunity(row.estado) && isInvoicedOpportunityInPeriod(row, filters));
  const lost = opportunities.filter((row) => row.estado === 'PERDIDA');
  const forecastValue = sum(active);
  const invoicedForecastValue = sum(invoiced);

  const filterParams = new URLSearchParams();
  if (filters.desde) filterParams.set('desde', filters.desde);
  if (filters.hasta) filterParams.set('hasta', filters.hasta);
  if (filters.periodo === 'todo') filterParams.set('periodo', 'todo');
  if (filters.categoria) filterParams.set('categoria', filters.categoria);
  if (filters.ejecutivo) filterParams.set('ejecutivo', String(filters.ejecutivo));
  const queryLink = (path: string, params: URLSearchParams) =>
    e(path + (params.size ? '?' + params.toString() : ''));
  const reportLink = (key?: 'grupo' | 'etapa', value?: string) => {
    const params = new URLSearchParams(filterParams);
    params.delete('ejecutivo');
    params.delete('periodo');
    if (teamAccess && filters.ejecutivo) params.set('agente', String(filters.ejecutivo));
    if (key && value) params.set(key, value);
    return queryLink('/portal/oportunidades', params);
  };
  const accountFilters = new URLSearchParams();
  if (filters.categoria) accountFilters.set('segmento', filters.categoria);
  if (teamAccess && filters.ejecutivo) accountFilters.set('agente', String(filters.ejecutivo));
  const dashboardLink = (id: number) => {
    const params = new URLSearchParams(filterParams);
    if (teamAccess) params.set('ejecutivo', String(id));
    return queryLink('/dashboard', params);
  };
  const linkButton = (url: string, label: string) =>
    canVisitModulePath(user, url) ? `<a class="co-action" href="${url}">${label} ${icon('ArrowUpRight')}</a>` : '';

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [year, month] = today.split('-');
  const periods = [
    ['Este mes', `${year}-${month}-01`],
    ['Este trimestre', `${year}-${String(Math.floor((Number(month) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`],
    ['Todo el historial', ''],
  ].map(([label, start]) => {
    const params = new URLSearchParams(filterParams);
    params.delete('desde');
    params.delete('hasta');
    params.delete('periodo');
    if (start) {
      params.set('desde', start);
      params.set('hasta', today);
    } else {
      params.set('periodo', 'todo');
    }
    const selected = start ? filters.desde === start && filters.hasta === today : filters.periodo === 'todo';
    return `<a href="${queryLink(href, params)}"${selected ? ' aria-current="true"' : ''}>${label}</a>`;
  }).join('');
  const choices = (value: unknown, selected: unknown, label: unknown) =>
    `<option value="${e(value)}"${value === selected ? ' selected' : ''}>${e(label)}</option>`;
  const advisorFilter = teamAccess ? `<form class="co-advisor-filter" action="${href}">
    ${[...filterParams].filter(([key]) => key !== 'ejecutivo').map(([key, value]) =>
      `<input type="hidden" name="${e(key)}" value="${e(value)}">`,
    ).join('')}
    <select id="bi-ejecutivo" name="ejecutivo" aria-label="Filtrar por asesor"><option value="">Todos los asesores</option>${advisors.map((ex) =>
      choices(Number(ex.id), filters.ejecutivo, ex.nombre),
    ).join('')}</select>
    <noscript><button type="submit" class="co-action">Aplicar</button></noscript>
  </form>` : '';
  const filtersHeader = `<div class="co-heading">
    <div><h1>Tablero comercial</h1>
      <p>${opportunitiesVisible ? `${countLabel(active.length, 'oportunidad abierta', 'oportunidades abiertas')} <span aria-hidden="true">·</span> ${money(forecastValue)} de forecast activo`
        : countLabel(accounts.length, 'cuenta', 'cuentas') + ' en la cartera'}</p></div>
    <div class="co-heading-actions">
      <details class="co-filter-dropdown">
        <summary class="co-action"${filterParams.size ? ' data-filters-active aria-label="Filtrar. Hay filtros aplicados"' : ''}>${icon('SlidersHorizontal')}Filtrar</summary>
        <form class="co-filters" method="get" action="${href}">
          <label class="co-date"><span>Desde</span><input type="date" name="desde" value="${e(filters.desde)}"></label>
          <label class="co-date"><span>Hasta</span><input type="date" name="hasta" value="${e(filters.hasta)}"></label>
          <select id="bi-categoria" name="categoria" aria-label="Categoría"><option value="">Todas las categorías</option>${verticalSegments.map((value) => choices(value, filters.categoria, segmentLabels[value] ?? value)).join('')}</select>
          ${teamAccess && filters.ejecutivo ? `<input type="hidden" name="ejecutivo" value="${e(filters.ejecutivo)}">` : ''}
          <div class="co-filter-actions"><button type="submit" class="co-action co-primary">Aplicar ${icon('ArrowRight')}</button><a class="co-action co-reset" href="${href}" title="Limpiar filtros" aria-label="Limpiar filtros">${icon('RotateCcw')}</a></div>
        </form>
      </details>
      <nav class="co-periods" aria-label="Período de análisis">${periods}</nav>
    </div>
  </div>`;

  const pipelineRows = active.slice(0, 12).map((row) => {
    const probability = opportunityProbability(row.dias);
    const probabilityCode = probability?.code ?? String(row.probabilidad || '');
    const name = e(row.razon_social || 'Sin cuenta asociada');
    const account = accountsVisible && row.cliente_id ? `<a href="/clientes/${Number(row.cliente_id)}">${name}</a>` : name;
    const status = e(opportunityStateLabel(String(row.estado)));
    const stage = canOpenOpportunity && canEditCommercialOpportunity(user, row.asesor_id, row.creada_por, row.tienda, row.asignada_por_equipo) ? `<a href="/portal/oportunidades?editar=${Number(row.id)}">${status}</a>` : status;
    return `<tr data-commercial-row data-probability="${e(probabilityCode)}"><td>${account}</td><td>${e(segmentLabels[String(row.categoria)] ?? (row.categoria || '—'))}</td><td>${e(row.lineas_solucion || '—')}</td><td>${e(row.fecha_creacion || '—')}</td><td>${stage}</td><td>${money(amount(row))}</td><td><span class="opportunity-probability probability-${e(probabilityCode.toLowerCase())}">${e(probability?.label ?? (probabilityCode || '—'))}</span></td></tr>`;
  }).join('');
  const pipeline = `<article class="co-card">
    <header class="co-card-heading"><div><h2>Pipeline de oportunidades</h2><small>Hasta 12 oportunidades ordenadas por valor</small></div>${linkButton(reportLink(), 'Ver reporte')}</header>
    ${pipelineRows ? `<div class="co-pipeline-tools" data-commercial-pipeline-tools hidden>
      <input type="search" data-pipeline-search placeholder="Buscar cuenta o solución" aria-label="Buscar en las oportunidades">
      <select data-pipeline-probability aria-label="Filtrar por probabilidad"><option value="">Toda probabilidad</option><option value="ALTA">Alta</option><option value="MEDIA">Media</option><option value="BAJA">Baja</option><option value="PERDIDA">Perdida</option></select>
      <small data-pipeline-count role="status"></small></div>
      <div class="co-table-wrap" tabindex="0" role="region" aria-label="Oportunidades abiertas"><table class="co-table">
      <thead><tr><th scope="col">Cuenta</th><th scope="col">Categoría</th><th scope="col">Solución</th><th scope="col">Creación</th><th scope="col">Estado</th><th scope="col">Valor</th><th scope="col">Probabilidad</th></tr></thead><tbody>${pipelineRows}</tbody>
      <tfoot><tr><th scope="row">Total (${active.length})</th><td colspan="6">${money(forecastValue)}</td></tr></tfoot></table></div>`
      : `<div class="co-empty co-pipeline-empty">${icon('GitPullRequest')}<p>No hay oportunidades activas en este período.</p>${canOpenOpportunity ? `<a class="co-action co-primary" href="/portal/oportunidades?nuevo=1">Nueva oportunidad ${icon('Plus')}</a>` : ''}</div>`}
  </article>`;
  const scopedExecutives = executives.filter((executive) => !filters.ejecutivo || Number(executive.id) === filters.ejecutivo);
  const selectedAdvisorName = teamAccess && filters.ejecutivo ? String(scopedExecutives[0]?.nombre ?? '').trim() : '';
  const forecastTitle = selectedAdvisorName ? `Forecast - ${selectedAdvisorName}` : 'Valor de forecast';
  const teamOverview = teamAccess && !filters.ejecutivo;
  const targetAmount = (teamOverview ? teamGoal : scopedExecutives[0]?.meta) ?? null;
  const target = targetAmount === null ? 0 : Number(targetAmount);
  const hasTarget = Number.isFinite(target) && target > 0;
  const targetText = hasTarget ? money(target) : null;
  const targetScopeLabel = teamOverview ? 'Meta del equipo' : teamAccess ? 'Meta del asesor' : 'Mi meta';
  const advisorErpRows = advisors.filter((executive) => executive.venta_total_erp !== null && executive.venta_total_erp !== undefined && executive.venta_total_erp !== '');
  const resolvedTeamErp = teamErpSales !== undefined
    ? teamErpSales
    : advisorErpRows.length
      ? advisorErpRows.reduce((total, executive) => total + Number(executive.venta_total_erp || 0), 0)
      : null;
  const erpSalesAmount = (teamOverview ? resolvedTeamErp : scopedExecutives[0]?.venta_total_erp) ?? null;
  const hasErpSales = erpSalesAmount !== null && erpSalesAmount !== '';
  const erpSalesValue = hasErpSales ? Number(erpSalesAmount) : 0;
  const formatPct = (value: number) =>
    value.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' %';
  const signedMoney = (value: number) =>
    value < 0 ? '-' + money(Math.abs(value)) : money(value);
  const projectedForecast = forecastValue * 0.33;
  const projectedCompliance = hasTarget ? (projectedForecast / target) * 100 : null;
  const realCompliance = hasTarget ? (erpSalesValue / target) * 100 : null;
  const gaugeValue = realCompliance === null ? 0 : Math.min(100, Math.max(0, realCompliance));
  const salesDifference = erpSalesValue - invoicedForecastValue;
  const stageRows = (Object.keys(opportunityWorkflow) as OpportunityStage[]).map((stage) => {
    const entries = opportunities.filter((row) =>
      forecastStageStates[stage].includes(String(row.estado)) &&
      (stage !== 'F' || isInvoicedOpportunityInPeriod(row, filters)),
    );
    const name = opportunityWorkflow[stage];
    const label = stage === 'PERDIDA' ? name : `${name} (${stage})`;
    return { stage, label, count: entries.length, value: sum(entries) };
  });
  const stageTotal = stageRows.reduce((total, row) => total + row.count, 0);

  const overview = `<section class="co-pair" id="panorama" aria-label="Panorama comercial">
    <article class="co-card co-forecast">
      <header class="co-card-heading"><h2>${e(forecastTitle)}</h2>${canVisitModulePath(user, '/metas-comerciales')
        ? `<a class="co-goals-link" href="/metas-comerciales">${icon('Goal')}Configurar metas</a>` : ''}</header>
      <div class="co-forecast-main">
        <div class="co-forecast-amount co-projected"><span>Forecast activo</span><strong>${fitValue(money(forecastValue))}</strong><small>${countLabel(active.length, 'oportunidad abierta', 'oportunidades abiertas')} · Proyectado</small></div>
        <div class="co-forecast-amount co-actual"><span>Venta Forecast</span><strong>${fitValue(money(invoicedForecastValue))}</strong><small>${countLabel(invoiced.length, 'oportunidad facturada', 'oportunidades facturadas')}${monthlyInvoiced ? ` · ${e(currentMonthLabel)}` : ''}</small></div>
        <div class="co-forecast-amount co-actual${salesDifference < 0 ? ' co-negative-diff' : ''}"><span>Diferencia de ventas</span><strong>${fitValue(signedMoney(salesDifference))}</strong><small>Venta Total ERP − Venta Forecast</small></div>
        <div class="co-gauge"${realCompliance !== null ? ` role="meter" aria-label="Cumplimiento real" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(gaugeValue)}" aria-valuetext="${formatPct(realCompliance)} de cumplimiento real"` : ''}>
          <svg viewBox="0 0 180 103" aria-hidden="true"><path d="M9 91a81 81 0 0 1 162 0" class="co-gauge-track"/><path d="M9 91a81 81 0 0 1 162 0" class="co-gauge-fill" pathLength="100" stroke-dasharray="${gaugeValue} 100"/></svg>
          <div><strong>${realCompliance !== null ? fitValue(formatPct(realCompliance)) : '—'}</strong><small>${realCompliance !== null ? 'Cumplimiento real' : 'Meta sin definir'}</small></div>
        </div>
      </div>
      <dl class="co-forecast-stats">
        <div><dt>Meta comercial</dt><dd>${targetText ? fitValue(targetText) : 'Sin definir'}</dd><small>${targetScopeLabel}</small></div>
        <div class="co-projected"><dt>Proyección Forecast</dt><dd>${fitValue(money(projectedForecast))}</dd><small>33 % proyectado de FA</small></div>
        <div class="co-projected"><dt>Proyección de cumplimiento</dt><dd>${projectedCompliance !== null ? fitValue(formatPct(projectedCompliance)) : '—'}</dd><small>${projectedCompliance !== null ? 'Proyectado vs. meta' : 'Meta sin definir'}</small></div>
        <div class="co-actual"><dt>Venta Total ERP</dt><dd>${fitValue(money(erpSalesValue))}</dd><small>${hasErpSales ? 'Facturado en ERP' : 'Sin registro en ERP'}</small></div>
      </dl>
    </article>
    <article class="co-card co-status">
      <header class="co-card-heading"><h2>Estado de oportunidades</h2><small>${stageTotal} en total</small></header>
      <ul>${stageRows.map(({ stage, label, count }) => {
        const content = `<span><i class="co-dot co-dot-${stage.toLowerCase()}"></i>${e(label)}</span><b>${count}</b>`;
        return `<li>${opportunityListVisible ? `<a href="${reportLink('etapa', stage)}">${content}${icon('ArrowUpRight')}</a>` : `<div>${content}</div>`}</li>`;
      }).join('')}</ul>
    </article>
  </section>`;

  const groups = commercialPriorities(opportunities, today);
  const canScheduleCalendar = canVisitModulePath(user, '/app/calendario');
  const date = (value: string) => value.split('-').reverse().join('/');
  const priorities = `<section id="prioridades" class="co-card co-priorities" aria-labelledby="priority-title">
    <header class="co-card-heading co-priority-heading">
      <h2 id="priority-title">Siguiente acción</h2>
      <div class="co-switch co-priority-controls" data-commercial-priority-controls role="group" aria-label="Filtrar prioridades" hidden>${groups.map((group, index) =>
        `<button type="button" data-priority="${group.key}" aria-pressed="${index === 0}" aria-controls="priority-${group.key}">${group.label} <b>${group.items.length}</b></button>`,
      ).join('')}</div>
      ${linkButton(reportLink('grupo', 'abiertas'), 'Abrir oportunidades')}
    </header>
    ${groups.map((group, index) => `<div id="priority-${group.key}" ${index ? 'hidden' : ''}>
      <div class="co-table-wrap" tabindex="0" role="region" aria-label="${group.label}"><table class="co-table co-priority-table">
      <thead><tr><th scope="col">Cuenta / solución</th><th scope="col">Valor estimado</th><th scope="col">Cierre previsto</th><th scope="col">Acción</th></tr></thead>
      <tbody>${group.items.length ? group.items.slice(0, 5).map((item) => {
        const canEditOpp = canOpenOpportunity && canEditCommercialOpportunity(user, item.asesor_id, item.creada_por, item.tienda, item.asignada_por_equipo);
        const scheduleHref = `/app/calendario?nueva=1&oportunidad=${Number(item.id)}${Number(item.cliente_id) ? '&cuenta=' + Number(item.cliente_id) : ''}`;
        const actionsHtml = [
          canEditOpp ? linkButton('/portal/oportunidades?editar=' + Number(item.id), 'Revisar') : '',
          canScheduleCalendar ? `<a class="co-action" href="${e(scheduleHref)}" title="Agendar seguimiento en Calendario">${icon('CalendarPlus')}Agendar</a>` : '',
        ].filter(Boolean).join(' ');
        return `<tr>
        <td><strong>${e(item.razon_social || 'Sin cuenta asociada')}</strong><small>${e(item.lineas_solucion || 'Sin solución registrada')} · ${e(item.asesor || 'Sin asesor registrado')}</small></td>
        <td>${money(amount(item))}</td><td>${item.days === null ? 'Sin fecha' : `<time datetime="${item.closeDate}">${date(item.closeDate)}</time><small${item.days < 0 ? ' class="co-overdue"' : ''}>${item.days < 0 ? `Vencido hace ${Math.abs(item.days)} días` : item.days === 0 ? 'Cierra hoy' : `En ${item.days} días`}</small>`}</td>
        <td><div class="co-priority-actions">${actionsHtml || '—'}</div></td>
      </tr>`;
      }).join('') : `<tr><td class="co-priority-empty" colspan="4">${icon('CircleCheck')} ${group.key === 'all' ? 'No hay oportunidades por atender con los filtros actuales.' : 'No hay oportunidades en este grupo con los filtros actuales.'}</td></tr>`}</tbody></table></div>
      <span data-priority-caption class="co-sr-only">${Math.min(5, group.items.length)} de ${group.items.length} oportunidades</span>
    </div>`).join('')}
    <span data-priority-announcement class="co-sr-only" role="status"></span>
  </section>`;

  const impacted = (row: Record<string, unknown>) => Boolean(row.tipo_cuenta && row.tipo_cuenta !== 'NUEVO');
  const reachedForecast = (row: Record<string, unknown>) => row.tipo_cuenta === 'FORECAST';
  const impactedCount = accounts.filter(impacted).length;
  const reachedCount = accounts.filter(reachedForecast).length;
  const lostIds = new Set(lost.map((row) => Number(row.cliente_id)));
  const ongoingIds = new Set([...active, ...won].map((row) => Number(row.cliente_id)));
  const discardedCount = accounts.filter((row) => lostIds.has(Number(row.id)) && !ongoingIds.has(Number(row.id))).length;
  const funnel = `<article class="co-card">
    <header class="co-card-heading"><h2>Avance de las cuentas</h2>${linkButton(queryLink('/portal/clientes', accountFilters), 'Ver cuentas')}</header>
    <div class="co-funnel">${[
      ['Cuentas totales', accounts.length],
      ['Cuentas impactadas', impactedCount],
      ['Llegaron a forecast', reachedCount],
      ['Descartadas', discardedCount],
    ].map(([label, count]) => `<div><div class="co-funnel-label"><span>${label}</span><strong>${count} · ${percentage(Number(count), accounts.length)}</strong></div>
      <span class="co-bar" aria-hidden="true"><i style="width:${percent(Number(count), accounts.length)}%"></i></span></div>`).join('')}</div>
  </article>`;

  const team = scopedExecutives.map((executive) => {
    const id = Number(executive.id);
    const portfolio = accounts.filter((row) => Number(accountOwner(row)) === id);
    const assignedActive = active.filter((row) => Number(opportunityOwner(row)) === id);
    return {
      id, name: String(executive.nombre), accounts: portfolio.length, impacted: portfolio.filter(impacted).length,
      reached: portfolio.filter(reachedForecast).length,
      activeCount: assignedActive.length, value: sum(assignedActive),
      won: sum(won.filter((row) => Number(opportunityOwner(row)) === id)),
      target: Number(executive.meta ?? 0),
    };
  });
  const performanceRows = team.filter((row) => personal || advisorIds.has(row.id));
  const performanceTotal = performanceRows.reduce((total, row) => ({
    accounts: total.accounts + row.accounts,
    impacted: total.impacted + row.impacted,
    reached: total.reached + row.reached,
    activeCount: total.activeCount + row.activeCount,
    value: total.value + row.value,
    won: total.won + row.won,
    target: total.target + row.target,
  }), { accounts: 0, impacted: 0, reached: 0, activeCount: 0, value: 0, won: 0, target: 0 });
  const advisorName = (id: number, name: string, withAvatar = false) => {
    const label = withAvatar ? accountAvatar(name) + `<span>${e(name)}</span>` : e(name);
    const style = withAvatar ? ' class="acct-cell"' : '';
    return !teamAccess || advisorIds.has(id)
      ? `<a${style} href="${dashboardLink(id)}">${label}</a>`
      : `<span${style}>${label}</span>`;
  };
  const performanceCells = (row: typeof performanceTotal) =>
    `<td>${row.accounts}</td><td>${row.impacted}</td><td>${percentage(row.impacted, row.accounts)}</td><td>${percentage(row.reached, row.impacted)}</td><td>${row.activeCount}</td><td>${money(row.value)}</td><td>${row.target ? money(row.target) : '—'}</td><td>${row.target ? ratio(row.value / row.target) : '—'}</td><td>${money(row.won)}</td>`;
  const executiveRows = performanceRows.map((row) =>
    `<tr><th scope="row">${advisorName(row.id, row.name, true)}</th>${performanceCells(row)}</tr>`,
  ).join('');
  const performance = `<article class="co-card" id="equipo" aria-labelledby="executive-title">
    <header class="co-card-heading"><h2 id="executive-title">${personal ? 'Mi desempeño' : 'Desempeño por ejecutivo'}</h2>${personal ? '' : `<small>${countLabel(performanceRows.length, 'ejecutivo', 'ejecutivos')}</small>`}</header>
    <div class="co-table-wrap" tabindex="0" role="region" aria-labelledby="executive-title"><table class="co-table co-team-table">
      <thead><tr>${['Ejecutivo', 'Cuentas', 'Impactadas', '% impacto', '% a forecast', 'Forecast', 'Forecast activo', 'Meta', 'Cobertura', 'Ganado'].map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${executiveRows || '<tr><td colspan="10" class="co-priority-empty">No hay ejecutivos para mostrar.</td></tr>'}</tbody>
      <tfoot><tr><th scope="row">Total</th>${performanceCells(performanceTotal)}</tr></tfoot>
    </table></div>
  </article>`;
  const ranked = team.filter((row) => row.id && row.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);
  const rankMax = ranked[0]?.value || 1;
  const ranking = `<article class="co-card">
    <header class="co-card-heading"><h2>${icon('Trophy')}Quién impulsa el forecast</h2></header>
    ${ranked.length ? `<ol class="co-ranking">${ranked.map((row) =>
      `<li><div>${advisorName(row.id, row.name)}<strong>${money(row.value)}</strong></div><span class="co-bar" role="meter" aria-label="Forecast de ${e(row.name)}" aria-valuemin="0" aria-valuemax="${rankMax}" aria-valuenow="${row.value}" aria-valuetext="${money(row.value)}"><i style="width:${percent(row.value, rankMax)}%"></i></span></li>`,
    ).join('')}</ol>` : '<div class="co-empty">El ranking aparecerá cuando haya forecast activo.</div>'}
  </article>`;

  const solutionCents = new Map<string, number>();
  for (const row of active) {
    const cents = Math.round(amount(row) * 100);
    if (cents <= 0) continue;
    const solutions = [...new Set(savedOpportunitySolutions(row.lineas_solucion).map(canonicalOpportunitySolution))];
    if (!solutions.length) solutions.push('Sin solución');
    const share = Math.floor(cents / solutions.length);
    solutions.forEach((name, index) => {
      solutionCents.set(name, (solutionCents.get(name) || 0) + share + (index < cents % solutions.length ? 1 : 0));
    });
  }
  const colors = ['#126955', '#20a183', '#498ab0', '#9575b7', '#dba252', '#6b837a', '#9e5964', '#36614e'];
  const solutionTotal = [...solutionCents.values()].reduce((total, cents) => total + cents, 0);
  let angle = 0;
  const solutionValues = [...solutionCents.entries()].sort((a, b) => b[1] - a[1]).map(([name, cents], index) => {
    const color = colors[index % colors.length];
    const start = angle;
    angle += cents / solutionTotal * 100;
    return { name, value: cents / 100, color, arc: `${color} ${start}% ${angle}%` };
  });
  const distribution = `<article class="co-card">
    <header class="co-card-heading"><h2>${icon('ChartPie')}Distribución por solución</h2></header>
    ${solutionValues.length ? `<div class="co-distribution"><div class="co-donut" aria-hidden="true" style="--co-arcs:${solutionValues.map((solution) => solution.arc).join(',')}"><strong>${fitValue(money(solutionTotal / 100))}</strong></div>
      <ul>${solutionValues.map((solution) => `<li><span><i class="co-dot" style="--co-dot:${solution.color}"></i>${e(solution.name)}</span><strong>${money(solution.value)}</strong></li>`).join('')}</ul></div>`
      : '<div class="co-empty">No hay soluciones con valor activo en este período.</div>'}
  </article>`;

  const maxStage = Math.max(1, ...stageRows.map((stage) => stage.value));
  const breakdown = `<section class="co-card" id="etapas" aria-labelledby="stage-title">
    <header class="co-card-heading"><h2 id="stage-title">Desglose de oportunidades en forecast</h2>
      <div class="co-switch" data-commercial-stage-switch role="group" aria-label="Presentación del desglose" hidden><button type="button" data-stage-view="chart" aria-pressed="true" aria-controls="stage-chart">${icon('ChartNoAxesColumn')}Gráfico</button><button type="button" data-stage-view="table" aria-pressed="false" aria-controls="stage-table">${icon('Table2')}Tabla</button></div>
    </header>
    <div class="co-stages" id="stage-chart" role="group" aria-label="Valor de las oportunidades por etapa">${stageRows.map((item) =>
      `<${opportunityListVisible ? 'a' : 'div'} class="co-stage"${opportunityListVisible ? ` href="${reportLink('etapa', item.stage)}"` : ''} title="${e(item.label)}"><div><b>${item.stage === 'PERDIDA' ? 'Perdido' : item.stage}</b><small>${countLabel(item.count, 'oportunidad', 'oportunidades')}</small></div><strong>${fitValue(money(item.value))}</strong><span class="co-bar" aria-hidden="true"><i style="width:${percent(item.value, maxStage)}%"></i></span></${opportunityListVisible ? 'a' : 'div'}>`,
    ).join('')}</div>
    <div class="co-table-wrap co-stage-table" id="stage-table" tabindex="0" role="region" aria-label="Tabla de oportunidades por etapa"><table class="co-table">
      <thead><tr><th scope="col">Etapa</th><th scope="col">Oportunidades</th><th scope="col">Valor</th></tr></thead>
      <tbody>${stageRows.map((item) => {
        const label = e(item.label);
        return `<tr><th scope="row">${opportunityListVisible ? `<a href="${reportLink('etapa', item.stage)}">${label}</a>` : label}</th><td>${item.count}</td><td>${money(item.value)}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${stageTotal}</td><td>${money(stageRows.reduce((total, row) => total + row.value, 0))}</td></tr></tfoot>
    </table></div>
  </section>`;

  return `<div class="commercial-overview" data-commercial-board>
    ${filtersHeader}
    <div class="co-navigation">
      <nav class="co-section-links" data-commercial-sections aria-label="Secciones del tablero">${opportunitiesVisible ? `<a href="#panorama" aria-current="location">${icon('ChartNoAxesCombined')}Panorama</a><a href="#prioridades">Siguiente acción</a>` : ''}
        <a href="#pipeline">${opportunitiesVisible ? 'Pipeline' : 'Avance de cuentas'}</a>
        ${accountsVisible && opportunitiesVisible ? `<a href="#equipo">${personal ? 'Mi desempeño' : 'Equipo'}</a>` : ''}
        ${opportunitiesVisible ? '<a href="#etapas">Desglose por etapa</a>' : ''}</nav>
      ${advisorFilter}
      <small>Valores en pesos colombianos (COP)</small>
    </div>
    ${opportunitiesVisible ? overview + priorities : ''}
    <section class="${accountsVisible && opportunitiesVisible ? 'co-pair' : ''}" id="pipeline" aria-label="${opportunitiesVisible ? 'Pipeline de oportunidades' : 'Avance de cuentas'}">${opportunitiesVisible ? pipeline : ''}${accountsVisible ? funnel : ''}</section>
    ${accountsVisible && opportunitiesVisible ? performance : ''}
    ${opportunitiesVisible ? `<section class="co-pair co-insights" aria-label="Ranking y soluciones">${ranking}${distribution}</section>${breakdown}` : ''}
  </div>`;
}

export function dashboard(user: User, tickets: Ticket[], data: Awaited<ReturnType<PortalStore['summary']>>) {
  const { levels, agents } = data;
  const client = user.rol === 'CLIENTE',
    support = user.rol === 'SOPORTE';
  const showTickets = canVisitModulePath(user, '/tickets');
  const showAccounts = canSeeAccounts(user);
  const accountLink = canVisitModulePath(user, '/portal/clientes') ? '/portal/clientes' : '/app/cuentas/estado';
  const closed = tickets.filter((t) => isClosed(t.estado)).length;
  const active = tickets.length - closed;
  const clients = levels.reduce((sum, l) => sum + Number(l.total), 0);
  const cards = `<section class="metrics">${support && showTickets ? metric('Tickets asignados', tickets.length, 'Inbox', '/tickets?cola=propios') : ''}
 ${client ? metric('Nivel actual', user.nivel || 'PLATA', 'Award', '/beneficios') : showAccounts ? metric(support ? 'Mis clientes' : 'Clientes', clients, 'Users', accountLink) : ''}
 ${showTickets ? metric('Tickets abiertos', active, 'Ticket', support ? '/tickets?estado=activos&cola=propios' : '/tickets?estado=activos') : ''}
 ${!support && !client ? metric('Agentes', agents, 'Headset', '/portal/agentes') : showTickets ? metric('Tickets cerrados', closed, 'CircleCheck', support ? '/tickets?estado=cerrados&cola=propios' : '/tickets?estado=cerrados') : ''}</section>`;
  const breakdown = `<article class="card"><h2>Clientes por nivel</h2><div class="distribution"><div class="ring" style="--silver:${(100 * Number(levels.find((l) => l.nivel === 'PLATA')?.total ?? 0)) / (clients || 1)}%;--gold:${(100 * Number(levels.find((l) => l.nivel === 'ORO')?.total ?? 0)) / (clients || 1)}%"><strong>${clients}</strong></div><div>${['Plata', 'Oro', 'Diamante'].map((label) => `<a class="tier-link" href="/portal/clientes?nivel=${label.toUpperCase()}"><i></i>${label}<b>${levels.find((l) => l.nivel === label.toUpperCase())?.total ?? 0}</b></a>`).join('')}</div></div></article>`;
  const queue = `<article class="card"><h2>Estado de solicitudes</h2>${states
    .map((s) => {
      const count = tickets.filter((t) => (s === 'FINALIZADO' ? isClosed(t.estado) : t.estado === s)).length;
      const target = s === 'FINALIZADO' ? 'cerrados' : encodeURIComponent(s);
      return `<a class="queue" href="/tickets?${support ? 'cola=propios&amp;' : ''}estado=${target}">${badge(s)}<progress max="${tickets.length || 1}" value="${count}"></progress>${count}</a>`;
    })
    .join('')}</article>`;
  return (
    heading(
      client ? 'Mi dashboard' : support ? 'Panel de soporte' : 'Resumen general',
      support && showTickets
        ? '<a class="btn" href="/tickets?cola=libres">' + icon('Inbox') + 'Sin agente</a>'
        : client && user.agente_id ? newTicket : '',
    ) +
    (client && user.nivel_proyectado
      ? `<p class="notice">Nivel proyectado para el próximo semestre: ${e(user.nivel_proyectado)}</p>`
      : '') +
    cards +
    (!client ? `<section class="charts">${showTickets ? queue : ''}${showAccounts && accountLink === '/portal/clientes' ? breakdown : ''}</section>` : '') +
    (showTickets ? `<section class="card"><div class="row"><h2>Tickets recientes</h2><a href="${support ? '/tickets?cola=propios' : '/tickets'}">Ver todos ${icon('ArrowRight')}</a></div>${ticketTable(tickets.slice(0, 6), user)}</section>` : '')
  );
}
function badge(status: string) {
  const upper = status.toUpperCase();
  const tone =
    isClosed(upper) || ['COMPLETADA', 'APROBADO', 'PUBLICADO', 'GANADA'].includes(upper)
      ? 'closed'
      : ['PRIORIDAD', 'ESCALADO', 'RECHAZADO', 'PERDIDA'].includes(upper)
        ? 'urgent'
        : '';
  return `<span class="badge ${tone}">${e(status.toLowerCase())}</span>`;
}
interface TableRow {
  cells: string[];
  search?: string;
  drawer?: { sub: string; title: string; badgeHtml?: string; body: string; foot: string };
}

function table(labels: string[], rows: (string[] | TableRow)[], selectAccounts = false, emptyMessage?: string) {
  if (!rows.length && !emptyMessage) return '<p class="empty">Sin registros para mostrar.</p>';
  const selection = selectAccounts
    ? `<th scope="col" class="account-select-cell">${checkbox('data-select-all-accounts aria-label="Seleccionar todas las cuentas"')}</th>`
    : '';
  return `<div class="scroll"><table><thead><tr>${selection}${labels.map((l) => `<th scope="col">${e(l)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((entry) => {
      const item: TableRow = Array.isArray(entry) ? { cells: entry } : entry;
      const attrs = item.drawer
        ? ` class="row-item" tabindex="0" data-search="${e(item.search ?? '')}"`
        : '';
      const tpl = item.drawer
        ? `<template class="drawer-tpl" data-sub="${e(item.drawer.sub)}" data-title="${e(item.drawer.title)}"><div class="drawer-badge-tpl">${item.drawer.badgeHtml ?? ''}</div>${item.drawer.body}<div class="drawer-foot-tpl">${item.drawer.foot}</div></template>`
        : '';
      const last = item.cells.length - 1;
      return `<tr${attrs}>${item.cells.map((cell, idx) => `<td>${cell}${idx === last ? tpl : ''}</td>`).join('')}</tr>`;
    })
    .join('') || `<tr><td colspan="${labels.length}"><p class="empty">${e(emptyMessage)}</p></td></tr>`}</tbody></table></div><p hidden id="no-results">Sin coincidencias.</p>`;
}
function search() {
  return `<label class="table-search">${icon('Search')}<input type="search" placeholder="Buscar en la tabla" aria-label="Buscar en la tabla"></label>`;
}
export function b2bStoreOpportunities(rows: Record<string, unknown>[], user: User, token: string) {
  const tools = `<div class="row">
    <a class="btn secondary" href="/reporte-de-cuenta" target="_blank" rel="noopener">${icon('ArrowUpRight')}Formulario público</a>
    ${isB2BStoreExecutive(user) && canSeeAccounts(user) && canVisitModulePath(user, '/portal/oportunidades')
      ? `<a class="btn" href="/portal/oportunidades?nuevo=1">${icon('Plus')}Nueva oportunidad</a>` : ''}
  </div>`;
  return heading('B2B Store', tools) + `<article class="card opportunities-table">
    <div class="row table-bar compact-bar">${search()}<span class="count-chip">${rows.length} ${rows.length === 1 ? 'pendiente' : 'pendientes'}</span></div>
    ${table(['ID', 'NIT', 'Cuenta', 'Tienda / Sede', 'Valor', 'Fecha de creación', 'Asignación', 'Acción'], rows.map((row) => [
      '#' + Number(row.id), e(row.nit_cc), `<strong>${e(row.razon_social)}</strong><br><small>${e(row.lineas_solucion)}</small>`,
      `${e(row.tienda)}<br><small>${e(row.asesor_nombre)}</small>`,
      money(Number(row.valor_estimado || 0)), e(row.fecha_creacion),
      '<span class="pill b2b-pending">Asignación pendiente</span>',
      `<form method="post" action="/app/oportunidades/b2b-store/tomar" aria-label="Tomar oportunidad #${Number(row.id)}">
        ${csrf(token)}<input type="hidden" name="id" value="${Number(row.id)}"><button type="submit">Tomar oportunidad</button>
      </form>`,
    ]), false, 'No hay oportunidades pendientes de asignación.')}</article>`;
}
function ticketTable(rows: Ticket[], user?: User) {
  const showClient = Boolean(user && user.rol !== 'CLIENTE');
  return table(
    showClient
      ? ['Ticket', 'Asunto', 'Cliente', 'Estado', 'Actualización', '']
      : ['Ticket', 'Asunto', 'Estado', 'Actualización', ''],
    rows.map((t) => [
      `#${t.id}`,
      `<a href="/tickets/${t.id}">${e(t.asunto)}</a>`,
      ...(showClient ? [customerLink(user!, t)] : []),
      badge(t.estado),
      e(t.actualizado_en?.slice(0, 10) ?? '—'),
      `<a aria-label="Ver ticket ${t.id}" href="/tickets/${t.id}">${icon('ChevronRight')}</a>`,
    ]),
  );
}
export function ticketList(
  rows: Ticket[],
  user: User,
  query: Record<string, string>,
  token: string,
  alerts: Record<string, unknown>[],
) {
  const staff = user.rol !== 'CLIENTE';
  const queue = query.cola;
  const filter = query.estado;
  const visible = rows.filter((t) => {
    if (queue === 'propios' && t.soporte_id !== user.id) return false;
    if (queue === 'libres' && t.soporte_id) return false;
    if (
      queue === 'departamento' &&
      (!user.departamento_id || t.departamento_id !== user.departamento_id || t.soporte_id)
    )
      return false;
    if (filter === 'activos') return !isClosed(t.estado);
    if (filter === 'cerrados') return isClosed(t.estado);
    return !filter || t.estado === filter;
  });
  const queues = [
    ['', 'Todas las bandejas'],
    ['libres', 'Sin agente'],
  ];
  if (user.rol === 'SOPORTE') queues.push(['propios', 'Asignados a mí']);
  if (user.departamento_id) queues.push(['departamento', 'Cola de mi departamento']);
  const options = (items: string[][], value: string) =>
    items
      .map(
        ([key, label]) => `<option value="${e(key)}" ${key === value ? 'selected' : ''}>${e(label)}</option>`,
      )
      .join('');
  const createTicketHref = query.cliente ? '/tickets/nuevo?cliente=' + Number(query.cliente) : '/tickets/nuevo';
  const tools = staff
    ? `<div class="row">${canVisitModulePath(user, '/tickets/plantillas') ? '<a href="/tickets/plantillas">Respuestas rápidas</a>' : ''}${canVisitModulePath(user, createTicketHref) ? `<a class="btn" href="${createTicketHref}">${icon('Plus')}Crear ticket</a>` : ''}</div>`
    : user.agente_id
      ? newTicket
      : '<a href="/contacto">Solicitar asesor</a>';
  const notices = alerts.length
    ? `<details id="avisos" class="card"><summary>Avisos pendientes (${alerts.length})</summary>${alerts.map((a) => '<p>' + e(a.mensaje) + '</p>').join('')}<form action="/tickets/avisos" method="post">${csrf(token)}<button>Marcar todos como leídos</button></form></details>`
    : '';
  return (
    heading('Tickets', tools) +
    notices +
    `<section class="card"><div class="row"><form class="row">${query.cliente ? `<input type="hidden" name="cliente" value="${Number(query.cliente)}">` : ''}${user.rol === 'ADMIN' && query.agente ? `<input type="hidden" name="agente" value="${Number(query.agente)}">` : ''}${user.rol === 'ADMIN' && query.departamento ? `<input type="hidden" name="departamento" value="${Number(query.departamento)}">` : ''}${staff ? `<select name="cola" aria-label="Bandeja">${options(queues, queue)}</select>` : ''}<select name="estado" aria-label="Estado">${options([['', 'Todos los estados'], ['activos', 'Activos'], ['cerrados', 'Cerrados'], ...states.map((s) => [s, s])], filter)}</select></form>${search()}</div>
 ${table(
   ['Ticket', 'Asunto', 'Cliente', 'Estado', 'Acciones'],
   visible.map((t) => {
     const agentCell =
       user.rol === 'ADMIN' && t.soporte_id
         ? `<a href="/tickets?agente=${Number(t.soporte_id)}">${e(t.agente)}</a>`
         : user.rol === 'ADMIN' && t.departamento_id
           ? `<a href="/tickets?departamento=${Number(t.departamento_id)}">${e(t.departamento)}</a>`
           : e(t.agente || t.departamento || 'Sin asignar');
     const actionHtml = `<div class="actions"><a class="icon-btn" href="/tickets/${t.id}" title="Ver detalle" aria-label="Ver ticket ${t.id}">${icon('Eye')}</a>${
       user.rol === 'ADMIN'
         ? `<form method="post" action="/tickets/${t.id}">${csrf(token)}<button class="icon-btn danger" name="action" value="eliminar" title="Eliminar ticket" aria-label="Eliminar ticket ${t.id}" data-confirm="Se eliminará el ticket #${t.id} y todo su historial." data-confirm-title="Eliminar ticket">${icon('Trash2')}</button></form>`
         : ''
     }</div>`;
     const drawerBody = `<div class="drawer-section"><dl class="drawer-dl"><dt>Cliente</dt><dd>${customerLink(user, t)}</dd><dt>Agente / Cola</dt><dd>${agentCell}</dd><dt>Categoría</dt><dd>${e(t.categoria || '—')}</dd><dt>Actualización</dt><dd>${e(t.actualizado_en ?? t.creado_en)}</dd></dl></div>`;
     const drawerFoot = `<a class="btn" href="/tickets/${t.id}">${icon('ArrowUpRight')}Abrir ticket</a>${actionHtml}`;
     return {
       cells: [
         '#' + t.id,
         `<a href="/tickets/${t.id}">${e(t.asunto)}</a>`,
         customerLink(user, t),
         badge(t.estado),
         actionHtml,
       ],
       search: [t.id, t.asunto, t.categoria, t.cliente, t.agente, t.departamento, t.estado].join(' '),
       drawer: {
         sub: `Ticket #${t.id} · ${t.categoria || 'Soporte'}`,
         title: String(t.asunto),
         badgeHtml: badge(t.estado),
         body: drawerBody,
         foot: drawerFoot,
       },
     };
   }),
 )}</section>`
  );
}
export function customerLink(user: User, t: Ticket) {
  const allowed =
    user.rol === 'CLIENTE' ? t.usuario_id === user.id : canEditCommercialRecord(user, t.asesor, t.cuenta_creada_por, t.asignada_por_equipo);
  return allowed && canSeeAccounts(user) ? `<a href="/clientes/${Number(t.usuario_id)}">${e(t.cliente)}</a>` : e(t.cliente);
}

function chipSlug(val: string) {
  return String(val)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
function companyTypeChip(raw: unknown, href?: string) {
  const text = String(raw || '').trim();
  if (!text) return '—';
  const cls = `crm-chip crm-size size-${chipSlug(text)}`;
  return href ? `<a class="${cls}" href="${href}">${e(text)}</a>` : `<span class="${cls}">${e(text)}</span>`;
}
function segmentChip(raw: unknown, href?: string) {
  const text = String(raw || '').trim();
  if (!text) return '—';
  const cls = `crm-chip crm-seg seg-${chipSlug(text)}`;
  const label = e(segmentLabels[text] ?? text);
  return href ? `<a class="${cls}" href="${href}">${label}</a>` : `<span class="${cls}">${label}</span>`;
}
function accountStageChip(raw: unknown, href?: string) {
  const text = String(raw || '').trim();
  if (!text) return '—';
  const cls = `crm-chip crm-stage stg-${chipSlug(text)}`;
  return href ? `<a class="${cls}" href="${href}">${e(text)}</a>` : `<span class="${cls}">${e(text)}</span>`;
}

function accountAvatar(name: string) {
  const text = String(name || '?').trim();
  const letters =
    text
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0] || '')
      .join('')
      .toUpperCase() || '?';
  let sum = 0;
  for (let i = 0; i < text.length; i++) sum = (sum + text.charCodeAt(i)) % 6;
  return `<i class="acct-avatar c${sum}" aria-hidden="true">${e(letters)}</i>`;
}

export function customerPage(
  user: User,
  c: User,
  benefits: Benefit[],
  tickets: Ticket[],
  contacts: Record<string, unknown>[] = [],
  opportunities: Record<string, unknown>[] = [],
  token = '',
) {
  const admin = user.rol === 'ADMIN',
    staff = admin || user.rol === 'SOPORTE';
  const manage = canEditCommercialRecord(user, c.agente_id, c.cuenta_creada_por, c.asignada_por_equipo);
  const plpActive = !isPlpHibernating() && canVisitModulePath(user, '/plp');
  const cases = '/tickets?cliente=' + c.id;
  const canSeeTickets = canVisitModulePath(user, cases);
  const canListAccounts = canVisitModulePath(user, '/portal/clientes');
  const canListOpportunities = canVisitModulePath(user, '/portal/oportunidades');
  const agent =
    canListAccounts && canViewCommercialTeam(user) && c.agente_id
      ? `<a href="/portal/clientes?agente=${c.agente_id}">${e(c.agente)}</a>`
      : e(c.agente || 'Sin asignar');
  const shortcuts = ((manage || canViewCommercialTeam(user)) && canListOpportunities
    ? `<a class="btn" href="/portal/oportunidades?cliente=${c.id}&amp;nuevo=1">${icon('Plus')}Nueva oportunidad</a>` : '') +
    (manage && canSeeTickets ? `<a class="btn secondary" href="/tickets/nuevo?cliente=${c.id}">${icon('Ticket')}Crear ticket</a>` : '');
  const actions = shortcuts ? `<div class="row">${shortcuts}</div>`
    : !staff && c.agente_id && canSeeTickets
      ? newTicket
      : '';
  const dossierBtn = (href: string, symbol: string, label: string) =>
    `<a class="icon-btn" href="${href}" title="${e(label)}" aria-label="${e(label)}">${icon(symbol)}</a>`;
  const dossierActions =
    (admin ? dossierBtn(`/portal/clientes?editar=${c.id}`, 'Pencil', 'Editar cuenta') : '') +
    (staff && canVisitModulePath(user, '/app/calendario')
      ? dossierBtn(`/app/calendario?nueva=1&cuenta=${c.id}`, 'CalendarPlus', 'Agendar actividad')
      : '') +
    (manage && plpActive && canListAccounts
      ? dossierBtn(`/portal/clientes?ajuste=${c.id}`, 'SlidersHorizontal', admin ? 'Ajustar nivel VIP' : 'Solicitar cambio de nivel VIP')
      : '') +
    (admin && plpActive ? dossierBtn(`/portal/aprobaciones?cliente=${c.id}`, 'ListChecks', 'Aprobaciones') : '') +
    (admin ? dossierBtn(`/portal/auditoria?usuario=${c.id}`, 'History', 'Auditoría') : '');
  const tags = String(c.etiquetas ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const primaryContact = contacts[0];
  const contactEmail = primaryContact?.correo || c.email;
  const contactPhone = primaryContact?.telefono || c.telefono;
  const crmDetails = [
    ['Nombre o razón social', e(c.nombre_empresa || c.nombre)],
    ['ID / NIT', e(c.tax_id || '—')],
    [
      'Tipo de empresa',
      c.tipo_empresa
        ? companyTypeChip(c.tipo_empresa, canListAccounts ? `/portal/clientes?tipo_empresa=${encodeURIComponent(String(c.tipo_empresa))}` : undefined)
        : '—',
    ],
    [
      'Segmento (vertical)',
      c.segmento_vertical
        ? segmentChip(c.segmento_vertical, canListAccounts ? `/portal/clientes?segmento=${encodeURIComponent(String(c.segmento_vertical))}` : undefined)
        : '—',
    ],
    [
      'Estado de cuenta',
      c.tipo_cuenta
        ? accountStageChip(c.tipo_cuenta, canListAccounts ? `/portal/clientes?tipo_cuenta=${encodeURIComponent(String(c.tipo_cuenta))}` : undefined)
        : '—',
    ],
    ['Fuente de contacto', e(c.fuente_contacto || '—')],
    ['Correo electrónico', e(contactEmail || '—')],
    ['Teléfono', e(contactPhone || '—')],
  ];
  const contactRows = contacts.map((ct) => [
    e(ct.nombre),
    ct.cargo ? `<span class="pill">${e(ct.cargo)}</span>` : '—',
    e(ct.telefono || '—'),
    e(ct.correo || '—'),
    ...(manage && token
      ? [
          `<div class="actions"><form method="post" action="/clientes/${c.id}/contactos">${csrf(token)}<input type="hidden" name="contact_id" value="${Number(ct.id)}"><button class="icon-btn danger" name="action" value="eliminar" title="Eliminar contacto" aria-label="Eliminar contacto" data-confirm="¿Eliminar a ${e(ct.nombre)} de los contactos asociados?" data-confirm-title="Eliminar contacto">${icon('Trash2')}</button></form></div>`,
        ]
      : []),
  ]);
  const addContactForm =
    manage && token
      ? `<details class="add-contact"><summary>+ Agregar contacto asociado</summary><form class="fields" method="post" action="/clientes/${c.id}/contactos">${csrf(token)}<div class="form-grid"><label>Nombre contacto<input name="nombre" required maxlength="150"></label><label>Teléfono<input name="telefono" type="tel" maxlength="50"></label><label>Correo asociado<input name="correo" type="email" maxlength="254"></label><label>Cargo del contacto<select name="cargo"><option value="">Seleccionar</option>${contactRoles.map((r) => `<option value="${r}">${e(r)}</option>`).join('')}</select></label></div><div class="row"><button name="action" value="guardar">${icon('Plus')}Guardar contacto</button></div></form></details>`
      : '';
  const oppCard = staff && canSeeOpportunities(user)
    ? `<article class="card"><div class="row"><h2>Oportunidades</h2>${canListOpportunities ? `<a href="/portal/oportunidades?cliente=${c.id}">Ver todas ${icon('ArrowRight')}</a>` : ''}</div>${table(
        ['Cierre', 'Líneas de solución', 'Asesor', 'Estado'],
        opportunities.map((o) => [
          e(o.fecha_cierre || 'Sin fecha'),
          e(o.lineas_solucion),
          e(o.asesor),
          badge(String(o.estado)),
        ]),
      ).replace('id="no-results"', '')}</article>`
    : '';
  const openTickets = tickets.filter((t) => !isClosed(t.estado)).length;
  const recentTickets = canSeeTickets ? `<article class="card"><div class="row"><h2>Tickets recientes</h2><a href="${cases}">Ver todos ${icon('ArrowRight')}</a></div>${ticketTable(tickets.slice(0, 5)).replace('id="no-results"', '')}</article>` : '';
  const plpSection = plpActive ? `<details class="card plp-panel">
 <summary><div class="plp-summary"><i>${icon('Crown')}</i><div><b>Programa PLP · Fidelización y soporte</b><small>Nivel ${e(c.nivel || 'PLATA')}${c.nivel_proyectado ? ' → ' + e(c.nivel_proyectado) : ''} · ${openTickets} ticket${openTickets === 1 ? '' : 's'} · ${benefits.length} beneficios</small></div></div></summary>
 <div class="plp-content">
 <section class="metrics">${canSeeTickets ? metric('Tickets abiertos', openTickets, 'Inbox', cases + '&amp;estado=activos') : ''}${metric('Beneficios VIP', benefits.length, 'Gift', '#vip')}</section>
 ${recentTickets}
 <div class="row heading"><h2 id="vip">Beneficios VIP</h2>${admin ? `<a href="/portal/catalogo">Gestionar catálogo ${icon('ArrowRight')}</a>` : ''}</div><section class="vip-list">${benefitList(benefits)}</section>
 </div></details>` : recentTickets;
  return (
    `<div class="row heading"><div class="acct-title">${accountAvatar(c.nombre)}<div><h1>${e(c.nombre)}</h1>${tags.length ? `<div class="pills">${tags.map((t) => `<span class="tag-pill">${e(t)}</span>`).join('')}</div>` : ''}</div></div>${actions}</div>` +
    `<article class="card dossier"><div><small>Propietario</small><strong>${agent}</strong>${e(c.departamento || '')}</div>
 <div><small>Clasificación</small><strong>${e(c.tipo_empresa || 'Sin tipo')}</strong>${e([segmentLabels[c.segmento_vertical] ?? c.segmento_vertical, c.tipo_cuenta].filter(Boolean).join(' · ') || 'Sin segmento')}</div>
 <div><small>Contacto principal</small><strong>${e(primaryContact?.nombre || contactEmail || '—')}</strong>${e([primaryContact?.nombre ? contactEmail : '', contactPhone].filter(Boolean).join(' · '))}</div>
 ${
   dossierActions
     ? `<div><small>Acciones rápidas</small><div class="actions">${dossierActions}</div></div>`
     : ''
 }</article>
 <article class="card"><h2>Detalles de la cuenta</h2><div class="crm-grid">${crmDetails.map(([k, v]) => `<div><small>${e(k)}</small><b>${v}</b></div>`).join('')}</div></article>
 <article class="card" id="contactos"><div class="row"><h2>Contactos asociados (${contacts.length})</h2></div>${table(
   manage && token ? ['Nombre', 'Cargo', 'Teléfono', 'Correo', 'Acciones'] : ['Nombre', 'Cargo', 'Teléfono', 'Correo'],
   contactRows,
 ).replace('id="no-results"', '')}${addContactForm}</article>
 ${oppCard}
 ${manage || !staff ? plpSection : ''}`
  );
}

function formatChangeValue(value: unknown) {
  if (value == null || value === '') return '—';
  const text = String(value);
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      if (Object.hasOwn(parsed, 'nivel')) return 'Nivel: ' + e(parsed.nivel);
    }
  } catch {}
  return e(text);
}

const compactColumns: Record<string, string[]> = {
  oportunidades: ['ID', 'NIT', 'Cuenta', 'Valor', 'Ejecutivo', 'Fecha de creación', 'Estado', 'Probabilidad'],
  clientes: ['NIT', 'Cuenta', 'Estado de cuenta', 'Tipo', 'Segmento'],
  usuarios: ['Usuario', 'Rol', 'Departamento', 'Cuentas', 'Tickets'],
  agentes: ['Agente', 'Departamento', 'Clientes', 'Tickets'],
  departamentos: ['Departamento', 'Agentes', 'Tickets'],
  registros: ['Empresa', 'Perfil', 'Estado'],
  aprobaciones: ['Cliente', 'Cambio', 'Nuevo', 'Estado'],
  catalogo: ['Beneficio', 'Niveles', 'Individuales'],
  auditoria: ['Fecha', 'Usuario', 'Evento'],
  noticias: ['Título', 'Categoría', 'Estado'],
};
const longFields = new Set(['Descripción', 'Mensaje', 'Contenido', 'Motivo', 'Motivo de pérdida', 'Resumen']);
const statFields = new Set(['Tickets', 'Clientes', 'Cuentas', 'Agentes', 'Individuales']);

const drawerCalendarLabels: Record<ActivityType, string> = {
  REUNION: 'Agendar reunión',
  LLAMADA: 'Programar llamada',
  SEGUIMIENTO: 'Agendar seguimiento',
  VISITA: 'Agendar visita',
  TAREA: 'Crear tarea',
};

export function records(
  title: string,
  rows: Record<string, unknown>[],
  tools: string,
  actions: (row: Record<string, unknown>) => string,
  admin: boolean,
  key = '',
  options: { calendarQuickActions?: boolean; showAccountExecutive?: boolean } = {},
) {
  const accounts = key === 'clientes';
  const opportunities = key === 'oportunidades';
  const showAccountExecutive = Boolean(accounts && options.showAccountExecutive);
  const selectAccounts = accounts && admin;
  const allKeys = Object.keys(rows[0] ?? {}).filter((k) => !k.startsWith('_'));
  const preferred = compactColumns[key];
  const visibleKeys = preferred
    ? preferred.filter((k) => allKeys.includes(k))
    : allKeys;
  const keys = accounts
    ? (showAccountExecutive
        ? ['NIT', 'Cuenta', 'Estado de cuenta', 'Agente', 'Tipo', 'Segmento']
        : compactColumns.clientes)
    : opportunities
      ? compactColumns[key]
      : visibleKeys.length ? visibleKeys : allKeys;
  const labels = accounts
    ? (showAccountExecutive
        ? ['NIT', 'Razón social / Nombre', 'Estado', 'Ejecutivo', 'Tipo', 'Segmento']
        : ['NIT', 'Razón social / Nombre', 'Estado', 'Tipo', 'Segmento'])
    : keys;
  const editable = rows.some((row) => actions(row));
  const actionsColumn = editable && !accounts && !opportunities;

  function renderCell(row: Record<string, unknown>, k: string) {
    const raw = row[k];
    const value = e(raw ?? '—');
    if (opportunities) {
      if (k === 'ID') return `<button type="button" class="opportunity-id" data-open-record aria-label="Ver oportunidad ${Number(row._id)}">#${Number(row._id)}</button>`;
      if (k === 'Cuenta' && row._cliente) return `<a href="/clientes/${Number(row._cliente)}">${value}</a>`;
      if (k === 'Ejecutivo') {
        if (!raw) return 'Sin asignar';
        return admin && row._agente ? `<a href="/portal/oportunidades?agente=${Number(row._agente)}">${value}</a>` : value;
      }
      if (k === 'Estado' && raw) return `<span class="opportunity-state">${e(opportunityStateLabel(String(raw)))}</span>`;
      if (k === 'Probabilidad') {
        const chance = opportunityProbability(row._dias);
        if (!chance) return '—';
        return `<span class="opportunity-probability probability-${chance.code.toLowerCase()}" title="${chance.days} ${chance.days === 1 ? 'día' : 'días'} desde la creación">${chance.label}</span>`;
      }
    }
    if (accounts && k === 'Cuenta') {
      const name = String(row.Empresa || raw || row.Cliente || '—');
      return `<a class="acct-cell" href="/clientes/${Number(row._cliente ?? row._id)}">${accountAvatar(name)}<span>${e(name)}</span></a>`;
    }
    if (accounts && k === 'Agente') {
      if (!raw) return '<span class="muted">Sin asignar</span>';
      return row._agente ? `<a href="/portal/clientes?agente=${Number(row._agente)}">${value}</a>` : value;
    }
    if ((k === 'Cliente' || k === 'Empresa') && row._cliente)
      return `<a href="/clientes/${Number(row._cliente)}">${value}</a>`;
    if (k === 'Tipo' && raw && key === 'clientes')
      return companyTypeChip(raw, `/portal/clientes?tipo_empresa=${encodeURIComponent(String(raw))}`);
    if (k === 'Segmento' && raw && key === 'clientes')
      return segmentChip(raw, `/portal/clientes?segmento=${encodeURIComponent(String(raw))}`);
    if (k === 'Estado de cuenta' && raw && key === 'clientes')
      return accountStageChip(raw, `/portal/clientes?tipo_cuenta=${encodeURIComponent(String(raw))}`);
    if (k === 'Etiquetas' && raw)
      return `<div class="pills">${String(raw)
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => `<span class="tag-pill">${e(t)}</span>`)
        .join('')}</div>`;
    if (admin && k === 'Rol' && raw) {
      const label = staffProfileLabel(raw, row._perfil);
      return `<a class="pill" href="/portal/usuarios?rol=${e(raw)}">${e(label)}</a>`;
    }
    if (key === 'registros' && k === 'Perfil' && isCorporateProfile(raw)) return e(corporateProfiles[raw]);
    if (admin && (k === 'Agente' || k === 'Solicitante') && row._agente && raw)
      return `<a href="/portal/clientes?agente=${Number(row._agente)}">${value}</a>`;
    if (admin && k === 'Departamento' && row._departamento && raw)
      return `<a href="/portal/agentes?departamento=${Number(row._departamento)}">${value}</a>`;
    if (admin && k === 'Usuario' && row._usuario) {
      const href =
        row._rol === 'CLIENTE'
          ? '/clientes/' + Number(row._usuario)
          : row._rol === 'SOPORTE'
            ? '/portal/clientes?agente=' + Number(row._usuario)
            : '/portal/auditoria?usuario=' + Number(row._usuario);
      return `<a href="${href}">${value}</a>`;
    }
    if ((k === 'Nivel' || k === 'Proyección') && ['PLATA', 'ORO', 'DIAMANTE'].includes(String(raw)))
      return `<a class="pill" href="/portal/clientes?nivel=${e(raw)}">${value}</a>`;
    if (admin && k === 'Niveles' && raw)
      return `<div class="pills">${String(raw)
        .split(',')
        .filter(Boolean)
        .map((tier) => `<a class="pill" href="/portal/clientes?nivel=${e(tier)}">${e(tier)}</a>`)
        .join('')}</div>`;
    if (k === 'Tickets') {
      if (key === 'clientes' && row._cliente)
        return `<a class="pill" href="/tickets?cliente=${Number(row._cliente)}">${value}</a>`;
      if (admin && (key === 'agentes' || key === 'usuarios') && row._agente)
        return `<a class="pill" href="/tickets?agente=${Number(row._agente)}">${value}</a>`;
      if (admin && key === 'departamentos' && row._departamento)
        return `<a class="pill" href="/tickets?departamento=${Number(row._departamento)}">${value}</a>`;
    }
    if (admin && (k === 'Clientes' || k === 'Cuentas') && row._agente)
      return `<a class="pill" href="/portal/clientes?agente=${Number(row._agente)}">${value}</a>`;
    if (admin && k === 'Agentes' && row._departamento)
      return `<a class="pill" href="/portal/agentes?departamento=${Number(row._departamento)}">${value}</a>`;
    if (k === 'Estado' && raw) return badge(String(raw));
    if (key === 'aprobaciones' && (k === 'Anterior' || k === 'Nuevo')) return formatChangeValue(raw);
    return k === 'Valor' ? money(Number(raw)) : value;
  }

  return (
    heading(title, tools) +
    `<article class="card${accounts ? ' accounts-table' : ''}${opportunities ? ' opportunities-table' : ''}">${!accounts && rows.length ? `<div class="row table-bar compact-bar">${search()}<span class="count-chip">${rows.length} ${rows.length === 1 && opportunities ? 'oportunidad' : e(title.toLowerCase())}</span></div>` : ''}${table(
      actionsColumn ? [...labels, 'Acciones'] : labels,
      rows.map((row) => {
        const rowActions = editable ? actions(row) : '';
        const titleKey =
          ['Cuenta', 'Cliente', 'Usuario', 'Agente', 'Departamento', 'Empresa', 'Factura', 'Beneficio', 'Título', 'Evento'].find(
            (k) => row[k],
          ) ?? keys[0];
        const rowTitle = String(row[titleKey] ?? title);
        const subKey = ['Correo', 'Categoría', 'Fecha', 'Documento', 'Línea'].find(
          (k) => k !== titleKey && row[k],
        );
        const rowSub = subKey ? String(row[subKey]) : title;
        const badgeKey = ['Estado', 'Nivel', 'Rol'].find((k) => row[k]);
        const badgeHtml = badgeKey ? renderCell(row, badgeKey) : '';
        const stats = allKeys.filter((k) => statFields.has(k));
        const detailKeys = allKeys.filter(
          (k) => !longFields.has(k) && !statFields.has(k) && k !== titleKey && k !== badgeKey && !(opportunities && k === 'ID'),
        );
        if (opportunities) detailKeys.push('Probabilidad');
        const noteKeys = allKeys.filter((k) => longFields.has(k) && row[k]);
        const statsHtml = stats.length
          ? `<div class="drawer-stats">${stats.map((k) => `<div class="drawer-stat"><span>${e(k)}</span><strong>${renderCell(row, k)}</strong></div>`).join('')}</div>`
          : '';
        const detailsHtml = detailKeys.length
          ? `<div class="drawer-section"><dl class="drawer-dl">${detailKeys.map((k) => `<dt>${e(k)}</dt><dd>${renderCell(row, k)}</dd>`).join('')}</dl></div>`
          : '';
        const notesHtml = noteKeys
          .map((k) => `<div class="drawer-note"><small>${e(k)}</small><p>${e(row[k])}</p></div>`)
          .join('');
        const primaryCta =
          key === 'clientes' && row._cliente
            ? `<a class="btn" href="/clientes/${Number(row._cliente)}">${icon('ArrowUpRight')}Abrir ficha</a>`
            : (key === 'agentes' || key === 'usuarios') && row._agente
              ? `<a class="btn" href="/portal/clientes?agente=${Number(row._agente)}">${icon('ArrowUpRight')}Ver cuentas</a>`
              : key === 'departamentos' && row._departamento
                ? `<a class="btn" href="/portal/usuarios?departamento=${Number(row._departamento)}">${icon('ArrowUpRight')}Ver usuarios</a>`
                : '';
        const calAccountId = Number(row._cliente || (accounts ? row._id : 0)) || 0;
        const calOpportunityId = opportunities ? Number(row._id) || 0 : 0;
        const calendarQuickHtml =
          options.calendarQuickActions && (opportunities || accounts)
            ? `<div class="drawer-cal-actions" role="group" aria-label="Acciones rápidas de calendario">${(Object.entries(activityTypes) as [ActivityType, (typeof activityTypes)[ActivityType]][])
                .map(
                  ([typeKey, meta]) =>
                    `<button type="button" class="icon-btn drawer-cal-btn tone-${meta.tone}" data-quick-activity="${typeKey}"` +
                    (calAccountId ? ` data-activity-account="${calAccountId}"` : '') +
                    (calOpportunityId ? ` data-activity-opportunity="${calOpportunityId}"` : '') +
                    ` data-activity-record-name="${e(rowTitle)}" title="${drawerCalendarLabels[typeKey]}" aria-label="${drawerCalendarLabels[typeKey]}">${icon(meta.icon)}</button>`,
                )
                .join('')}</div>`
            : '';
        return {
          cells: [
            ...(selectAccounts ? [checkbox(`form="accounts-delete" name="cuentas" value="${Number(row._id)}" data-select-account aria-label="Seleccionar ${e(row.Empresa || rowTitle)}"`)] : []),
            ...keys.map((k) => renderCell(row, k)),
            ...(actionsColumn ? [rowActions] : []),
          ],
          search: allKeys.map((k) => String(row[k] ?? '')).join(' ') + (opportunities ? ' ' + opportunityStateLabel(String(row.Estado)) + ' ' + (opportunityProbability(row._dias)?.label ?? '') : ''),
          drawer: {
            sub: opportunities ? 'Oportunidad #' + Number(row._id) : rowSub,
            title: rowTitle,
            badgeHtml,
            body: statsHtml + detailsHtml + notesHtml,
            foot: primaryCta + calendarQuickHtml + rowActions,
          },
        };
      }),
      selectAccounts,
      opportunities ? 'Sin oportunidades para mostrar.' : undefined,
    )}</article>`
  );
}
export function benefitList(items: Benefit[]) {
  return items.length
    ? items
        .map(
          (b) =>
            `<article class="card benefit">${icon('Gift')}<h2>${e(b.nombre)}</h2><p>${e(b.descripcion)}</p></article>`,
        )
        .join('')
    : '<p>Sin beneficios asignados.</p>';
}
export function profile(user: User, token: string, error = '') {
  return (
    heading('Mi perfil') +
    `<div class="profile-grid">
 <form class="card fields" method="post" action="/perfil"><h2>Datos de la cuenta</h2>${csrf(token)}<label>Nombre<input name="nombre" required maxlength="${user.rol === 'CLIENTE' ? 180 : 100}" value="${e(user.nombre)}"></label><label>Teléfono<input name="telefono" type="tel" maxlength="50" value="${e(user.telefono ?? '')}"></label><label>NIT o cédula<input name="tax_id" maxlength="50" value="${e(user.tax_id ?? '')}"></label><label>Correo<input readonly value="${e(user.email)}"></label><label>Perfil<input readonly value="${e(staffProfileLabel(user.rol, user.perfil_corporativo))}"></label><button name="action" value="datos">Guardar datos</button></form>
 <form class="card fields" method="post" action="/perfil"><h2>Seguridad y contraseña</h2>${error ? `<p role="alert">${e(error)}</p>` : ''}${csrf(token)}<label>Contraseña actual<input name="actual" type="password" required autocomplete="current-password" maxlength="256"></label><label>Nueva contraseña · mínimo 8 caracteres con letras y números<input name="nueva" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label><label>Confirmar nueva contraseña<input name="confirmar" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label><button name="action" value="password">${icon('KeyRound')}Cambiar contraseña</button></form>
 </div>`
  );
}
