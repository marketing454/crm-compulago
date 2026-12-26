import { accountDocument } from './accounts';
import { escapeHtml as e, icon, labeledCheckbox, money, page, passwordInput, records, signinPage } from './portal.views';
import { User, PortalStore } from './portal.store';
import { tiers } from './operations';
import { canCreateCommercialAccount, canEditCommercialOpportunity, canManageCommercialGoals, canViewCommercialTeam, commercialAccountOwnerSql, commercialOpportunityOwnerSql, corporateExecutivesSql, corporateProfiles, executiveOpportunitySql, isCorporateProfile, managedCorporateProfiles, mustAssignCommercialExecutive, superAdminApproval, type ManagedCorporateProfile } from './corporate-profiles';
import { canSeeAccounts, canVisitModulePath, profileModuleCatalog } from './module-access';
import { activityModal } from './calendar-views';
import { isPlpHibernating } from '../loyalty/plp-access';
import type { RowDataPacket } from 'mysql2/promise';
import { canonicalOpportunitySolution, formatOpportunityAmount, isOpportunityWorkflowStage, opportunityAge, opportunityCreatedDay, opportunityProbability, opportunitySolutions, opportunityWorkflow, opportunityAmountPattern, opportunityStateLabel, opportunityToday, savedOpportunitySolutions, selectedOpportunitySolutions, validOpportunityDate } from './opportunities';
import {
  accountStatuses,
  companyTypes,
  compulagoStores,
  contactRoles,
  opportunityProfiles,
  segmentLabels,
  verticalSegments,
} from './sections';

function input(
  label: string,
  name: string,
  value: unknown = '',
  type = 'text',
  attrs = 'required maxlength="100"',
) {
  return `<label>${label}<input type="${type}" name="${name}" value="${e(value)}" ${attrs}></label>`;
}
function select(label: string, name: string, options: string[], value: unknown = '') {
  return `<label>${label}<select name="${name}">${options.map((o) => `<option ${o === value ? 'selected' : ''}>${e(o)}</option>`).join('')}</select></label>`;
}
function profileSelect(label: string, selected: unknown = '', legacy = false, publicSignup = false) {
  const options: [string, string][] = publicSignup ? managedCorporateProfiles.map((profile) => [profile, corporateProfiles[profile]])
    : Object.entries(corporateProfiles);
  if (legacy) options.push(['CLIENTE', 'Cliente'], ['SOPORTE', 'Soporte']);
  return `<label>${label}<select name="rol" required><option value="">Selecciona tu perfil</option>${options.map(([value, text]) =>
    `<option value="${e(value)}"${selected === value ? ' selected' : ''}>${e(text)}</option>`,
  ).join('')}</select></label>`;
}
const password = input(
  'Contraseña · mínimo 8 caracteres con letras y números',
  'password',
  '',
  'password',
  'required minlength="8" maxlength="72" autocomplete="new-password"',
);
const reason =
  '<label>Motivo<textarea name="motivo" required minlength="10" maxlength="500"></textarea></label>';
const hidden = (token: string, id = 0) =>
  `<input type="hidden" name="csrf" value="${e(token)}"><input type="hidden" name="id" value="${id}">`;
const submit = (action: string, label: string) => `<button name="action" value="${action}">${label}</button>`;
interface AccountAdvisor extends RowDataPacket {
  id: number;
  nombre: string;
}
const accountAdvisors = "SELECT id,nombre FROM usuarios WHERE rol='SOPORTE' ORDER BY nombre";

export async function corporateAssignmentOptions(store: PortalStore, user: User) {
  if (mustAssignCommercialExecutive(user)) {
    return store.query<AccountAdvisor>(`SELECT id,nombre FROM usuarios WHERE ${corporateExecutivesSql} ORDER BY nombre,id`);
  }
  return undefined;
}

function accountOwner(advisors: AccountAdvisor[], assigned: number, required = false) {
  const label = required ? 'Ejecutivo corporativo' : 'Propietario (Asesor)';
  return `<label>${label}<select name="asignado"${required ? ' required' : ''}><option value="">${required ? 'Seleccionar ejecutivo' : 'Sin asignar'}</option>${advisors.map((advisor) =>
    `<option value="${Number(advisor.id)}"${assigned === Number(advisor.id) ? ' selected' : ''}>${e(advisor.nombre)}</option>`,
  ).join('')}</select></label>`;
}

function accountClassification(person: Record<string, unknown> | undefined, creating: boolean) {
  const options = (label: string, name: string, values: string[], selected: unknown, labels: Record<string, string> = {}) =>
    `<label>${label}<select name="${name}"${creating ? ' required' : ''}><option value="">Seleccionar</option>${values.map((value) =>
      `<option value="${e(value)}"${selected === value ? ' selected' : ''}>${e(labels[value] ?? value)}</option>`,
    ).join('')}</select></label>`;
  return options('Estado', 'tipo_cuenta', accountStatuses, person?.tipo_cuenta ?? (creating ? 'NUEVO' : '')) +
    options('Tipo', 'tipo_empresa', companyTypes, person?.tipo_empresa, {
      SoHo: 'SOHO (Small Office / Home Office)',
      PyME: 'PYME (Pequeñas y Medianas Empresas)',
      TPyME: 'TPYME (Transforma Pymes)',
      ESI: 'ESI (Empresas de Soluciones Integrales)',
    }) +
    options('Segmento', 'segmento_vertical', verticalSegments, person?.segmento_vertical, segmentLabels);
}

function createFormSection(id: string, title: string, symbol: string, content: string) {
  return `<section class="account-create-section" aria-labelledby="${id}">
    <h2 id="${id}"><span>${icon(symbol)}</span>${title}</h2>${content}
  </section>`;
}

function accountDocumentInputs(person: Record<string, unknown> | undefined, required = '') {
  const document = accountDocument(person?.tax_id, person?.tax_id_dv);
  return input('ID / NIT', 'tax_id', document?.key ?? person?.tax_id, 'text',
    required + 'maxlength="50" inputmode="numeric" autocomplete="off" placeholder="Ej. 900123456"') +
    input('DV', 'tax_id_dv', document?.verificationDigit ?? person?.tax_id_dv, 'text',
      'aria-label="Dígito de verificación" inputmode="numeric" maxlength="1" pattern="[0-9]" autocomplete="off"');
}

function accountCreationFields(advisors: AccountAdvisor[], assigned = 0, person?: Record<string, unknown>, editing = false, fixedOwner?: string, requiresAssignment = false) {
  const section = editing ? 'account-edit' : 'account';
  const owner = fixedOwner === undefined ? accountOwner(advisors, assigned, requiresAssignment)
    : input('Propietario (Asesor)', 'asignado', fixedOwner, 'text', 'disabled');
  return createFormSection(section + '-identification', 'Datos de la cuenta', 'Building2',
    `<div class="account-create-grid account-create-identity">
      <div data-account-document>
        <div class="account-document-row">
          ${accountDocumentInputs(person, editing ? '' : 'required ')}
          <button type="button" class="btn secondary" data-document-check aria-label="Consultar ID / NIT">${icon('Search')}Consultar</button>
        </div>
        <div id="${section}-document-result" class="account-document-result" role="status"></div>
      </div>
      ${input('Nombre o razón social', 'nombre_empresa', person?.nombre_empresa, 'text', 'required maxlength="180"')}
    </div>`,
  ) + createFormSection(section + '-contact', 'Contacto principal', 'ContactRound',
    '<div class="account-create-grid account-create-contact">' +
    input('Nombre', 'contacto_nombre', person?.contacto_nombre, 'text', 'maxlength="150"') +
    input('Teléfono', 'contacto_telefono', person?.contacto_telefono, 'tel', 'maxlength="50" placeholder="+57 300 000 0000"') +
    input('Correo electrónico', 'contacto_correo', person?.contacto_correo, 'email', 'maxlength="254" placeholder="nombre@empresa.com"') +
    (editing ? `<label hidden data-edit-contact-role>Cargo del contacto<select name="contacto_cargo" disabled><option value="">Seleccionar</option>${contactRoles.map((role) => `<option>${e(role)}</option>`).join('')}</select></label>` : '') +
    '</div>',
  ) + createFormSection(section + '-classification', 'Clasificación', 'SlidersHorizontal',
    `<div class="account-create-grid account-create-classification">${accountClassification(person, !editing)}${owner}</div>`,
  );
}

export async function pipelineAccountDialogs(store: PortalStore, token: string, user: User) {
  if (!canCreateCommercialAccount(user)) return '';
  const admin = user.rol === 'ADMIN';
  const assignedAdvisors = await corporateAssignmentOptions(store, user);
  const advisors = admin ? await store.query<AccountAdvisor>(accountAdvisors) : assignedAdvisors ?? [];
  return quickAccountDialog(token, advisors, 'create', admin || assignedAdvisors ? undefined : user.nombre, Boolean(assignedAdvisors)) +
    (admin ? quickAccountDialog(token, advisors, 'edit') : '');
}

function quickAccountDialog(token: string, advisors: AccountAdvisor[], mode: 'associate' | 'create' | 'edit' = 'associate', fixedOwner?: string, requiresAssignment = false) {
  const editing = mode === 'edit';
  const dialog = editing ? 'quick-account-edit' : 'quick-account';
  const title = editing ? 'Editar cuenta' : 'Crear cuenta';
  const saveLabel = mode === 'associate' ? 'Crear y asociar' : editing ? 'Guardar cambios' : 'Crear cuenta';
  return `<dialog id="${dialog}" class="quick-account-dialog" aria-labelledby="${dialog}-title">
    <form class="card fields account-create" method="post" action="${editing ? '/app/cuentas/estado/editar' : '/portal/clientes/alta-rapida'}" data-quick-account>
      <div class="quick-account-header"><h2 id="${dialog}-title">${title}</h2><button type="button" class="icon-btn" data-close-quick-account aria-label="Cerrar">${icon('X')}</button></div>
      ${hidden(token)}
      ${editing ? '<input type="hidden" name="origen"><input type="hidden" name="contacto_id">' : ''}
      <div class="quick-account-body"${editing ? ' hidden' : ''}>
        <p class="account-create-error" data-quick-account-error role="alert" tabindex="-1" hidden></p>
        ${accountCreationFields(advisors, 0, undefined, editing, fixedOwner, requiresAssignment)}
      </div>
      ${editing ? '<p class="quick-account-status" data-quick-edit-status role="status"></p>' : ''}
      <div class="account-create-actions">
        <button class="btn secondary" type="button" data-close-quick-account>Cancelar</button>
        <button type="submit"${editing ? ' disabled' : ''}>${saveLabel}</button>
      </div>
    </form>
  </dialog>`;
}

const registration = (token: string) =>
  `${hidden(token)}${input('Nombre o empresa', 'nombre')}${select('Perfil', 'rol', ['CLIENTE', 'SOPORTE'])}${input('NIT o cédula · obligatorio para clientes', 'nit', '', 'text', 'maxlength="50"')}${input('Teléfono', 'telefono', '', 'tel')}${input('Correo', 'email', '', 'email')}${password}${submit('solicitar', 'Enviar solicitud')}`;
export function publicRegistration(token: string, sent: boolean, error = '') {
  return signinPage('Solicitar acceso', `<form method="post" action="/registro">
    <h2 id="signin-title">Solicitar acceso</h2>
    ${error ? `<p role="alert">${e(error)}</p>` : ''}
    ${sent ? '<p class="notice" role="status">Solicitud recibida. Un SuperAdmin revisará tu acceso.</p>' : `
      ${hidden(token)}
      ${input('Nombre completo', 'nombre', '', 'text', 'required maxlength="100" autocomplete="name"')}
      ${profileSelect('Perfil', '', false, true)}
      ${input('Teléfono', 'telefono', '', 'tel', 'required maxlength="50" autocomplete="tel"')}
      ${input('Correo corporativo', 'email', '', 'email', 'required maxlength="254" autocomplete="email" placeholder="nombre@empresa.com"')}
      <label>Contraseña${passwordInput('new-password', 72, 8)}</label>
      <p class="signin-password-hint">Mínimo 8 caracteres con letras y números.</p>
      ${submit('solicitar', 'Enviar solicitud ' + icon('ArrowRight'))}`}
    <a href="/login">Volver al ingreso</a>
  </form>`);
}
export function profilePermissionForm(token: string, profile: ManagedCorporateProfile, hiddenSections: readonly string[]) {
  const tabs = managedCorporateProfiles.map((item) => `<a href="/permisos-perfil?perfil=${item}"${item === profile ? ' aria-current="page"' : ''}>
    ${e(corporateProfiles[item])}</a>`).join('');
  const control = (key: string, label: string, parent = false) =>
    labeledCheckbox(label, `name="visible" value="${e(key)}"`, !hiddenSections.includes(key),
      'profile-permission-choice' + (parent ? ' profile-permission-parent' : ''));
  return `<div class="profile-permissions">
    <header class="profile-permission-heading"><h1>Permisos por perfil</h1>
      <p>Marca lo que verá cada perfil. Si desactivas un módulo, sus secciones también se ocultan. Para crear oportunidades o tickets, habilita Cuentas.</p></header>
    <nav class="profile-permission-tabs" aria-label="Perfiles del CRM">${tabs}</nav>
    <form class="card fields profile-permission-form" method="post" action="/permisos-perfil">
      ${hidden(token)}<input type="hidden" name="perfil" value="${profile}">
      <div class="profile-permission-grid">${profileModuleCatalog
        .filter(({ key }) => key !== 'metas' || canManageCommercialGoals({ rol: 'SOPORTE', perfil_corporativo: profile }))
        .map(({ key, label, sections }) =>
        `<div class="profile-permission-module" role="group" aria-label="${e(label)}">
          ${control(key, label, true)}
          ${key === 'plp' && isPlpHibernating() ? '<small>PLP está en hibernación.</small>' : ''}
          ${sections.length ? `<div class="profile-permission-sections">${sections.map((section) => control(section.key, section.label)).join('')}</div>` : ''}
        </div>`).join('')}</div>
      <div class="profile-permission-footer"><button type="submit">${icon('Save')}Guardar permisos</button></div>
    </form>
  </div>`;
}

export function commercialGoalForm(
  token: string,
  goals: Awaited<ReturnType<PortalStore['commercialGoals']>>,
  attempt?: { id: number; value: string; erpValue?: string; message: string },
) {
  const goal = (id: number, label: string, saved: unknown, savedErp: unknown) => {
    const error = attempt?.id === id ? attempt : undefined;
    const value = saved == null ? '' : formatOpportunityAmount(String(saved));
    const erpValue = savedErp == null ? '' : formatOpportunityAmount(String(savedErp));
    return `<form id="meta-${id}" class="commercial-goal-row" method="post" action="/metas-comerciales">
      ${hidden(token, id)}
      <div class="commercial-goal-label"><strong>${e(label)}</strong></div>
      ${input('Meta (COP)', 'monto', error?.value ?? value, 'text',
        `inputmode="decimal" maxlength="20" pattern="${opportunityAmountPattern}" placeholder="Sin definir" data-cop-amount aria-label="Meta en pesos para ${e(label)}"`)}
      ${input('Venta Total ERP (COP)', 'venta_total_erp', error?.erpValue ?? erpValue, 'text',
        `inputmode="decimal" maxlength="20" pattern="${opportunityAmountPattern}" placeholder="Sin definir" data-cop-amount aria-label="Venta Total ERP en pesos para ${e(label)}"`)}
      <button type="submit" aria-label="Guardar valores de ${e(label)}">${icon('Save')}Guardar</button>
      ${error ? `<p class="account-create-error" role="alert">${e(error.message)}</p>` : ''}
    </form>`;
  };
  const removedExecutive = attempt && !goals.executives.some((row) => Number(row.id) === attempt.id);
  return `<div class="commercial-goals">
    <div class="commercial-goals-heading"><h1>Metas comerciales</h1>
      <p>Define las metas vigentes en pesos colombianos. Deja el valor vacío para quitar una meta.</p></div>
    ${removedExecutive ? `<p class="account-create-error" role="alert">${e(attempt.message)}</p>` : ''}
    <section class="card commercial-goal-card" aria-labelledby="team-goal-title">
      <h2 id="team-goal-title"><span>${icon('Goal')}</span>Meta general</h2>
      <div class="commercial-goal-total">
        <p>Suma de las metas individuales</p>
        <strong>${goals.team === null ? 'Sin definir' : money(goals.team)}</strong>
      </div>
    </section>
    <section class="card commercial-goal-card" aria-labelledby="individual-goal-title">
      <h2 id="individual-goal-title"><span>${icon('Users')}</span>Metas por ejecutivo corporativo</h2>
      ${goals.executives.length
        ? goals.executives.map((row) => goal(Number(row.id), String(row.nombre), row.monto, row.venta_total_erp)).join('')
        : '<p class="commercial-goal-empty">Aún no hay ejecutivos corporativos registrados.</p>'}
    </section>
  </div>`;
}

export function contactPage(token: string, sent = false, error = '') {
  const fields =
    hidden(token) +
    input('Empresa', 'empresa') +
    input('NIT', 'nit', '', 'text', 'required maxlength="30"') +
    input('Correo', 'email', '', 'email') +
    input('Teléfono', 'telefono', '', 'tel') +
    '<label>Mensaje<textarea name="mensaje" maxlength="4000" required></textarea></label>' +
    submit('contactar', 'Enviar mensaje');
  return page(
    'Contacto',
    '<main class="registration"><a href="/login">← Volver al ingreso</a><form class="card fields" method="post" action="/contacto"><h1>Contacto comercial</h1>' +
      (error ? '<p role="alert">' + e(error) + '</p>' : '') +
      (sent ? '<p>Recibimos tu mensaje.</p>' : fields) +
      '</form></main>',
  );
}
function storeSelect(selected = '', required = false) {
  return `<label>Tienda / Sede<select name="tienda" ${required ? 'required' : ''}><option value="">Seleccionar tienda / sede</option>${compulagoStores
    .map(
      (g) =>
        `<optgroup label="${e(g.city)}">${g.stores
          .map((s) => `<option value="${e(s)}" ${selected === s ? 'selected' : ''}>${e(s)}</option>`)
          .join('')}</optgroup>`,
    )
    .join('')}</select></label>`;
}

export function publicOpportunityPage(token: string, sent = false, error = '') {
  const today = opportunityToday();
  const fields =
    hidden(token) +
    `<div class="advisor-band"><div class="band-head">${icon('Headset')}<div><b>Identificación del asesor</b><small>Selecciona primero tu tienda Compulago y luego escribe tu nombre</small></div></div><div class="form-grid">` +
    storeSelect('', true) +
    input('Asesor de tienda', 'asesor_nombre', '', 'text', 'required maxlength="150" placeholder="Tu nombre completo"') +
    `</div></div>` +
    `<div class="form-divider">${icon('Building2')}<span>Datos del cliente / cuenta</span></div>` +
    `<div class="form-grid three">` +
    input('NIT / CC', 'nit_cc', '', 'text', 'required maxlength="50" placeholder="Ej. 900123456-7"') +
    input('Razón social / Nombre', 'razon_social', '', 'text', 'required maxlength="180" placeholder="Nombre de la empresa"') +
    `<label>Perfil<select name="perfil"><option value="">Sin especificar</option>${opportunityProfiles.map((p) => `<option value="${p}">${p}</option>`).join('')}</select></label>` +
    input('Contacto', 'contacto', '', 'text', 'required maxlength="150" placeholder="Persona de contacto"') +
    input('Teléfono contacto', 'telefono', '', 'tel', 'required maxlength="50" placeholder="Ej. 300 123 4567"') +
    input('Correo electrónico', 'correo', '', 'email', 'required maxlength="254" placeholder="contacto@empresa.com"') +
    `</div>` +
    `<div class="form-divider">${icon('Target')}<span>Datos de la oportunidad</span></div>` +
    `<fieldset class="chip-fieldset"><legend>Línea de solución * <small>(selecciona una o varias)</small></legend><div class="chip-grid">${opportunitySolutions
      .map(
        (line, idx) =>
          labeledCheckbox(line, `name="linea_${idx}"`, false, 'line-chip'),
      )
      .join('')}</div></fieldset>` +
    `<div class="opp-bottom"><label>Descripción de la oportunidad<textarea name="descripcion" required maxlength="8000" placeholder="Detalla el requerimiento, cantidades, marcas, presupuesto estimado o contexto de la oportunidad..."></textarea></label>` +
    `<div class="opp-side">` +
    input('Fecha estimada de cierre (opcional)', 'fecha_cierre', '', 'date', `min="${today}" data-min-today`) +
    `<div class="opp-hint">${icon('ShieldCheck')}<span>El equipo GAP recibirá este reporte con trazabilidad inmediata para brindarte acompañamiento comercial.</span></div>` +
    `</div></div>` +
    `<div class="public-submit"><button class="btn-modern" name="action" value="reportar"><span>Enviar reporte de oportunidad</span>${icon('ArrowRight')}</button></div>`;
  return page(
    'Reporte de oportunidad',
    `<div class="public-shell"><main class="registration public-wide"><div class="public-brand"><img src="/public/logo-crm-negro.png" alt="Compulago CRM"><span class="gap-pill">${icon('Sparkles')}Equipo GAP · Corporativo</span></div><form class="card fields public-card" method="post" action="/reporte-de-cuenta"><div class="public-hero"><h1>Reporte de oportunidad</h1><p class="form-intro">Llene los datos requeridos para registrar la trazabilidad de su oportunidad de negocio y recibir acompañamiento del departamento corporativo.</p></div>${error ? `<p role="alert" class="public-alert">${icon('CircleAlert')}<span>${e(error)}</span></p>` : ''}${
      sent
        ? `<div class="public-success"><i class="success-icon">${icon('CircleCheck')}</i><h2>¡Oportunidad registrada con éxito!</h2><p>Tu reporte ya quedó guardado en el CRM y el equipo GAP puede iniciar el acompañamiento.</p><a class="btn-modern" href="/reporte-de-cuenta">${icon('Plus')}<span>Reportar otra oportunidad</span></a></div>`
        : fields
    }</form></main></div>`,
  );
}

const creation: Record<string, string> = {
  oportunidades: 'Nueva oportunidad',
  clientes: 'Crear cuenta',
  usuarios: 'Crear usuario',
  agentes: 'Crear agente',
  departamentos: 'Crear departamento',
  catalogo: 'Crear beneficio',
  noticias: 'Crear noticia',
  registros: 'Solicitar acceso',
  aprobaciones: 'Nueva solicitud',
  auditoria: 'Registrar evento',
};
function opportunityFields(
  picker: string,
  id = 0,
  op?: Record<string, unknown>,
  attempt?: { data: Record<string, unknown>; message: string },
  assignment = '',
) {
  const values = attempt?.data ?? op;
  const today = opportunityToday();
  const savedClosing = typeof op?.fecha_cierre === 'string' ? op.fecha_cierre : '';
  const historicalClosing = validOpportunityDate(savedClosing) && savedClosing < today;
  const closingDate = attempt ? values?.fecha_cierre : historicalClosing ? '' : savedClosing;
  const status = String(values?.estado ?? 'ES');
  const stages = Object.keys(opportunityWorkflow);
  if (typeof op?.estado === 'string' && op.estado && !isOpportunityWorkflowStage(op.estado)) stages.unshift(op.estado);
  const savedLines = savedOpportunitySolutions(op?.lineas_solucion).map(canonicalOpportunitySolution);
  const otherLines = savedLines.filter((line) => !opportunitySolutions.some((option) => line === option));
  const checkedLines = new Set(attempt ? selectedOpportunitySolutions(attempt.data) : savedLines);
  const choice = (value: unknown, label: unknown, selected: boolean) =>
    `<option value="${e(value)}"${selected ? ' selected' : ''}>${e(label)}</option>`;
  const controls = (content: string, layout = '') =>
    `<div class="account-create-grid opportunity-grid${layout ? ' ' + layout : ''}">${content}</div>`;
  const probability = opportunityProbability(op ? op.dias : 0);
  const billingOpen = attempt && (values?.orden_compra || values?.orden_ensamble || values?.fecha_facturacion || values?.numero_factura);
  return (attempt ? `<p class="account-create-error" role="alert">${e(attempt.message)}</p>` : '') +
    createFormSection('opportunity-identification', 'Identificación', 'Building2', controls(
      picker +
      input('ID de la oportunidad', 'opportunity_id', id || 'Al guardar', 'text', 'readonly disabled') +
      input('Fecha de creación', 'created', op?.creado ?? 'Al guardar', 'text', 'readonly disabled'),
      'opportunity-identification-grid',
    )) +
    createFormSection('opportunity-information', 'Información', 'Target',
      `<fieldset class="chip-fieldset opportunity-solutions"><legend>Línea de solución *</legend><div class="chip-grid">${opportunitySolutions.map((line, index) =>
        labeledCheckbox(line, `name="solucion_${index}" value="${e(line)}"`, checkedLines.has(line), 'line-chip'),
      ).join('')}</div></fieldset>` +
      (otherLines.length ? `<p class="opportunity-previous-solutions">Soluciones del reporte original: ${e(otherLines.join(', '))}</p>` : '') +
      controls(
        input('Valor (COP)', 'valor_estimado', formatOpportunityAmount(String(values?.valor_estimado ?? '0')), 'text',
          `required inputmode="decimal" maxlength="20" pattern="${opportunityAmountPattern}" placeholder="Ej. 15.000.000,50" title="Usa puntos para los miles y hasta dos decimales." data-cop-amount`) +
        `<div class="opportunity-closing-field">${input('Fecha estimada de cierre (opcional)', 'fecha_cierre', closingDate, 'date',
          `min="${today}" data-min-today${historicalClosing ? ' aria-describedby="opportunity-saved-closing"' : ''}`)}
          ${historicalClosing ? `<small id="opportunity-saved-closing">Cierre registrado el ${e(savedClosing.split('-').reverse().join('/'))}</small>
            ${labeledCheckbox('Quitar fecha registrada', 'name="quitar_fecha_cierre"', values?.quitar_fecha_cierre === 'on')}` : ''}
        </div>`,
      ) +
      `<label class="opportunity-description">Descripción<textarea name="descripcion" required maxlength="8000">${e(values?.descripcion)}</textarea></label>`,
    ) +
    createFormSection('opportunity-status', 'Estado y probabilidad', 'SlidersHorizontal', controls(
      `<label>Estado<select name="estado" required>${stages.map((code) =>
        choice(code, opportunityStateLabel(code), status === code),
      ).join('')}</select></label>` +
      input('Probabilidad', 'probability', probability ? `${probability.label} · ${probability.days} ${probability.days === 1 ? 'día' : 'días'}` : '—', 'text', 'readonly disabled'),
    ) + (assignment ? controls(assignment) : '')) +
    `<details class="account-create-section opportunity-billing" aria-labelledby="opportunity-billing"${billingOpen ? ' open' : ''}>
      <summary><h2 id="opportunity-billing"><span>${icon('ReceiptText')}</span>Información adicional</h2></summary>
      ${controls(
        input('Número de orden de compra', 'orden_compra', values?.orden_compra, 'text', 'maxlength="80"') +
        input('Número de orden de ensamble', 'orden_ensamble', values?.orden_ensamble, 'text', 'maxlength="80"') +
        input('Fecha de facturación', 'fecha_facturacion', values?.fecha_facturacion, 'date', '') +
        input('Número de factura', 'numero_factura', values?.numero_factura, 'text', 'maxlength="80"'),
      )}
    </details>`;
}

function opportunityAccountPicker(
  accounts: Record<string, unknown>[],
  accountId: number,
  canCreateAccount: boolean,
  preservedName?: string,
) {
  const preserveLinkedAccount = Boolean(preservedName);
  return `<div class="opportunity-account-picker"${preserveLinkedAccount ? '' : ' data-opportunity-account'}>
    <label${preserveLinkedAccount ? '' : ' data-account-select-label'}>Cuenta asociada<select name="cliente_id"${preserveLinkedAccount ? '' : ' required'}>
      <option value="">${preserveLinkedAccount ? e(preservedName) : 'Seleccionar cuenta'}</option>${accounts.map((account) =>
        `<option value="${Number(account.id)}" data-name="${e(account.nombre)}" data-nit="${e(account.tax_id)}"${accountId === Number(account.id) ? ' selected' : ''}>${e(account.nombre)}${account.tax_id ? ' · ' + e(account.tax_id) : ''}</option>`,
      ).join('')}
    </select></label>
    <div class="account-picker-enhanced" data-account-picker-ui hidden>
      <label for="opportunity-account-search">Cuenta asociada</label>
      <div class="account-picker-controls">
        <div class="account-picker-search">
          ${icon('Search')}<input id="opportunity-account-search" type="text" role="combobox" aria-autocomplete="list" aria-controls="opportunity-account-results" aria-expanded="false" autocomplete="off" maxlength="250" placeholder="Buscar por NIT o razón social" disabled><span class="px-chevron" aria-hidden="true"></span>
        </div>
        ${canCreateAccount ? `<button type="button" class="btn secondary" data-open-quick-account aria-label="Crear cuenta" title="Crear cuenta" aria-haspopup="dialog" aria-controls="quick-account">${icon('UserPlus')}</button>` : ''}
      </div>
      <div class="account-picker-menu px-menu" hidden>
        <ul role="listbox" id="opportunity-account-results" aria-label="Cuentas disponibles"></ul>
        <p data-account-picker-empty hidden>No se encontraron cuentas.</p>
      </div>
      <span class="account-picker-status" role="status" data-account-picker-status></span>
    </div>
  </div>`;
}

export async function forecastOpportunityDialog(store: PortalStore, token: string, user: User) {
  const accountsVisible = canSeeAccounts(user);
  if (!accountsVisible || !['ADMIN', 'SOPORTE'].includes(user.rol)) return '';
  const admin = user.rol === 'ADMIN';
  const team = canViewCommercialTeam(user);
  const canCreateAccount = canCreateCommercialAccount(user);
  const [accounts, assignedAdvisors, quickAdvisors] = await Promise.all([
    store.query(
      "SELECT id,COALESCE(NULLIF(nombre_empresa,''),nombre) nombre,tax_id FROM usuarios WHERE rol='CLIENTE'" +
      (team ? '' : ' AND ' + commercialAccountOwnerSql(user) + '=?') + ' ORDER BY nombre,id',
      team ? [] : [user.id],
    ),
    corporateAssignmentOptions(store, user),
    canCreateAccount && admin ? store.query<AccountAdvisor>(accountAdvisors) : Promise.resolve(undefined),
  ]);
  const picker = opportunityAccountPicker(accounts, 0, canCreateAccount);
  const assignment = assignedAdvisors ? accountOwner(assignedAdvisors, 0, true) : '';
  const quickAccountModal = canCreateAccount
    ? quickAccountDialog(token, quickAdvisors ?? assignedAdvisors ?? [], 'associate',
      admin || assignedAdvisors ? undefined : user.nombre, Boolean(assignedAdvisors))
    : '';
  return `<dialog id="forecast-opportunity-dialog" class="quick-account-dialog quick-opportunity-dialog" aria-labelledby="forecast-opportunity-title">
    <form class="card fields account-create opportunity-form" method="post" action="/app/oportunidades/forecast/crear">
      <div class="quick-account-header"><h2 id="forecast-opportunity-title">Crear oportunidad</h2><button type="button" class="icon-btn" data-close-forecast-opportunity aria-label="Cerrar">${icon('X')}</button></div>
      ${hidden(token)}
      <div class="quick-account-body">
        <p class="account-create-error" data-forecast-opportunity-error role="alert" tabindex="-1" hidden></p>
        ${opportunityFields(picker, 0, undefined, undefined, assignment)}
      </div>
      <div class="account-create-actions">
        <button class="btn secondary" type="button" data-close-forecast-opportunity>Cancelar</button>
        <button type="submit">Crear oportunidad</button>
      </div>
    </form>
  </dialog>` + quickAccountModal;
}

export function pipelineOpportunityDialog(token: string, advisors?: AccountAdvisor[]) {
  const account = '<input type="hidden" name="cliente_id">' +
    '<label>Cuenta asociada<output class="quick-opportunity-account" name="account_display"></output></label>';
  return `<dialog id="quick-opportunity" class="quick-account-dialog quick-opportunity-dialog" aria-labelledby="quick-opportunity-title">
    <form class="card fields account-create opportunity-form" method="post" action="/app/cuentas/estado/oportunidades">
      <div class="quick-account-header"><h2 id="quick-opportunity-title">Crear oportunidad</h2><button type="button" class="icon-btn" data-close-quick-opportunity aria-label="Cerrar">${icon('X')}</button></div>
      ${hidden(token)}
      <div class="quick-account-body">
        <p class="account-create-error" data-quick-opportunity-error role="alert" tabindex="-1" hidden></p>
        ${opportunityFields(account, 0, undefined, undefined, advisors ? accountOwner(advisors, 0, true) : '')}
      </div>
      <div class="account-create-actions">
        <button class="btn secondary" type="button" data-close-quick-opportunity>Cancelar</button>
        <button type="submit">Crear oportunidad</button>
      </div>
    </form>
  </dialog>`;
}

export async function modulePage(
  store: PortalStore,
  user: User,
  key: string,
  title: string,
  rows: Record<string, unknown>[],
  token: string,
  query: Record<string, string>,
  scope = '',
  attempt?: { data: Record<string, unknown>; message: string },
) {
  const admin = user.rol === 'ADMIN',
    staff = admin || user.rol === 'SOPORTE';
  const plpActive = !isPlpHibernating();
  const accountsVisible = canSeeAccounts(user);
  const canCreateAccount = canCreateCommercialAccount(user) && accountsVisible;
  const create = (key === 'oportunidades' ? staff && accountsVisible : admin || (staff && key === 'registros') || (key === 'clientes' && canCreateAccount))
    ? creation[key] : '';
  const prefix = scope ? scope + '&amp;' : '';
  const path = '/portal/' + key + (scope ? '?' + scope : '');
  const exportBtn =
    admin && key === 'oportunidades'
      ? `<a class="btn secondary" href="/portal/${key}/exportar${scope ? '?' + scope : ''}">${icon('Download')}Exportar CSV</a>`
      : '';
  const tools =
    create || exportBtn
      ? `<div class="row">${exportBtn}${create ? `<a class="btn" href="?${prefix}nuevo=1">${icon('Plus')}${create}</a>` : ''}</div>`
      : '';
  const iconLink = (href: string, symbol: string, label: string, cls = '') =>
    `<a class="icon-btn ${cls}" href="${href}" title="${e(label)}" aria-label="${e(label)}">${icon(symbol)}</a>`;
  const modeLink = (symbol: string, label: string, id: number, mode = 'editar') =>
    iconLink(`?${prefix}${mode}=${id}`, symbol, label);
  const iconPost = (
    id: number,
    action: string,
    symbol: string,
    label: string,
    confirmText: string,
    cls = 'danger',
    tone = 'danger',
  ) =>
    `<form method="post" action="${path}">${hidden(token, id)}<button class="icon-btn ${cls}" name="action" value="${action}" title="${e(label)}" aria-label="${e(label)}" data-confirm="${e(confirmText)}" data-confirm-title="${e(label)}" data-confirm-tone="${tone}">${icon(symbol)}</button></form>`;
  const deleteBtn = (id: number, what: string) =>
    iconPost(id, 'eliminar', 'Trash2', 'Eliminar', `¿Seguro que deseas eliminar ${what}? Esta acción no se puede deshacer.`);

  function actions(row: Record<string, unknown>) {
    const id = Number(row._id);
    if (!staff || !id) return '';
    const items: string[] = [];
    if (key === 'clientes') {
      items.push(iconLink('/clientes/' + id, 'Eye', 'Ver ficha de cuenta'));
      if (admin) items.push(modeLink('Pencil', 'Editar cuenta', id));
      if (plpActive) {
        items.push(modeLink('SlidersHorizontal', admin ? 'Ajustar nivel VIP' : 'Solicitar cambio de nivel VIP', id, 'ajuste'));
      }
    } else if (key === 'usuarios' && admin) {
      if (row._agente) items.push(iconLink('/portal/clientes?agente=' + id, 'Eye', 'Ver cuentas del agente'));
      items.push(modeLink('Pencil', 'Editar usuario', id));
      items.push(deleteBtn(id, 'este usuario'));
    } else if (key === 'agentes' && admin) {
      items.push(iconLink('/portal/clientes?agente=' + id, 'Eye', 'Ver cuentas del agente'));
      items.push(modeLink('Pencil', 'Editar agente', id));
      items.push(deleteBtn(id, 'este agente'));
    } else if (key === 'departamentos' && admin) {
      items.push(iconLink('/portal/agentes?departamento=' + id, 'Eye', 'Ver agentes del departamento'));
      items.push(modeLink('Pencil', 'Editar departamento', id));
      items.push(deleteBtn(id, 'este departamento'));
    } else if (admin && ['registros', 'aprobaciones'].includes(key)) {
      if (row.Estado === 'PENDIENTE') {
        const privileged = key === 'registros' && row.Perfil === 'SUPERADMIN';
        items.push(privileged
          ? iconPost(id, superAdminApproval, 'Check', 'Aprobar como SuperAdmin', '¿Confirmas otorgar acceso completo al CRM como SuperAdmin?', 'ok', 'ok')
          : iconPost(id, 'APROBADO', 'Check', 'Aprobar', '¿Confirmas aprobar esta solicitud?', 'ok', 'ok'));
        items.push(
          iconPost(id, 'RECHAZADO', 'X', 'Rechazar', '¿Confirmas rechazar esta solicitud?', 'warn', 'danger'),
        );
      }
      if (key === 'aprobaciones' || row.Estado === 'PENDIENTE') items.push(modeLink('Pencil', 'Editar', id));
      items.push(deleteBtn(id, 'esta solicitud'));
    } else if (key === 'oportunidades' && staff) {
      if (canEditCommercialOpportunity(user, row._agente, row._autor, row._tienda, row._asignada_equipo)) {
        if (accountsVisible) items.push(modeLink('Pencil', 'Editar oportunidad', id));
        items.push(deleteBtn(id, 'esta oportunidad'));
      }
    } else if (admin) {
      items.push(modeLink('Pencil', 'Editar', id));
      items.push(deleteBtn(id, 'este registro'));
    }
    return items.length ? `<div class="actions">${items.join('')}</div>` : '';
  }

  const id = Number(query.editar || query.ajuste || 0);
  const row = rows.find((r) => r._id === id);
  const canEditRow =
    row &&
    actions(row) &&
    ((key === 'clientes' && ((plpActive && query.ajuste) || admin)) ||
      (key === 'oportunidades' && accountsVisible && canEditCommercialOpportunity(user, row._agente, row._autor, row._tienda, row._asignada_equipo)) ||
      (key === 'registros' && admin && row.Estado === 'PENDIENTE') ||
      (key !== 'clientes' && key !== 'registros' && key !== 'oportunidades' && admin));
  const adding = create && query.nuevo === '1' && !id;
  if (!canEditRow && !adding) {
    const canScheduleActivity =
      staff &&
      (key === 'oportunidades' || key === 'clientes') &&
      canVisitModulePath(user, '/app/calendario/actividades/guardar');
    const modalHtml = canScheduleActivity
      ? (() => {
          const fallbackAdvisors = [{ id: user.id, nombre: user.nombre }] as unknown as RowDataPacket[];
          return typeof store?.calendarModalChoices === 'function'
            ? store.calendarModalChoices(user).then((c) => activityModal(token, user, c.accounts, c.opportunities, c.advisors))
            : Promise.resolve(activityModal(token, user, [], [], fallbackAdvisors));
        })()
      : Promise.resolve('');
    if (key !== 'clientes') {
      return records(title, rows, tools, actions, admin, key, { calendarQuickActions: canScheduleActivity }) + (await modalHtml);
    }
    const agents = canViewCommercialTeam(user) && typeof store?.query === 'function'
      ? await store.query("SELECT id,nombre FROM usuarios WHERE rol='SOPORTE' ORDER BY nombre")
      : [];
    const selected = new URLSearchParams(scope);
    const filterSelect = (
      label: string,
      name: string,
      options: { value: string; label: string }[],
    ) => `<label>${label}<select name="${name}"><option value="">Todos</option>${options.map((option) =>
      `<option value="${e(option.value)}"${selected.get(name) === option.value ? ' selected' : ''}>${e(option.label)}</option>`,
    ).join('')}</select></label>`;
    const clearFilters = selected.size ? '<a href="/portal/clientes">Limpiar filtros</a>' : '';
    const filters = `<details class="accounts-filter">
      <summary class="btn secondary">${icon('ListFilter')}Filtrar</summary>
      <form class="accounts-filter-panel" method="get" action="/portal/clientes">
        ${input('NIT o razón social', 'cuenta', selected.get('cuenta'), 'search', 'maxlength="180"')}
        ${filterSelect('Estado', 'tipo_cuenta', accountStatuses.map((value) => ({ value, label: value })))}
        ${filterSelect('Tipo', 'tipo_empresa', companyTypes.map((value) => ({ value, label: value })))}
        ${filterSelect('Segmento', 'segmento', verticalSegments.map((value) => ({ value, label: segmentLabels[value] ?? value })))}
        ${canViewCommercialTeam(user) ? filterSelect('Ejecutivo', 'agente', agents.map((agent) => ({ value: String(agent.id), label: agent.nombre }))) : ''}
        ${selected.has('nivel') ? `<input type="hidden" name="nivel" value="${e(selected.get('nivel'))}">` : ''}
        <div class="accounts-filter-actions">${clearFilters}<button type="submit">Aplicar filtros</button></div>
      </form>
    </details>`;
    const toolbar = `<div class="accounts-toolbar">
      ${create ? `<a class="btn" href="?${prefix}nuevo=1">${icon('Plus')}Crear cuenta</a>` : ''}
      ${filters}
      ${admin && rows.length ? `<form id="accounts-delete" method="post" action="${path}">
        ${hidden(token)}
        <button class="danger" type="submit" name="action" value="borrar_seleccion" hidden data-accounts-delete data-confirm="¿Borrar las cuentas seleccionadas?" data-confirm-title="Borrar cuentas">${icon('Trash2')}Borrar</button>
      </form>` : ''}
    </div>`;
    return records(title, rows, toolbar, actions, admin, key, {
      calendarQuickActions: canScheduleActivity,
      showAccountExecutive: canViewCommercialTeam(user),
    }) + (await modalHtml);
  }
  const back = `<a href="${path}">← ${e(title)}</a>`;
  const form = (heading: string, fields: string, buttons: string) => {
    if ((key === 'clientes' && !id) || key === 'oportunidades') {
      return `${back}<form class="card fields account-create${key === 'oportunidades' ? ' opportunity-form' : ''}" method="post" action="${path}">
        <h1>${e(heading)}</h1>${hidden(token, id)}${fields}
        <div class="account-create-actions"><a class="btn secondary" href="${path}">Cancelar</a>${buttons}</div>
      </form>`;
    }
    return `${back}<form class="card fields" method="post" action="${path}"><h1>${e(heading)}</h1>${hidden(token, id)}${fields}<div class="row">${buttons}</div></form>`;
  };
  if (key === 'registros' && !id)
    return `${back}<form class="card fields" method="post" action="/portal/registros"><h1>${e(create)}</h1>${registration(token)}</form>`;
  if (plpActive && key === 'clientes' && row && (query.ajuste || !admin)) {
    return form(
      'Ajuste de nivel VIP · ' + (row.Cuenta ?? row.Cliente),
      `<input type="hidden" name="tipo" value="nivel">${select('Nivel VIP', 'nivel', tiers, row.Nivel)}${reason}`,
      submit('ajuste', admin ? 'Aplicar cambio' : 'Enviar para aprobación'),
    );
  }
  let fields = '';
  const buttons =
    submit('guardar', 'Guardar cambios') +
    (id
      ? `<button class="danger" name="action" value="eliminar" formnovalidate data-confirm="¿Seguro que deseas eliminar este registro? Esta acción no se puede deshacer." data-confirm-title="Eliminar registro">Eliminar</button>`
      : '');
  if (key === 'usuarios') {
    const options = await store.query('SELECT id,nombre FROM departamentos ORDER BY nombre');
    const [person] = id
      ? await store.query('SELECT nombre,email,telefono,rol,departamento_id,perfil_corporativo FROM usuarios WHERE id=?', [id])
      : [];
    const assigned = person?.departamento_id ?? (query.departamento ? Number(query.departamento) : null);
    const selectedProfile = person?.perfil_corporativo ??
      ((person?.rol ?? query.rol) === 'ADMIN' ? 'SUPERADMIN' : 'EJECUTIVO_CORP');
    fields =
      input('Nombre', 'nombre', person?.nombre) +
      profileSelect('Perfil', selectedProfile) +
      input('Correo', 'email', person?.email, 'email') +
      input('Teléfono', 'telefono', person?.telefono, 'tel', 'maxlength="50"') +
      (id
        ? input(
            'Nueva contraseña · opcional (dejar vacío para conservar)',
            'password',
            '',
            'password',
            'minlength="8" maxlength="72" autocomplete="new-password"',
          )
        : password) +
      `<label>Departamento<select name="asignado"><option value="">Sin asignar</option>${options.map((o) => `<option value="${o.id}" ${assigned === o.id ? 'selected' : ''}>${e(o.nombre)}</option>`).join('')}</select></label>`;
  }
  if (key === 'clientes' || key === 'agentes') {
    const customer = key === 'clientes';
    const assignedAdvisors = customer && !id ? await corporateAssignmentOptions(store, user) : undefined;
    const options = !admin && customer ? assignedAdvisors ?? [] : await store.query<AccountAdvisor>(
      customer
        ? accountAdvisors
        : 'SELECT id,nombre FROM departamentos ORDER BY nombre',
    );
    const [savedPerson] = id
      ? await store.query(
          'SELECT nombre,nombre_empresa,tax_id,tipo_empresa,segmento_vertical,fuente_contacto,tipo_cuenta,etiquetas,email,telefono,agente_id,departamento_id FROM usuarios WHERE id=?',
          [id],
        )
      : [];
    const person = savedPerson ?? attempt?.data;
    const assigned = customer
      ? (attempt ? Number(attempt.data.asignado) : (person?.agente_id ?? Number(query.agente)))
      : (person?.departamento_id ?? (query.departamento ? Number(query.departamento) : null));
    if (customer) {
      if (!id) {
        const error = attempt ? `<p class="account-create-error" role="alert">${e(attempt.message)}</p>` : '';
        return form(create, error + accountCreationFields(options, assigned, person, false, admin || assignedAdvisors ? undefined : user.nombre, Boolean(assignedAdvisors)),
          submit('guardar', 'Crear cuenta'));
      }
      const classification = accountClassification(person, false);
      const owner = accountOwner(options, assigned);
      fields = '<div class="form-grid">' +
        input('Nombre de la cuenta', 'nombre', person?.nombre, 'text', 'required maxlength="180"') +
        input('Nombre o razón social', 'nombre_empresa', person?.nombre_empresa, 'text', 'maxlength="180"') +
        `<div class="account-document-row account-document-row-edit">${accountDocumentInputs(person)}</div>` +
        input('Teléfono de la cuenta', 'telefono', person?.telefono, 'tel', 'maxlength="50"') +
        '</div>';
      fields +=
        `<h2 class="form-divider">Clasificación</h2><div class="form-grid three">${classification}</div>` +
        '<details class="account-options"><summary>Opciones de cuenta</summary><div class="fields"><div class="form-grid">' +
        input(
          'Fuente de contacto',
          'fuente_contacto',
          person?.fuente_contacto,
          'text',
          'maxlength="100"',
        ) +
        owner +
        input(
          'Etiquetas',
          'etiquetas',
          person?.etiquetas,
          'text',
          'maxlength="500" placeholder="VIP, Corporativo, Bogotá"',
        ) +
        '</div><h2 class="form-divider">Acceso al portal (opcional)</h2><div class="form-grid">' +
        input('Correo para ingresar', 'email', person?.email, 'email', 'maxlength="254" autocomplete="off"') +
        input('Contraseña de acceso', 'password', '', 'password', 'minlength="8" maxlength="72" autocomplete="new-password"') +
        '</div>';
      const benefits = plpActive ? await store.query(
        'SELECT b.id,b.nombre,u.usuario_id FROM beneficios b LEFT JOIN usuario_beneficios u ON b.id=u.beneficio_id AND u.usuario_id=?',
        [id],
      ) : [];
      if (benefits.length)
        fields +=
          '<div class="form-divider">Beneficios VIP individuales</div><div class="check-grid">' +
          benefits
            .map(
              (b) =>
                labeledCheckbox(b.nombre, `name="beneficio_${b.id}"`, Boolean(b.usuario_id)),
            )
            .join('') +
          '</div>';
      fields += '</div></details>';
    } else {
      fields =
        input('Nombre', 'nombre', person?.nombre) +
        input('Correo', 'email', person?.email, 'email') +
        input('Teléfono', 'telefono', person?.telefono, 'tel', 'maxlength="50"') +
        (id
          ? input(
              'Nueva contraseña · opcional (dejar vacío para conservar)',
              'password',
              '',
              'password',
              'minlength="8" maxlength="72" autocomplete="new-password"',
            )
          : password) +
        `<label>Departamento<select name="asignado"><option value="">Sin asignar</option>${options.map((o) => `<option value="${o.id}" ${assigned === o.id ? 'selected' : ''}>${e(o.nombre)}</option>`).join('')}</select></label>`;
    }
  }
  if (key === 'oportunidades') {
    const [op] = id
      ? await store.query(
          `SELECT o.cliente_id,o.lineas_solucion,o.descripcion,o.valor_estimado,o.estado,o.orden_compra,o.orden_ensamble,o.numero_factura,o.tienda,o.asignada_por_equipo,o.razon_social,
            DATE_FORMAT(o.fecha_cierre,'%Y-%m-%d') fecha_cierre,
            DATE_FORMAT(o.fecha_facturacion,'%Y-%m-%d') fecha_facturacion,
            DATE_FORMAT(${opportunityCreatedDay},'%d/%m/%Y') creado,${opportunityAge} dias
            FROM oportunidades o WHERE o.id=? AND ${executiveOpportunitySql}${admin ? '' : ' AND ' + commercialOpportunityOwnerSql(user) + '=?'}`,
          admin ? [id] : [id, user.id],
        )
      : [];
    if (id && !op) return `${back}<p role="alert">La oportunidad ya no está disponible.</p>`;
    const team = canViewCommercialTeam(user);
    const accounts = await store.query(
      "SELECT id,COALESCE(NULLIF(nombre_empresa,''),nombre) nombre,tax_id FROM usuarios WHERE rol='CLIENTE'" +
      (team ? '' : ' AND ' + commercialAccountOwnerSql(user) + '=?') + ' ORDER BY nombre,id',
      team ? [] : [user.id],
    );
    const accountId = Number(attempt ? attempt.data.cliente_id : op?.cliente_id ?? query.cliente);
    const preserveLinkedAccount = Boolean(op?.tienda || op?.asignada_por_equipo) && !accounts.some((account) => Number(account.id) === accountId);
    const picker = opportunityAccountPicker(
      accounts,
      accountId,
      canCreateAccount,
      preserveLinkedAccount ? String(op?.razon_social ?? '') : undefined,
    );
    const assignedAdvisors = await corporateAssignmentOptions(store, user);
    const assignment = !id && assignedAdvisors ? accountOwner(assignedAdvisors, Number(attempt?.data.asignado), true) : '';
    fields = opportunityFields(picker, id, op, attempt, assignment);
    const modal = canCreateAccount
      ? quickAccountDialog(token, admin ? await store.query<AccountAdvisor>(accountAdvisors) : assignedAdvisors ?? [], 'associate',
        admin || assignedAdvisors ? undefined : user.nombre, Boolean(assignedAdvisors))
      : '';
    return form(id ? 'Editar oportunidad' : 'Nueva oportunidad', fields, submit('guardar', id ? 'Guardar cambios' : 'Crear oportunidad')) + modal;
  }
  if (key === 'departamentos') fields = input('Departamento', 'nombre', row?.Departamento);
  if (key === 'registros' && id) {
    const [req] = await store.query(
      'SELECT nombre_empresa,nit_cedula,email,telefono,rol_solicitado FROM solicitudes_registro WHERE id=?',
      [id],
    );
    fields =
      input('Nombre o empresa', 'nombre', req?.nombre_empresa) +
      profileSelect('Perfil', req?.rol_solicitado, !isCorporateProfile(req?.rol_solicitado)) +
      input('NIT o cédula', 'nit', req?.nit_cedula, 'text', 'maxlength="50"') +
      input('Teléfono', 'telefono', req?.telefono, 'tel', 'maxlength="50"') +
      input('Correo', 'email', req?.email, 'email');
  }
  if (key === 'aprobaciones') {
    if (id) {
      fields =
        `<p>Cliente: <b>${e(row?.Cliente)}</b> · Estado: <b>${e(row?.Estado)}</b></p>` +
        `<label>Motivo o comentario<textarea name="motivo" required maxlength="500">${e(row?.Motivo)}</textarea></label>`;
    } else {
      const customers = await store.query("SELECT id,nombre,email FROM usuarios WHERE rol='CLIENTE' ORDER BY nombre");
      fields =
        `<label>Cliente<select required name="cliente"><option value="">Seleccionar cliente</option>${customers.map((c) => `<option value="${c.id}" ${Number(query.cliente) === c.id ? 'selected' : ''}>${e(c.nombre)} · ${e(c.email)}</option>`).join('')}</select></label>` +
        '<input type="hidden" name="tipo" value="nivel">' +
        select('Nivel VIP', 'nivel', tiers) +
        reason;
    }
  }
  if (key === 'auditoria') {
    fields =
      (id ? `<p>Evento: <b>${e(row?.Evento)}</b></p>` : input('Evento', 'evento', 'NOTA_ADMIN', 'text', 'required maxlength="60"')) +
      `<label>Descripción<textarea name="descripcion" required maxlength="255">${e(row?.Descripción)}</textarea></label>`;
  }
  if (key === 'catalogo') {
    const [benefit] = id ? await store.query('SELECT icono FROM beneficios WHERE id=?', [id]) : [];
    fields =
      input('Beneficio', 'nombre', row?.Beneficio) +
      input('Descripción', 'descripcion', row?.Descripción, 'text', 'maxlength="1000"') +
      input('Icono', 'icono', benefit?.icono, 'text', 'maxlength="100"') +
      '<b>Niveles incluidos</b>' +
      tiers
        .map(
          (t) =>
            labeledCheckbox(t, `name="${t}"`, String(row?.Niveles).split(',').includes(t)),
        )
        .join('');
  }
  if (key === 'noticias')
    fields =
      input('Título', 'titulo', row?.Título, 'text', 'required maxlength="180"') +
      input('Categoría', 'categoria', row?.Categoría, 'text', 'required maxlength="80"') +
      input('Resumen', 'resumen', row?.Resumen, 'text', 'maxlength="1000"') +
      `<label>Contenido<textarea name="contenido" required maxlength="15000">${e(row?.Contenido)}</textarea></label>` +
      select('Estado', 'estado', ['borrador', 'publicado'], row?.Estado);
  return form(id ? 'Editar · ' + title : create, fields, buttons);
}
