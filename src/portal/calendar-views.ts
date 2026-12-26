import { canViewCommercialTeam } from './corporate-profiles';
import { canSeeAccounts, canSeeOpportunities, canVisitModulePath } from './module-access';
import {
  type CalendarActivity,
  type ForecastMilestone,
  activityLocationLabels,
  activityPriorities,
  activityStatuses,
  activityTypes,
  calendarMonthGrid,
  calendarWeekRange,
  formatCalendarMonthTitle,
  formatCalendarWeekTitle,
  formatDisplayDate,
  formatShortDate,
  formatTimeRange,
  googleCalendarUrl,
  isOverdueActivity,
} from './calendar';
import { opportunityToday, opportunityWorkflow } from './opportunities';
import { User } from './portal.store';
import { escapeHtml as e, icon, money } from './portal.views';
import { RowDataPacket } from 'mysql2/promise';

function safeJsonScript(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function isWebUrl(value: string | null | undefined) {
  return Boolean(value && /^https?:\/\/\S+$/i.test(value.trim()));
}

function calendarSubNav(user: User, active: 'agenda' | 'actividades') {
  const showAgenda = canVisitModulePath(user, '/app/calendario');
  const showActivities = canVisitModulePath(user, '/app/calendario/actividades');
  if (!showAgenda || !showActivities) return '';
  return `<nav class="cal-subnav" aria-label="Vistas de Calendario">
    <a href="/app/calendario"${active === 'agenda' ? ' aria-current="page"' : ''}>${icon('CalendarDays')}<span>Agenda comercial</span></a>
    <a href="/app/calendario/actividades"${active === 'actividades' ? ' aria-current="page"' : ''}>${icon('CalendarClock')}<span>Actividades</span></a>
  </nav>`;
}

export function activityModal(
  token: string,
  user: User,
  accounts: RowDataPacket[],
  opportunities: RowDataPacket[],
  advisors: RowDataPacket[],
  prefill: { fecha?: string; cuenta?: number; oportunidad?: number } = {},
) {
  const today = opportunityToday();
  const team = canViewCommercialTeam(user);
  const showAccounts = canSeeAccounts(user);
  const showOpportunities = canSeeOpportunities(user);
  const defaultDate = prefill.fecha || today;

  const accountField = showAccounts
    ? `<div class="cal-field cal-account-picker" data-cal-account-picker>
        <label><span>Cuenta asociada <small>Opcional</small></span>
          <select name="cuenta_id" data-cal-account-select>
            <option value="">Sin cuenta asociada</option>
            ${accounts.map((a) => `<option value="${Number(a.id)}"${prefill.cuenta === Number(a.id) ? ' selected' : ''}>${e(a.nombre)}${a.tax_id ? ' · ' + e(a.tax_id) : ''}</option>`).join('')}
          </select>
        </label>
      </div>`
    : '';

  const oppField = showOpportunities
    ? `<div class="cal-field">
        <label><span>Oportunidad <small>Opcional</small></span>
          <select name="oportunidad_id" data-cal-opp-select>
            <option value="">Sin oportunidad asociada</option>
            ${opportunities.map((o) => `<option value="${Number(o.id)}" data-account="${Number(o.cliente_id || 0)}"${prefill.oportunidad === Number(o.id) ? ' selected' : ''}>OPT-${Number(o.id)} · ${e(o.razon_social || 'Sin cuenta')}${o.estado ? ' (' + e(o.estado) + ')' : ''}</option>`).join('')}
          </select>
        </label>
      </div>`
    : '';

  const ownerField = team
    ? `<div class="cal-field">
        <label><span>Responsable</span>
          <select name="responsable_id">
            ${advisors.map((a) => `<option value="${Number(a.id)}"${Number(a.id) === user.id ? ' selected' : ''}>${e(a.nombre)}</option>`).join('')}
          </select>
        </label>
      </div>`
    : '';

  return `<dialog id="activity-modal" class="quick-account-dialog cal-modal" aria-labelledby="activity-modal-title">
    <form class="card fields account-create cal-form" method="post" action="/app/calendario/actividades/guardar">
      <div class="quick-account-header">
        <h2 id="activity-modal-title" data-activity-modal-title>Nueva actividad</h2>
        <button type="button" class="icon-btn" data-close-activity-modal aria-label="Cerrar">${icon('X')}</button>
      </div>
      <input type="hidden" name="csrf" value="${e(token)}">
      <input type="hidden" name="id" value="0">
      <div class="quick-account-body cal-modal-body">
        <p class="account-create-error" data-activity-error role="alert" tabindex="-1" hidden></p>

        <div class="cal-type-selector" role="radiogroup" aria-label="Tipo de actividad">
          ${(Object.entries(activityTypes) as [keyof typeof activityTypes, (typeof activityTypes)[keyof typeof activityTypes]][]).map(([key, meta], idx) => `
            <label class="cal-type-option tone-${meta.tone}">
              <input type="radio" name="tipo" value="${key}"${idx === 0 ? ' checked' : ''}>
              <span>${icon(meta.icon)}<b>${meta.label}</b></span>
            </label>
          `).join('')}
        </div>

        <label class="cal-full" data-cal-title-field><span><b data-cal-title-label>Asunto de la reunión</b> <span class="required-indicator" aria-hidden="true">*</span></span>
          <input name="titulo" required maxlength="180" placeholder="Ej. Presentación de propuesta técnica" autofocus>
        </label>

        <div class="cal-grid-3 cal-schedule-grid" data-cal-schedule-grid>
          <label><span><b data-cal-date-label>Fecha</b> <span class="required-indicator" aria-hidden="true">*</span></span>
            <input name="fecha" type="date" required value="${e(defaultDate)}">
          </label>
          <label><span><b data-cal-start-label>Hora inicio</b> <small>Opcional</small></span>
            <input name="hora_inicio" type="time">
          </label>
          <label data-cal-end-time-field><span>Hora fin <small>Opcional</small></span>
            <input name="hora_fin" type="time">
          </label>
        </div>

        <div class="cal-grid-2">
          <label><span>Prioridad</span>
            <select name="prioridad">
              ${Object.entries(activityPriorities).map(([key, meta]) => `<option value="${key}"${key === 'MEDIA' ? ' selected' : ''}>${meta.label}</option>`).join('')}
            </select>
          </label>
          <label><span>Estado</span>
            <select name="estado">
              ${Object.entries(activityStatuses).map(([key, meta]) => `<option value="${key}"${key === 'PENDIENTE' ? ' selected' : ''}>${meta.label}</option>`).join('')}
            </select>
          </label>
        </div>

        ${accountField || oppField ? `<div class="cal-grid-2">${accountField}${oppField}</div>` : ''}
        ${ownerField
          ? `<div class="cal-grid-2 cal-owner-location-row" data-cal-owner-location-row>${ownerField}<label data-cal-location-field><span><b data-cal-location-label>Enlace o sala</b> <small data-cal-location-hint>Meet, Teams, Zoom o sala</small></span><input name="ubicacion" maxlength="255" placeholder="https://meet.google.com/... o Sala de juntas"></label></div>`
          : `<label class="cal-full" data-cal-location-field><span><b data-cal-location-label>Enlace o sala</b> <small data-cal-location-hint>Meet, Teams, Zoom o sala</small></span><input name="ubicacion" maxlength="255" placeholder="https://meet.google.com/... o Sala de juntas"></label>`}

        <label class="cal-full"><span><b data-cal-notes-label>Agenda y asistentes</b> <small>Opcional</small></span>
          <textarea name="notas" rows="3" maxlength="4000" placeholder="Temas a tratar, asistentes o enlace de presentación…"></textarea>
        </label>

        <label class="cal-full" data-activity-result-wrap hidden><span><b data-cal-result-label>Acuerdos de la reunión</b> <small>Opcional</small></span>
          <textarea name="resultado" rows="2" maxlength="4000" placeholder="¿Qué se aprobó y cuáles son los compromisos?"></textarea>
        </label>
      </div>
      <div class="account-create-actions">
        <button class="btn secondary" type="button" data-close-activity-modal>Cancelar</button>
        <button type="submit" data-activity-submit>Agendar reunión</button>
      </div>
    </form>
  </dialog>`;
}

export function calendarAgendaPage(
  user: User,
  token: string,
  params: {
    view: 'mes' | 'semana';
    monthKey: string;
    anchorDate: string;
    selectedDate: string;
    filters: { tipo?: string; estado?: string; responsable?: number };
    activities: CalendarActivity[];
    milestones: ForecastMilestone[];
    accounts: RowDataPacket[];
    opportunities: RowDataPacket[];
    advisors: RowDataPacket[];
    autoOpen?: { fecha?: string; cuenta?: number; oportunidad?: number };
  },
) {
  const today = opportunityToday();
  const team = canViewCommercialTeam(user);
  const { view, monthKey, anchorDate, selectedDate, filters, activities, milestones, accounts, opportunities, advisors, autoOpen } = params;

  const filterParams = new URLSearchParams();
  if (filters.tipo) filterParams.set('tipo', filters.tipo);
  if (filters.estado) filterParams.set('estado', filters.estado);
  if (team && filters.responsable) filterParams.set('responsable', String(filters.responsable));

  const agendaUrl = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams(filterParams);
    for (const [k, v] of Object.entries(extra)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    return '/app/calendario' + (p.size ? '?' + p.toString() : '');
  };

  const monthData = calendarMonthGrid(monthKey, today);
  const weekData = calendarWeekRange(anchorDate, today);
  const periodTitle = view === 'semana'
    ? formatCalendarWeekTitle(weekData.rangeStart, weekData.rangeEnd)
    : formatCalendarMonthTitle(monthData.monthKey);
  const prevHref = view === 'semana'
    ? agendaUrl({ vista: 'semana', fecha: weekData.prevWeek })
    : agendaUrl({ vista: 'mes', mes: monthData.prevMonth });
  const nextHref = view === 'semana'
    ? agendaUrl({ vista: 'semana', fecha: weekData.nextWeek })
    : agendaUrl({ vista: 'mes', mes: monthData.nextMonth });
  const todayHref = view === 'semana'
    ? agendaUrl({ vista: 'semana', fecha: today })
    : agendaUrl({ vista: 'mes', mes: today.slice(0, 7) });

  const activitiesByDate = new Map<string, CalendarActivity[]>();
  for (const act of activities) {
    const bucket = activitiesByDate.get(act.fecha) ?? [];
    bucket.push(act);
    activitiesByDate.set(act.fecha, bucket);
  }
  const milestonesByDate = new Map<string, ForecastMilestone[]>();
  for (const ms of milestones) {
    const bucket = milestonesByDate.get(ms.fecha_cierre) ?? [];
    bucket.push(ms);
    milestonesByDate.set(ms.fecha_cierre, bucket);
  }

  const pendingCount = activities.filter((a) => a.estado === 'PENDIENTE').length;
  const overdueCount = activities.filter((a) => isOverdueActivity(a, today)).length;
  const activeFilterCount = [filters.tipo, filters.estado, team && filters.responsable].filter(Boolean).length;

  const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const stageShort = (code: string) => (code === 'PERDIDA' ? 'Perdido' : code);

  const monthViewHtml = `<div class="cal-month-grid" role="grid" aria-label="Calendario mensual">
    <div class="cal-weekdays" role="row">${weekdays.map((d) => `<div role="columnheader">${d}</div>`).join('')}</div>
    <div class="cal-cells">
      ${monthData.cells.map((cell) => {
        const dayActs = activitiesByDate.get(cell.date) ?? [];
        const dayMs = milestonesByDate.get(cell.date) ?? [];
        const combinedCount = dayActs.length + dayMs.length;
        const visibleActs = dayActs.slice(0, 3);
        const remainingSlots = Math.max(0, 3 - visibleActs.length);
        const visibleMs = dayMs.slice(0, remainingSlots);
        const overflow = combinedCount - visibleActs.length - visibleMs.length;
        return `<div class="cal-cell${cell.inMonth ? '' : ' is-outside'}${cell.isToday ? ' is-today' : ''}${cell.date === selectedDate ? ' is-selected' : ''}" data-cal-day="${cell.date}" role="gridcell" tabindex="0">
          <div class="cal-cell-head">
            <span class="cal-day-num">${cell.day}</span>
            <button type="button" class="cal-day-add" data-add-on-date="${cell.date}" title="Agendar el ${formatShortDate(cell.date)}" aria-label="Agendar actividad el ${formatShortDate(cell.date)}">${icon('Plus')}</button>
          </div>
          <div class="cal-cell-events">
            ${visibleActs.map((act) => {
              const meta = activityTypes[act.tipo] ?? activityTypes.SEGUIMIENTO;
              const overdue = isOverdueActivity(act, today);
              return `<span class="cal-pill tone-${meta.tone}${act.estado === 'COMPLETADA' ? ' is-done' : ''}${overdue ? ' is-overdue' : ''}" data-cal-layer="activities" title="${e(act.titulo)}">
                ${act.hora_inicio ? `<b>${e(act.hora_inicio)}</b>` : ''}<span>${e(act.titulo)}</span>
              </span>`;
            }).join('')}
            ${visibleMs.map((ms) => `
              <span class="cal-pill cal-pill-milestone" data-cal-layer="milestones" title="Cierre previsto OPT-${ms.id} · ${e(ms.razon_social)}">
                <b>OPT-${ms.id}</b><span>${e(ms.razon_social)}</span>
              </span>
            `).join('')}
            ${overflow > 0 ? `<span class="cal-more">+${overflow} más</span>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>
  </div>`;

  const weekViewHtml = `<div class="cal-week-grid" role="region" aria-label="Calendario semanal">
    ${weekData.days.map((d, idx) => {
      const dayActs = activitiesByDate.get(d.date) ?? [];
      const dayMs = milestonesByDate.get(d.date) ?? [];
      return `<section class="cal-week-col${d.isToday ? ' is-today' : ''}${d.date === selectedDate ? ' is-selected' : ''}" data-cal-day="${d.date}">
        <header class="cal-week-head">
          <div><small>${weekdays[idx]}</small><strong>${d.day}</strong></div>
          <button type="button" class="cal-day-add" data-add-on-date="${d.date}" title="Agendar el ${formatShortDate(d.date)}" aria-label="Agendar el ${formatShortDate(d.date)}">${icon('Plus')}</button>
        </header>
        <div class="cal-week-body">
          ${dayActs.map((act) => {
            const meta = activityTypes[act.tipo] ?? activityTypes.SEGUIMIENTO;
            const overdue = isOverdueActivity(act, today);
            return `<article class="cal-week-card tone-${meta.tone}${act.estado === 'COMPLETADA' ? ' is-done' : ''}${overdue ? ' is-overdue' : ''}" data-cal-layer="activities" data-activity-id="${act.id}">
              <div class="cal-week-card-top">
                <span class="cal-badge tone-${meta.tone}">${meta.label}</span>
                <small>${e(formatTimeRange(act.hora_inicio, act.hora_fin))}</small>
              </div>
              <h4>${e(act.titulo)}</h4>
              ${act.cuenta_nombre ? `<p class="cal-week-meta">${e(act.cuenta_nombre)}${act.oportunidad_id ? ` · OPT-${act.oportunidad_id}` : ''}</p>` : ''}
            </article>`;
          }).join('')}
          ${dayMs.map((ms) => `
            <article class="cal-week-card cal-week-milestone" data-cal-layer="milestones">
              <div class="cal-week-card-top"><span class="cal-badge tone-emerald">Cierre OPT-${ms.id}</span><small>${e(stageShort(ms.estado))}</small></div>
              <h4>${e(ms.razon_social)}</h4>
              <p class="cal-week-meta">${money(Number(ms.valor_estimado || 0))}</p>
            </article>
          `).join('')}
          ${!dayActs.length && !dayMs.length ? '<p class="cal-week-empty">Libre</p>' : ''}
        </div>
      </section>`;
    }).join('')}
  </div>`;

  const clientPayload = {
    today,
    selectedDate,
    csrf: token,
    canOpenAccounts: canSeeAccounts(user),
    canOpenOpportunities: canVisitModulePath(user, '/portal/oportunidades'),
    autoOpen: autoOpen ?? null,
    activities: activities.map((act) => ({
      ...act,
      typeLabel: activityTypes[act.tipo]?.label ?? act.tipo,
      typeTone: activityTypes[act.tipo]?.tone ?? 'slate',
      priorityLabel: activityPriorities[act.prioridad]?.label ?? act.prioridad,
      priorityTone: activityPriorities[act.prioridad]?.tone ?? 'slate',
      statusLabel: activityStatuses[act.estado]?.label ?? act.estado,
      timeLabel: formatTimeRange(act.hora_inicio, act.hora_fin),
      overdue: isOverdueActivity(act, today),
      gcalUrl: googleCalendarUrl(act),
      icsUrl: `/app/calendario/actividades/${act.id}.ics`,
      isUrlLocation: isWebUrl(act.ubicacion),
    })),
    milestones: milestones.map((ms) => ({
      ...ms,
      amountLabel: money(Number(ms.valor_estimado || 0)),
      stageLabel: opportunityWorkflow[ms.estado as keyof typeof opportunityWorkflow] ?? ms.estado,
    })),
  };

  return `<div class="cal-page" data-calendar-page="agenda">
    <div class="cal-header">
      <div class="cal-top-bar">
        <div class="cal-title-block">
          <h1>Agenda comercial</h1>
          <p>${pendingCount} ${pendingCount === 1 ? 'actividad pendiente' : 'actividades pendientes'}${overdueCount ? ` · <span class="cal-overdue-inline">${overdueCount} ${overdueCount === 1 ? 'vencida' : 'vencidas'}</span>` : ''}${milestones.length ? ` · ${milestones.length} ${milestones.length === 1 ? 'cierre de Forecast' : 'cierres de Forecast'}` : ''}</p>
        </div>
        ${calendarSubNav(user, 'agenda')}
      </div>
      <div class="cal-toolbar">
        <div class="cal-toolbar-left">
          <div class="cal-nav-group" role="group" aria-label="Navegación de fecha">
            <a class="cal-icon-btn" href="${e(prevHref)}" aria-label="${view === 'semana' ? 'Semana anterior' : 'Mes anterior'}" data-cal-tip="${view === 'semana' ? 'Semana anterior' : 'Mes anterior'}">${icon('ChevronLeft')}</a>
            <a class="cal-today-btn" href="${e(todayHref)}" data-cal-tip="Ir a hoy">Hoy</a>
            <a class="cal-icon-btn" href="${e(nextHref)}" aria-label="${view === 'semana' ? 'Semana siguiente' : 'Mes siguiente'}" data-cal-tip="${view === 'semana' ? 'Semana siguiente' : 'Mes siguiente'}">${icon('ChevronRight')}</a>
          </div>
          <strong class="cal-period-label">${e(periodTitle)}</strong>
        </div>
        <div class="cal-toolbar-right">
          <div class="cal-view-switch" role="group" aria-label="Cambiar vista">
            <a class="cal-tool-icon" href="${e(agendaUrl({ vista: 'mes', mes: (view === 'semana' ? anchorDate.slice(0, 7) : monthKey) }))}"${view === 'mes' ? ' aria-current="page"' : ''} aria-label="Vista mensual" data-cal-tip="Vista mensual">${icon('CalendarDays')}</a>
            <a class="cal-tool-icon" href="${e(agendaUrl({ vista: 'semana', fecha: selectedDate }))}"${view === 'semana' ? ' aria-current="page"' : ''} aria-label="Vista semanal" data-cal-tip="Vista semanal">${icon('Columns3')}</a>
          </div>
          <div class="cal-layers" role="group" aria-label="Capas visibles">
            <button type="button" class="cal-layer-icon is-on" data-cal-toggle-layer="activities" aria-pressed="true" aria-label="Mostrar u ocultar actividades" data-cal-tip="Actividades">${icon('CheckSquare')}</button>
            <button type="button" class="cal-layer-icon is-on" data-cal-toggle-layer="milestones" aria-pressed="true" aria-label="Mostrar u ocultar cierres de Forecast" data-cal-tip="Cierres de Forecast">${icon('Target')}</button>
          </div>
          <details class="pipeline-filters cal-filter-popover${activeFilterCount ? ' has-filters' : ''}" data-pipeline-popover>
            <summary class="cal-filter-icon-btn" aria-label="Filtros${activeFilterCount ? ` (${activeFilterCount} activos)` : ''}" data-cal-tip="Filtros">${icon('SlidersHorizontal')}${activeFilterCount ? `<span class="cal-filter-badge">${activeFilterCount}</span>` : ''}</summary>
            <form class="pipeline-filter-panel" method="get" action="/app/calendario">
              <input type="hidden" name="vista" value="${view}">
              ${view === 'semana' ? `<input type="hidden" name="fecha" value="${e(anchorDate)}">` : `<input type="hidden" name="mes" value="${e(monthKey)}">`}
              <label>Tipo<select name="tipo"><option value="">Todos</option>${Object.entries(activityTypes).map(([k, m]) => `<option value="${k}"${filters.tipo === k ? ' selected' : ''}>${m.label}</option>`).join('')}</select></label>
              <label>Estado<select name="estado"><option value="">Todos</option>${Object.entries(activityStatuses).map(([k, m]) => `<option value="${k}"${filters.estado === k ? ' selected' : ''}>${m.label}</option>`).join('')}</select></label>
              ${team ? `<label>Responsable<select name="responsable"><option value="">Todo el equipo</option>${advisors.map((a) => `<option value="${Number(a.id)}"${filters.responsable === Number(a.id) ? ' selected' : ''}>${e(a.nombre)}</option>`).join('')}</select></label>` : ''}
              <div class="cal-filter-actions">
                <button type="submit" class="pipeline-tool pipeline-primary-btn">Aplicar</button>
                <a class="pipeline-tool" href="/app/calendario?vista=${view}">Limpiar</a>
              </div>
            </form>
          </details>
          <span class="cal-toolbar-sep" aria-hidden="true"></span>
          <button type="button" class="pipeline-tool pipeline-primary-btn cal-cta-btn" data-open-activity-modal aria-haspopup="dialog" aria-controls="activity-modal">${icon('Plus')}Nueva actividad</button>
        </div>
      </div>
    </div>

    <div class="cal-workspace">
      <div class="cal-board-card">
        ${view === 'semana' ? weekViewHtml : monthViewHtml}
      </div>
      <section class="cal-day-panel" id="calendar-day-panel" aria-live="polite" aria-label="Agenda del día">
        <div class="cal-day-panel-head">
          <div>
            <small>Agenda del día</small>
            <h2 data-day-panel-title>${e(formatDisplayDate(selectedDate))}</h2>
          </div>
        </div>
        <div class="cal-day-panel-body" data-day-panel-body></div>
      </section>
    </div>

    <script type="application/json" id="calendar-day-data">${safeJsonScript(clientPayload)}</script>
  </div>` + activityModal(token, user, accounts, opportunities, advisors, autoOpen);
}

export function calendarActivitiesPage(
  user: User,
  token: string,
  params: {
    tab: 'vencidas' | 'hoy' | 'semana' | 'completadas' | 'todas';
    filters: { tipo?: string; prioridad?: string; responsable?: number };
    activities: CalendarActivity[];
    accounts: RowDataPacket[];
    opportunities: RowDataPacket[];
    advisors: RowDataPacket[];
    autoOpen?: { fecha?: string; cuenta?: number; oportunidad?: number };
  },
) {
  const today = opportunityToday();
  const in7Days = (() => {
    const [y, m, d] = today.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 7));
    return dt.toISOString().slice(0, 10);
  })();
  const team = canViewCommercialTeam(user);
  const { tab, filters, activities, accounts, opportunities, advisors, autoOpen } = params;

  const overdue = activities.filter((a) => isOverdueActivity(a, today));
  const dueToday = activities.filter((a) => a.estado === 'PENDIENTE' && a.fecha === today);
  const upcoming7 = activities.filter((a) => a.estado === 'PENDIENTE' && a.fecha > today && a.fecha <= in7Days);
  const completed = activities.filter((a) => a.estado === 'COMPLETADA');

  const tabBuckets = {
    vencidas: overdue,
    hoy: dueToday,
    semana: upcoming7,
    completadas: completed,
    todas: activities,
  };
  const shown = tabBuckets[tab];

  const baseParams = new URLSearchParams();
  if (filters.tipo) baseParams.set('tipo', filters.tipo);
  if (filters.prioridad) baseParams.set('prioridad', filters.prioridad);
  if (team && filters.responsable) baseParams.set('responsable', String(filters.responsable));
  const tabHref = (nextTab: string) => {
    const p = new URLSearchParams(baseParams);
    p.set('tab', nextTab);
    return '/app/calendario/actividades?' + p.toString();
  };

  const canAccounts = canSeeAccounts(user);
  const canOppList = canVisitModulePath(user, '/portal/oportunidades');

  const rowsHtml = shown.map((act) => {
    const meta = activityTypes[act.tipo] ?? activityTypes.SEGUIMIENTO;
    const prio = activityPriorities[act.prioridad] ?? activityPriorities.MEDIA;
    const isDone = act.estado === 'COMPLETADA';
    const isOverdue = isOverdueActivity(act, today);
    const gcalUrl = googleCalendarUrl(act);
    const icsUrl = `/app/calendario/actividades/${act.id}.ics`;
    const searchIndex = [
      act.titulo, meta.label, prio.label, act.cuenta_nombre, act.cuenta_nit,
      act.oportunidad_id ? `OPT-${act.oportunidad_id}` : '', act.responsable_nombre, act.ubicacion,
    ].filter(Boolean).join(' ');

    const drawerContent = `<div class="drawer-badge-tpl"><span class="cal-badge tone-${meta.tone}">${meta.label}</span></div>
      <dl class="drawer-grid">
        <div><dt>Estado</dt><dd>${e(activityStatuses[act.estado]?.label ?? act.estado)}</dd></div>
        <div><dt>Prioridad</dt><dd>${e(prio.label)}</dd></div>
        <div><dt>Fecha</dt><dd>${e(formatDisplayDate(act.fecha))}</dd></div>
        <div><dt>Horario</dt><dd>${e(formatTimeRange(act.hora_inicio, act.hora_fin))}</dd></div>
        <div><dt>Responsable</dt><dd>${e(act.responsable_nombre || 'Sin asignar')}</dd></div>
        <div><dt>Cuenta</dt><dd>${act.cuenta_id && canAccounts ? `<a href="/clientes/${act.cuenta_id}">${e(act.cuenta_nombre || 'Ver cuenta')}</a>` : e(act.cuenta_nombre || '—')}</dd></div>
        <div><dt>Oportunidad</dt><dd>${act.oportunidad_id ? (canOppList ? `<a href="/portal/oportunidades?editar=${act.oportunidad_id}">OPT-${act.oportunidad_id}</a>` : `OPT-${act.oportunidad_id}`) : '—'}</dd></div>
        <div><dt>${e(activityLocationLabels[act.tipo] ?? 'Ubicación / enlace')}</dt><dd>${isWebUrl(act.ubicacion) ? `<a href="${e(act.ubicacion)}" target="_blank" rel="noopener noreferrer">${e(act.ubicacion)}</a>` : e(act.ubicacion || '—')}</dd></div>
        <div class="drawer-span"><dt>Notas</dt><dd>${e(act.notas || 'Sin notas registradas.')}</dd></div>
        ${act.resultado ? `<div class="drawer-span"><dt>Resultado / acuerdos</dt><dd>${e(act.resultado)}</dd></div>` : ''}
      </dl>
      <div class="drawer-foot-tpl">
        <a class="btn secondary" href="${e(gcalUrl)}" target="_blank" rel="noopener noreferrer">${icon('ExternalLink')}Google Calendar</a>
        <a class="btn secondary" href="${e(icsUrl)}">${icon('Download')}Descargar .ics</a>
        <button type="button" class="btn" data-edit-activity="${act.id}" data-drawer-edit-activity>${icon('Pencil')}Editar</button>
      </div>`;

    return `<tr class="row-item cal-act-row${isDone ? ' is-done' : ''}${isOverdue ? ' is-overdue' : ''}" tabindex="0" data-activity-id="${act.id}" data-search="${e(searchIndex)}">
      <td class="cal-check-cell">
        <button type="button" class="cal-check-btn${isDone ? ' is-checked' : ''}" data-toggle-activity="${act.id}" data-next-status="${isDone ? 'PENDIENTE' : 'COMPLETADA'}" title="${isDone ? 'Marcar como pendiente' : 'Marcar como completada'}" aria-label="${isDone ? 'Reabrir actividad' : 'Completar actividad'}">
          ${icon('Check')}
        </button>
      </td>
      <td>
        <div class="cal-act-main">
          <div class="cal-act-title-row">
            <strong>${e(act.titulo)}</strong>
            <span class="cal-badge tone-${meta.tone}">${icon(meta.icon)}${meta.label}</span>
            <span class="cal-prio-dot tone-${prio.tone}" title="Prioridad ${prio.label}">${prio.label}</span>
          </div>
          ${act.ubicacion ? `<small class="cal-act-loc">${icon('MapPin')}${isWebUrl(act.ubicacion) ? `<a href="${e(act.ubicacion)}" target="_blank" rel="noopener noreferrer">${e(act.ubicacion)}</a>` : e(act.ubicacion)}</small>` : ''}
        </div>
      </td>
      <td>
        ${act.cuenta_id
          ? (canAccounts ? `<a class="cal-link-chip" href="/clientes/${act.cuenta_id}">${icon('Building2')}<span>${e(act.cuenta_nombre || 'Cuenta')}</span></a>` : `<span>${e(act.cuenta_nombre || 'Cuenta')}</span>`)
          : '<span class="cal-muted">—</span>'}
        ${act.oportunidad_id
          ? `<a class="cal-opt-chip" href="${canOppList ? '/portal/oportunidades?editar=' + act.oportunidad_id : '/app/oportunidades/forecast'}">OPT-${act.oportunidad_id}</a>`
          : ''}
      </td>
      <td class="cal-date-cell">
        <span class="cal-date-main">${e(formatShortDate(act.fecha))}${isOverdue ? ' <em class="cal-overdue-pill">Vencida</em>' : ''}</span>
        <small>${e(formatTimeRange(act.hora_inicio, act.hora_fin))}</small>
      </td>
      <td><span class="cal-owner-text">${e(act.responsable_nombre || 'Sin asignar')}</span></td>
      <td class="cal-actions-cell">
        <div class="actions">
          <button type="button" class="icon-btn" data-open-record title="Ver detalle" aria-label="Ver detalle">${icon('Eye')}</button>
          <a class="icon-btn" href="${e(gcalUrl)}" target="_blank" rel="noopener noreferrer" title="Agregar a Google Calendar" aria-label="Agregar a Google Calendar">${icon('ExternalLink')}</a>
          <a class="icon-btn" href="${e(icsUrl)}" title="Descargar archivo .ics" aria-label="Descargar archivo .ics">${icon('Download')}</a>
          <button type="button" class="icon-btn" data-edit-activity="${act.id}" title="Editar actividad" aria-label="Editar actividad">${icon('Pencil')}</button>
          <form method="post" action="/app/calendario/actividades/eliminar">
            <input type="hidden" name="csrf" value="${e(token)}">
            <input type="hidden" name="id" value="${act.id}">
            <button class="icon-btn danger" type="submit" title="Eliminar actividad" aria-label="Eliminar actividad" data-confirm="¿Eliminar la actividad «${e(act.titulo)}»?" data-confirm-title="Eliminar actividad">${icon('Trash2')}</button>
          </form>
        </div>
        <template class="drawer-tpl" data-title="${e(act.titulo)}" data-sub="${e(formatDisplayDate(act.fecha))} · ${e(formatTimeRange(act.hora_inicio, act.hora_fin))}">${drawerContent}</template>
      </td>
    </tr>`;
  }).join('');

  const clientPayload = {
    today,
    csrf: token,
    autoOpen: autoOpen ?? null,
    activities,
  };

  return `<div class="cal-page" data-calendar-page="activities">
    <div class="cal-header">
      <div class="cal-top-bar">
        <div class="cal-title-block">
          <h1>Actividades</h1>
          <p>Seguimiento operativo de reuniones, llamadas, visitas y tareas comerciales.</p>
        </div>
        <div class="cal-toolbar-right">
          ${calendarSubNav(user, 'actividades')}
          <button type="button" class="pipeline-tool pipeline-primary-btn cal-cta-btn" data-open-activity-modal aria-haspopup="dialog" aria-controls="activity-modal">${icon('Plus')}Nueva actividad</button>
        </div>
      </div>
    </div>

    <section class="cal-kpis" aria-label="Resumen de actividades">
      <a class="cal-kpi${overdue.length ? ' is-alert' : ''}${tab === 'vencidas' ? ' is-active' : ''}" href="${e(tabHref('vencidas'))}">
        <span>Vencidas</span><strong>${overdue.length}</strong><small>Requieren atención</small>
      </a>
      <a class="cal-kpi is-today${tab === 'hoy' ? ' is-active' : ''}" href="${e(tabHref('hoy'))}">
        <span>Para hoy</span><strong>${dueToday.length}</strong><small>${e(formatShortDate(today))}</small>
      </a>
      <a class="cal-kpi${tab === 'semana' ? ' is-active' : ''}" href="${e(tabHref('semana'))}">
        <span>Próximos 7 días</span><strong>${upcoming7.length}</strong><small>En agenda</small>
      </a>
      <a class="cal-kpi is-done${tab === 'completadas' ? ' is-active' : ''}" href="${e(tabHref('completadas'))}">
        <span>Completadas</span><strong>${completed.length}</strong><small>Gestionadas</small>
      </a>
    </section>

    <div class="card cal-list-card">
      <div class="cal-list-head">
        <nav class="cal-tabs" aria-label="Filtrar por ventana temporal">
          <a href="${e(tabHref('vencidas'))}"${tab === 'vencidas' ? ' aria-current="page"' : ''}>Vencidas <b>${overdue.length}</b></a>
          <a href="${e(tabHref('hoy'))}"${tab === 'hoy' ? ' aria-current="page"' : ''}>Hoy <b>${dueToday.length}</b></a>
          <a href="${e(tabHref('semana'))}"${tab === 'semana' ? ' aria-current="page"' : ''}>Próximos 7 días <b>${upcoming7.length}</b></a>
          <a href="${e(tabHref('completadas'))}"${tab === 'completadas' ? ' aria-current="page"' : ''}>Completadas <b>${completed.length}</b></a>
          <a href="${e(tabHref('todas'))}"${tab === 'todas' ? ' aria-current="page"' : ''}>Todas <b>${activities.length}</b></a>
        </nav>
        <div class="cal-list-filters">
          <label class="table-search">${icon('Search')}<input type="search" placeholder="Buscar actividad, cuenta o OPT…" aria-label="Buscar actividad"></label>
          <form class="cal-inline-filters" method="get" action="/app/calendario/actividades">
            <input type="hidden" name="tab" value="${tab}">
            <select name="tipo" aria-label="Filtrar por tipo"><option value="">Todo tipo</option>${Object.entries(activityTypes).map(([k, m]) => `<option value="${k}"${filters.tipo === k ? ' selected' : ''}>${m.label}</option>`).join('')}</select>
            <select name="prioridad" aria-label="Filtrar por prioridad"><option value="">Toda prioridad</option>${Object.entries(activityPriorities).map(([k, m]) => `<option value="${k}"${filters.prioridad === k ? ' selected' : ''}>${m.label}</option>`).join('')}</select>
            ${team ? `<select name="responsable" aria-label="Filtrar por responsable"><option value="">Todo el equipo</option>${advisors.map((a) => `<option value="${Number(a.id)}"${filters.responsable === Number(a.id) ? ' selected' : ''}>${e(a.nombre)}</option>`).join('')}</select>` : ''}
            <noscript><button type="submit" class="btn secondary">Filtrar</button></noscript>
          </form>
        </div>
      </div>

      ${shown.length ? `<div class="table-wrap"><table class="cal-table">
        <thead><tr><th scope="col" aria-label="Completar"></th><th scope="col">Actividad</th><th scope="col">Cuenta / Oportunidad</th><th scope="col">Fecha</th><th scope="col">Responsable</th><th scope="col">Acciones</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table><p id="no-results" class="cal-empty" hidden>No hay actividades que coincidan con tu búsqueda.</p></div>`
        : `<div class="cal-empty-box">${icon('CalendarCheck2')}<h3>Sin actividades en esta vista</h3><p>Agenda una reunión, llamada o seguimiento para mantener tu cartera al día.</p><button type="button" class="btn" data-open-activity-modal>${icon('Plus')}Nueva actividad</button></div>`}
    </div>

    <script type="application/json" id="calendar-day-data">${safeJsonScript(clientPayload)}</script>
  </div>` + activityModal(token, user, accounts, opportunities, advisors, autoOpen);
}
