const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  activityIcs,
  calendarMonthGrid,
  calendarWeekRange,
  googleCalendarUrl,
  parseActivityForm,
} = require('../dist/portal/calendar');
const { calendarActivitiesPage, calendarAgendaPage } = require('../dist/portal/calendar-views');
const { canVisitModulePath } = require('../dist/portal/module-access');
const { commercialDashboard } = require('../dist/portal/portal.views');

test('parseActivityForm valida campos obligatorios y coherencia de horarios', () => {
  const valid = parseActivityForm({
    titulo: '  Reunión de cierre  ',
    tipo: 'REUNION',
    fecha: '2026-12-28',
    hora_inicio: '09:30',
    hora_fin: '10:15',
    prioridad: 'ALTA',
    estado: 'PENDIENTE',
    cuenta_id: '12',
    oportunidad_id: '5',
    ubicacion: 'https://meet.google.com/abc-defg-hij',
  });
  assert.equal(valid.titulo, 'Reunión de cierre');
  assert.equal(valid.hora_inicio, '09:30');
  assert.equal(valid.hora_fin, '10:15');
  assert.equal(valid.cuenta_id, 12);
  assert.equal(valid.oportunidad_id, 5);

  assert.throws(() => parseActivityForm({ titulo: '   ', fecha: '2026-12-28' }), /título/);
  assert.throws(() => parseActivityForm({ titulo: 'Llamada', fecha: '2026-02-30' }), /fecha válida/);
  assert.throws(
    () => parseActivityForm({ titulo: 'Llamada', fecha: '2026-12-28', hora_inicio: '15:00', hora_fin: '14:00' }),
    /hora de fin/,
  );
});

test('calendarMonthGrid, calendarWeekRange, Google Calendar URL e ICS generan datos exactos en Colombia (UTC-5)', () => {
  const month = calendarMonthGrid('2026-12', '2026-12-24');
  assert.equal(month.rangeStart, '2026-11-30');
  assert.equal(month.rangeEnd, '2027-01-03');
  assert.equal(month.prevMonth, '2026-11');
  assert.equal(month.nextMonth, '2027-01');
  assert.equal(month.cells.filter((c) => c.isToday).length, 1);

  const week = calendarWeekRange('2026-12-24', '2026-12-24');
  assert.equal(week.rangeStart, '2026-12-21');
  assert.equal(week.rangeEnd, '2026-12-27');

  const sample = {
    id: 42,
    titulo: 'Demo servidores',
    tipo: 'REUNION',
    fecha: '2026-12-24',
    hora_inicio: '10:00',
    hora_fin: '11:00',
    estado: 'PENDIENTE',
    prioridad: 'ALTA',
    cuenta_id: 10,
    cuenta_nombre: 'JONAN SAS',
    oportunidad_id: 6,
    responsable_id: 3,
    responsable_nombre: 'Luis Montes',
    creado_por: 1,
    ubicacion: 'https://meet.google.com/demo',
    notas: 'Revisar cotización final',
    resultado: null,
  };

  const gcal = new URL(googleCalendarUrl(sample));
  assert.equal(gcal.hostname, 'calendar.google.com');
  assert.equal(gcal.searchParams.get('dates'), '20261224T150000Z/20261224T160000Z');
  assert.equal(gcal.searchParams.get('location'), 'https://meet.google.com/demo');
  assert.match(gcal.searchParams.get('details'), /JONAN SAS/);
  assert.match(gcal.searchParams.get('details'), /OPT-6/);

  const ics = activityIcs(sample);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /UID:actividad-42@crm\.compulago\.com/);
  assert.match(ics, /DTSTART:20261224T150000Z/);
  assert.match(ics, /DTEND:20261224T160000Z/);
  assert.match(ics, /SUMMARY:Reunión: Demo servidores/);
  assert.match(ics, /END:VCALENDAR/);

  const allDayIcs = activityIcs({ ...sample, hora_inicio: null, hora_fin: null });
  assert.match(allDayIcs, /DTSTART;VALUE=DATE:20261224/);
  assert.match(allDayIcs, /DTEND;VALUE=DATE:20261225/);
});

test('Agenda comercial, Actividades, permisos y atajos en Dashboard funcionan de punta a punta', () => {
  const admin = { id: 1, rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN', nombre: 'Yohan' };
  const hiddenAgenda = { id: 3, rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', secciones_ocultas: ['calendario.agenda'] };
  const hiddenAll = { id: 4, rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', secciones_ocultas: ['calendario'] };

  assert.equal(canVisitModulePath(hiddenAgenda, '/app/calendario'), false);
  assert.equal(canVisitModulePath(hiddenAgenda, '/app/calendario/actividades'), true);
  assert.equal(canVisitModulePath(hiddenAgenda, '/app/calendario/actividades/guardar'), true);
  assert.equal(canVisitModulePath(hiddenAll, '/app/calendario/actividades/guardar'), false);

  const activities = [{
    id: 7,
    titulo: 'Llamada de seguimiento',
    tipo: 'LLAMADA',
    fecha: '2026-12-24',
    hora_inicio: '14:00',
    hora_fin: '14:30',
    estado: 'PENDIENTE',
    prioridad: 'ALTA',
    cuenta_id: 10,
    cuenta_nombre: 'JONAN SAS',
    cuenta_nit: '890400719-2',
    oportunidad_id: 3,
    responsable_id: 3,
    responsable_nombre: 'Luis Montes',
    creado_por: 1,
    ubicacion: 'Teléfono',
    notas: 'Confirmar OC',
    resultado: null,
  }];
  const milestones = [{
    id: 3,
    cliente_id: 10,
    razon_social: 'JONAN SAS',
    nit: '890400719-2',
    estado: 'POC',
    fecha_cierre: '2026-12-24',
    valor_estimado: 39305000,
    lineas_solucion: 'CONECTIVIDAD',
    asesor: 'Luis Montes',
    asesor_id: 3,
    creada_por: 3,
    tienda: null,
    asignada_por_equipo: 0,
  }];

  const agendaHtml = calendarAgendaPage(admin, 'tok', {
    view: 'mes',
    monthKey: '2026-12',
    anchorDate: '2026-12-24',
    selectedDate: '2026-12-24',
    filters: {},
    activities,
    milestones,
    accounts: [{ id: 10, nombre: 'JONAN SAS', tax_id: '890400719-2' }],
    opportunities: [{ id: 3, cliente_id: 10, razon_social: 'JONAN SAS', estado: 'POC' }],
    advisors: [{ id: 1, nombre: 'Yohan' }, { id: 3, nombre: 'Luis Montes' }],
  });
  assert.match(agendaHtml, /<h1>Agenda comercial<\/h1>/);
  assert.match(agendaHtml, /Llamada de seguimiento/);
  assert.match(agendaHtml, /OPT-3/);
  assert.match(agendaHtml, /id="activity-modal"/);
  assert.match(agendaHtml, /calendar\.google\.com/);

  const activitiesHtml = calendarActivitiesPage(admin, 'tok', {
    tab: 'todas',
    filters: {},
    activities,
    accounts: [{ id: 10, nombre: 'JONAN SAS', tax_id: '890400719-2' }],
    opportunities: [{ id: 3, cliente_id: 10, razon_social: 'JONAN SAS', estado: 'POC' }],
    advisors: [{ id: 1, nombre: 'Yohan' }],
  });
  assert.match(activitiesHtml, /<h1>Actividades<\/h1>/);
  assert.match(activitiesHtml, /\/app\/calendario\/actividades\/7\.ics/);
  assert.match(activitiesHtml, /calendar\.google\.com/);
  assert.match(activitiesHtml, /data-toggle-activity="7"/);
  assert.match(activitiesHtml, /<dt>Teléfono o canal<\/dt>/);
  assert.match(agendaHtml, /data-cal-title-label/);
  assert.match(agendaHtml, /data-cal-end-time-field/);
  assert.match(agendaHtml, /data-cal-location-field/);

  const dashHtml = commercialDashboard(admin, {
    filters: {},
    accounts: [],
    executives: [],
    opportunities: [{ id: 3, cliente_id: 10, asesor_id: 3, estado: 'ES', razon_social: 'JONAN SAS', fecha_cierre: '2026-12-24', valor_estimado: 1000 }],
  });
  assert.match(dashHtml, /href="\/app\/calendario\?nueva=1&amp;oportunidad=3&amp;cuenta=10"/);

  const { modulePage } = require('../dist/portal/forms');
  return modulePage(
    {
      calendarModalChoices: async () => ({
        accounts: [{ id: 10, nombre: 'JONAN SAS', tax_id: '890400719-2' }],
        opportunities: [{ id: 3, cliente_id: 10, razon_social: 'JONAN SAS', estado: 'POC' }],
        advisors: [{ id: 1, nombre: 'Yohan' }],
      }),
    },
    admin,
    'oportunidades',
    'Oportunidades',
    [{ _id: 3, _cliente: 10, _agente: 1, _autor: 1, _dias: 1, ID: 3, NIT: '890400719-2', Cuenta: 'JONAN SAS', Valor: 1000, Estado: 'POC', Ejecutivo: 'Yohan', 'Fecha de creación': '24/12/2026' }],
    'tok',
    {},
  ).then((oppHtml) => {
    assert.match(oppHtml, /data-quick-activity="REUNION"/);
    assert.match(oppHtml, /data-quick-activity="LLAMADA"/);
    assert.match(oppHtml, /data-quick-activity="SEGUIMIENTO"/);
    assert.match(oppHtml, /data-quick-activity="VISITA"/);
    assert.match(oppHtml, /data-quick-activity="TAREA"/);
    assert.match(oppHtml, /data-activity-account="10"/);
    assert.match(oppHtml, /data-activity-opportunity="3"/);
    assert.match(oppHtml, /id="activity-modal"/);
  });
});
