const { test } = require('node:test');
const assert = require('node:assert/strict');
const { commercialDashboard } = require('../dist/portal/portal.views');
const data = { filters: { categoria: 'SALUD', ejecutivo: 3 }, opportunities: [], accounts: [], executives: [] };

test('los períodos rápidos conservan el alcance comercial y usan fechas completas', () => {
  const html = commercialDashboard({ rol: 'ADMIN', nombre: 'Ana', id: 2 }, data);
  const links = [...html.matchAll(/href="([^\"]+)"[^>]*>(Este mes|Este trimestre|Todo el historial)<\/a>/g)];
  assert.equal(links.length, 3);
  for (const [, href, label] of links) {
    const url = new URL(href.replaceAll('&amp;', '&'), 'http://localhost');
    assert.equal(url.searchParams.get('categoria'), 'SALUD');
    assert.equal(url.searchParams.get('ejecutivo'), '3');
    if (label === 'Todo el historial') assert.equal(url.searchParams.has('desde'), false);
    else {
      assert.match(url.searchParams.get('desde'), /^\d{4}-\d{2}-01$/);
      assert.match(url.searchParams.get('hasta'), /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(url.searchParams.get('desde') <= url.searchParams.get('hasta'));
    }
  }
});

test('el gráfico vacío conserva valores cero y la tabla accesible sin JavaScript', () => {
  const html = commercialDashboard({ rol: 'SOPORTE', nombre: '<Ana>', id: 3 }, data);
  assert.doesNotMatch(html, /NaN|Infinity/);
  assert.match(html, /0 oportunidades abiertas/);
  assert.equal((html.match(/class="co-stage"[^>]*>.*?style="width:0%"/g) || []).length, 6);
  assert.match(html, /id="stage-table" tabindex="0"/);
  assert.doesNotMatch(html, /id="bi-ejecutivo"/);
});

test('el filtro rápido de asesores conserva los filtros y respeta el acceso al equipo', () => {
  const inputs = {
    ...data,
    filters: { ...data.filters, desde: '2026-12-01', hasta: '2026-12-15' },
    executives: [
      { id: 3, nombre: 'Laura', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP' },
      { id: 4, nombre: 'Carlos', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP' },
      { id: 5, nombre: 'Jefatura', rol: 'SOPORTE', perfil_corporativo: 'JEFE' },
      { id: 6, nombre: 'Coordinación', rol: 'SOPORTE', perfil_corporativo: 'LIDER_CORPORATIVO' },
      { id: 7, nombre: 'Administración', rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN' },
      { id: 8, nombre: 'Tienda', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_B2B_STORE' },
    ],
  };
  for (const user of [{ rol: 'ADMIN' }, { rol: 'SOPORTE', perfil_corporativo: 'LIDER_CORPORATIVO' }]) {
    const html = commercialDashboard(user, inputs);
    const filter = html.match(/class="co-section-links"[\s\S]*?<\/nav>\s*<form class="co-advisor-filter" action="\/dashboard">([\s\S]*?)<\/form>/)[1];
    assert.match(filter, /name="desde" value="2026-12-01"/);
    assert.match(filter, /name="hasta" value="2026-12-15"/);
    assert.match(filter, /name="categoria" value="SALUD"/);
    assert.match(filter, /name="ejecutivo" aria-label="Filtrar por asesor"/);
    assert.match(filter, /<option value="">Todos los asesores<\/option>/);
    assert.match(filter, /<option value="3" selected>Laura<\/option><option value="4">Carlos<\/option>/);
    assert.equal([...filter.matchAll(/<option/g)].length, 3);
    const panel = html.match(/<form class="co-filters"[\s\S]*?<\/form>/)[0];
    assert.match(panel, /type="hidden" name="ejecutivo" value="3"/);
  }
  const individual = commercialDashboard({ rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', id: 3 }, {
    ...inputs, filters: { ...inputs.filters, ejecutivo: undefined }, executives: [inputs.executives[0]],
  });
  assert.doesNotMatch(individual, /co-advisor-filter|name="ejecutivo"/);
});

test('el ranking ordena el forecast activo y conserva los filtros en sus enlaces', () => {
  const html = commercialDashboard({ rol: 'ADMIN', nombre: 'Ana', id: 2 }, {
    filters: { categoria: 'SALUD', desde: '2026-12-01', hasta: '2026-12-15' },
    accounts: [],
    executives: [
      { id: 3, nombre: 'Laura', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP' },
      { id: 4, nombre: 'Carlos', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP' },
    ],
    opportunities: [
      { asesor_id: 3, estado: 'COTIZADA', valor_estimado: 20 },
      { asesor_id: 4, estado: 'NUEVA', valor_estimado: 80 },
      { asesor_id: 3, estado: 'GANADA', valor_estimado: 500 },
    ],
  });
  const ranking = html.match(/<ol class="co-ranking">([\s\S]*?)<\/ol>/)[1];
  assert.ok(ranking.indexOf('Carlos') < ranking.indexOf('Laura'));
  assert.match(ranking, /aria-valuenow="80"/);
  assert.match(ranking, /aria-valuenow="20"/);
  const link = ranking.match(/href="([^\"]+)"/)[1].replaceAll('&amp;', '&');
  const query = new URL(link, 'http://localhost').searchParams;
  assert.equal(query.get('ejecutivo'), '4');
  assert.equal(query.get('categoria'), 'SALUD');
  assert.equal(query.get('desde'), '2026-12-01');
  assert.equal(query.get('hasta'), '2026-12-15');
});

test('desempeño por ejecutivo solo muestra y totaliza a los ejecutivos corporativos', () => {
  const executives = [
    { id: 3, nombre: 'Laura', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', meta: 1000 },
    { id: 4, nombre: 'Carlos', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', meta: 500 },
    { id: 5, nombre: 'Jefatura', rol: 'SOPORTE', perfil_corporativo: 'JEFE' },
    { id: 6, nombre: 'Coordinación', rol: 'SOPORTE', perfil_corporativo: 'LIDER_CORPORATIVO' },
    { id: 7, nombre: 'Administración', rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN' },
    { id: 8, nombre: 'Tienda', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_B2B_STORE' },
  ];
  const inputs = {
    filters: {}, executives, teamGoal: 1500,
    accounts: [
      { agente_id: 3, tipo_cuenta: 'FORECAST' }, { agente_id: 3, tipo_cuenta: 'NUEVO' },
      { agente_id: 4, tipo_cuenta: 'APERTURA' }, { agente_id: 5, tipo_cuenta: 'FORECAST' },
      { agente_id: 8, tipo_cuenta: 'FORECAST' }, { agente_id: null, tipo_cuenta: 'SEGUIMIENTO' },
    ],
    opportunities: [
      { asesor_id: 3, estado: 'ES', valor_estimado: 200 },
      { asesor_id: 4, estado: 'PF', valor_estimado: 300 },
      { asesor_id: 4, estado: 'F', valor_estimado: 120 },
      { asesor_id: 5, estado: 'CO', valor_estimado: 900 },
      { asesor_id: 8, estado: 'POC', valor_estimado: 100 },
      { asesor_id: null, estado: 'F', valor_estimado: 50 },
    ],
  };
  const html = commercialDashboard({ rol: 'ADMIN', id: 1 }, inputs);
  const performance = html.match(/<article class="co-card" id="equipo"[\s\S]*?<\/article>/)[0];
  assert.match(performance, /2 ejecutivos/);
  assert.match(performance, /Laura/);
  assert.match(performance, /Carlos/);
  assert.doesNotMatch(performance, /Jefatura|Coordinación|Administración|Tienda|Sin asignar/);
  const total = performance.match(/<tfoot>[\s\S]*?<\/tfoot>/)[0];
  assert.deepEqual([...total.matchAll(/<td>(.*?)<\/td>/g)].map(([, value]) => value),
    ['3', '2', '67 %', '50 %', '2', '$500', '$1.500', '0,3×', '$120']);
  assert.match(html, /\$1\.500 de forecast activo/);
});

test('el forecast activo suma el valor completo de las cuatro etapas abiertas y separa facturado de ganado', () => {
  const states = ['ES', 'POC', 'CO', 'PF', 'F', 'GANADA', 'PERDIDA', 'ABANDONADA', ''];
  const values = ['1000000.25', '2000000.25', '3000000.25', '4000000.50', '5000000.00', '6000000.00', '7000000.00', '8000000.00', '9000000.00'];
  const opportunities = states.map((estado, index) => ({
    id: index + 1, asesor_id: 3, estado, valor_estimado: values[index], dias: 70,
  }));
  const render = () => commercialDashboard({ rol: 'ADMIN', id: 2 }, {
    ...data, opportunities, executives: [{ id: 3, nombre: 'Laura' }],
  });
  const before = render();
  assert.match(before, /4 oportunidades abiertas.*\$10\.000\.001,25 de forecast activo/);
  assert.match(before, /Forecast activo<\/span><strong>.*?\$10\.000\.001,25.*?<small>4 oportunidades abiertas · Proyectado<\/small>/);
  assert.match(before, /Venta Forecast<\/span><strong>.*?\$5\.000\.000.*?<small>1 oportunidad facturada · [a-z]{3} \d{4}<\/small>/i);
  assert.match(before, /Total \(4\)<\/th><td colspan="6">\$10\.000\.001,25<\/td>/);
  assert.match(before, /aria-valuenow="10000001.25"/);

  opportunities[3].estado = 'F';
  const after = render();
  assert.match(after, /3 oportunidades abiertas.*\$6\.000\.000,75 de forecast activo/);
  assert.match(after, /Venta Forecast<\/span><strong>.*?\$9\.000\.000,5.*?<small>2 oportunidades facturadas · [a-z]{3} \d{4}<\/small>/i);
});

test('las prioridades distinguen vencidos, hoy y siete días sin incluir negocios cerrados', () => {
  const { commercialPriorities } = require('../dist/portal/commercial-priorities');
  const groups = commercialPriorities([
    { id: 1, estado: 'NUEVA', fecha_cierre: '2026-12-14', valor_estimado: 20 },
    { id: 2, estado: 'COTIZADA', fecha_cierre: '2026-12-15', probabilidad: 'ALTA', valor_estimado: 30 },
    { id: 3, estado: 'NUEVA', fecha_cierre: '2026-12-22', valor_estimado: 40 },
    { id: 4, estado: 'NUEVA', fecha_cierre: '2026-12-23', valor_estimado: 50 },
    { id: 5, estado: 'GANADA', fecha_cierre: '2026-12-01', probabilidad: 'ALTA' },
    { id: 6, estado: 'PERDIDA', fecha_cierre: '2026-12-01' },
    { id: 7, estado: 'ABANDONADA', fecha_cierre: '2026-12-01' },
    { id: 8, estado: 'NUEVA', fecha_cierre: null, valor_estimado: 100 },
    { id: 9, estado: 'NUEVA', fecha_cierre: '2026-02-30', valor_estimado: 10 },
  ], '2026-12-15');
  const ids = (key) => groups.find((group) => group.key === key).items.map((item) => item.id);
  assert.deepEqual(ids('all'), [1, 2, 3, 4, 8, 9]);
  assert.deepEqual(ids('overdue'), [1]);
  assert.deepEqual(ids('week'), [2, 3]);
  assert.deepEqual(ids('high'), [2]);
  assert.equal(groups[0].items.at(-1).days, null);
});


test('la cola escapa cuentas y la nueva hoja de estilos solo se carga en el tablero comercial', () => {
  const { authenticatedPage } = require('../dist/portal/portal.views');
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Ana', pendientes: 0 };
  const content = commercialDashboard(admin, {
    ...data,
    opportunities: [{ id: 10, estado: 'NUEVA', razon_social: '<script>alert(1)</script>', fecha_cierre: null, valor_estimado: 0 }],
  });
  const queue = content.match(/id="prioridades"([\s\S]*?)<\/section>/)[1];
  assert.doesNotMatch(queue, /<script>/);
  assert.match(queue, /&lt;script&gt;/);
  assert.match(queue, /Sin fecha/);
  assert.match(authenticatedPage('Tablero', admin, 'token', content, '/dashboard'), /href="\/public\/dashboard.css"/);
  assert.doesNotMatch(authenticatedPage('Perfil', admin, 'token', '', '/perfil'), /href="\/public\/dashboard.css"/);
});
test('el embudo de forecast incluye seis etapas y conserva las oportunidades históricas', () => {
  const { forecastPipeline } = require('../dist/portal/portal.views');
  const { opportunityListScope } = require('../dist/portal/sections');
  const { executiveOpportunitySql } = require('../dist/portal/corporate-profiles');
  const user = { id: 3, rol: 'SOPORTE' };
  const html = forecastPipeline(user, {
    filters: { desde: '2026-01-01', categoria: 'SALUD' },
    executives: [],
    opportunities: [
      { id: 1, asesor_id: 3, creada_por: 5, asesor: 'Laura Gómez', creador: 'Jefe Comercial', estado: 'ES', razon_social: 'Estudio activo', nit: '900123456-7', lineas_solucion: 'CONECTIVIDAD',
        fuente_cuenta: 'Referido', valor_estimado: 100 },
      { id: 2, asesor_id: 3, estado: 'COTIZADA', razon_social: 'Cotización histórica', valor_estimado: 200 },
      { id: 3, asesor_id: 3, estado: 'GANADA', razon_social: 'Venta histórica', valor_estimado: 300 },
      { id: 4, asesor_id: 3, estado: 'PERDIDA', razon_social: 'Oportunidad perdida', valor_estimado: 400 },
    ],
  }, 'token');
  assert.deepEqual([...html.matchAll(/data-account-stage="([^"]*)"/g)].map((match) => match[1]), ['ES', 'POC', 'CO', 'PF', 'F', 'PERDIDA']);
  assert.match(html, /<h2 id="account-stage-0">ES<\/h2>[\s\S]*?<small class="account-stage-subtitle">Estudio<\/small>/);
  assert.match(html, /<h2 id="account-stage-1">POC<\/h2>[\s\S]*?<small class="account-stage-subtitle">Por orden de compra<\/small>/);
  assert.match(html, /<h2 id="account-stage-2">CO<\/h2>[\s\S]*?<small class="account-stage-subtitle">Con orden de compra<\/small>/);
  assert.match(html, /<h2 id="account-stage-3">PF<\/h2>[\s\S]*?<small class="account-stage-subtitle">Por facturar<\/small>/);
  assert.match(html, /<h2 id="account-stage-4">F<\/h2>[\s\S]*?<small class="account-stage-subtitle">Facturado<\/small>/);
  assert.match(html, /data-account-stage="ES"[\s\S]*?data-stage-amount>\$300[\s\S]*?name="origen" value="COTIZADA"/);
  const card = html.match(/<li class="pipeline-card"[^>]*data-board-name="1 OPT-1 [^"]*"[^>]*>[\s\S]*?<\/li>/)[0];
  assert.match(card, /data-pipeline-card-name>Estudio activo<\/a>\s*<span class="pipeline-card-owner" data-card-owner title="Creada por Jefe Comercial · Asignada a Laura Gómez"[\s\S]*?<span>Jefe Comercial<\/span><\/span>/);
  assert.match(card, /pipeline-forecast-actions[\s\S]*?<span class="pipeline-card-nit"[^>]*>900123456-7<\/span>/);
  const summary = card.match(/<dl>([\s\S]*?)<\/dl>/)[1];
  assert.deepEqual([...summary.matchAll(/<dt>(.*?)<\/dt>/g)].map(([, label]) => label), ['Oportunidad', 'Soluciones', 'Valor']);
  const details = card.match(/<details class="pipeline-card-details">([\s\S]*?)<\/details>/)[1];
  assert.match(details, /Ver detalles/);
  assert.match(details, /<dt>Fuente de la cuenta<\/dt><dd[^>]*>Referido/);
  assert.match(details, /data-card-field="closing"[^>]*>Sin fecha/);
  assert.match(details, /data-card-field="probability"/);
  assert.match(details, /data-card-field="invoice"/);
  assert.match(card, /aria-label="Mover oportunidad"[^>]*><svg[^>]*data-icon="ArrowLeftRight"/);
  assert.match(html, /data-account-stage="F"[\s\S]*?Venta histórica/);
  assert.match(html, /data-account-stage="PERDIDA"[\s\S]*?Oportunidad perdida/);
  const billing = html.match(/<dialog id="opportunity-billing-dialog"[\s\S]*?<\/dialog>/)[0];
  assert.match(billing, /name="orden_ensamble" required maxlength="80"/);
  assert.match(billing, /name="fecha_facturacion" type="date" required/);
  assert.match(billing, /name="numero_factura" required maxlength="80"/);
  assert.match(html, /\/portal\/oportunidades\?desde=2026-01-01&amp;categoria=SALUD&amp;etapa=PERDIDA/);
  assert.deepEqual(opportunityListScope(user, { etapa: 'PERDIDA' }), {
    where: 'WHERE ' + executiveOpportunitySql + ' AND o.asesor_id=? AND o.estado IN (?,?)', params: [3, 'PERDIDA', 'ABANDONADA'],
  });
});

test('Jefe y Líder pueden mover oportunidades de todo el equipo desde el forecast', () => {
  const { forecastPipeline } = require('../dist/portal/portal.views');
  const { opportunityListScope } = require('../dist/portal/sections');
  const { executiveOpportunitySql } = require('../dist/portal/corporate-profiles');
  for (const perfil_corporativo of ['JEFE', 'LIDER_CORPORATIVO']) {
    const user = { id: 3, rol: 'SOPORTE', perfil_corporativo };
    assert.deepEqual(opportunityListScope(user, {}), { where: 'WHERE ' + executiveOpportunitySql, params: [] });
    assert.deepEqual(opportunityListScope(user, { agente: 4 }), { where: 'WHERE ' + executiveOpportunitySql + ' AND o.asesor_id=?', params: [4] });
    const html = forecastPipeline(user, {
      filters: {}, executives: [],
      opportunities: [
        { id: 1, asesor_id: 3, estado: 'ES', razon_social: 'Oportunidad propia' },
        { id: 2, asesor_id: 4, estado: 'ES', razon_social: 'Oportunidad del equipo' },
      ],
    }, 'token');
    assert.doesNotMatch(html, /data-pipeline-readonly/);
    assert.equal([...html.matchAll(/name="origen"/g)].length, 2);
    assert.match(html, /href="\/portal\/oportunidades\?editar=1"/);
    assert.doesNotMatch(html, /href="\/portal\/oportunidades\?editar=2"/);
  }
});

test('el resumen cuenta toda la cartera por las seis etapas del forecast', () => {
  const html = commercialDashboard({ rol: 'ADMIN', nombre: 'Ana', id: 2 }, {
    filters: { ejecutivo: 3, desde: '2026-01-01' }, executives: [], accounts: [],
    opportunities: ['ES', ...Array(12).fill('NUEVA'), 'COTIZADA', 'POC', 'CO', 'PF', 'F', 'GANADA', 'PERDIDA', 'ABANDONADA']
      .map((estado, index) => ({ id: index + 1, asesor_id: 3, estado, valor_estimado: 100 })),
  });
  const card = html.match(/<article class="co-card co-status">([\s\S]*?)<\/article>/)[1];
  assert.match(card, /21 en total/);
  assert.match(card, /Estudio \(ES\)<\/span><b>14<\/b>/);
  assert.match(card, /Facturado \(F\)<\/span><b>2<\/b>/);
  assert.match(card, /Perdido<\/span><b>2<\/b>/);
  assert.doesNotMatch(card, /\d+\s*%/);
  assert.doesNotMatch(card, /Abiertas|Ganadas|Abandonadas|Perdidas/);
  assert.deepEqual([...card.matchAll(/href="\/portal\/oportunidades\?[^"]*desde=2026-01-01&amp;agente=3&amp;etapa=([^"]+)"/g)]
    .map(([, stage]) => stage), ['ES', 'POC', 'CO', 'PF', 'F', 'PERDIDA']);
});

test('el panel de forecast calcula indicadores proyectados, facturados, ERP y cumplimiento real según alcance', () => {
  const admin = { rol: 'ADMIN', id: 1 };
  const executive = { rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', id: 3, nombre: 'Laura', meta: '40000000.00', venta_total_erp: '30000000.00' };
  const second = { ...executive, id: 4, nombre: 'Carlos', meta: '60000000.00', venta_total_erp: '20000000.00' };
  const inputs = {
    filters: {}, accounts: [],
    executives: [executive, second], teamGoal: '100000000.00', teamErpSales: '50000000.00',
    opportunities: [
      { id: 1, asesor_id: 3, creada_por: 3, estado: 'ES', valor_estimado: 100000000 },
      { id: 2, asesor_id: 3, creada_por: 3, estado: 'F', valor_estimado: 20000000 },
      { id: 3, asesor_id: 3, creada_por: 3, estado: 'GANADA', valor_estimado: 99000000 },
      { id: 4, asesor_id: 4, creada_por: 4, estado: 'PERDIDA', valor_estimado: 15000000 },
    ],
  };
  const team = commercialDashboard(admin, inputs);
  const teamPanel = team.match(/<article class="co-card co-forecast">[\s\S]*?<\/article>/)[0];
  assert.match(teamPanel, /<h2>Valor de forecast<\/h2>/);
  assert.match(teamPanel, /Configurar metas/);
  assert.match(teamPanel, /Forecast activo<\/span><strong>.*?\$100\.000\.000.*?1 oportunidad abierta/);
  assert.match(teamPanel, /Venta Forecast<\/span><strong>.*?\$20\.000\.000.*?1 oportunidad facturada/);
  assert.match(teamPanel, /Diferencia de ventas<\/span><strong>.*?\$30\.000\.000.*?Venta Total ERP − Venta Forecast/);
  assert.match(teamPanel, /aria-valuetext="50 % de cumplimiento real"/);
  assert.match(teamPanel, /<dt>Meta comercial<\/dt><dd>.*?\$100\.000\.000<\/span><\/dd><small>Meta del equipo<\/small>/);
  assert.match(teamPanel, /<dt>Proyección Forecast<\/dt><dd>.*?\$33\.000\.000<\/span><\/dd>/);
  assert.match(teamPanel, /<dt>Proyección de cumplimiento<\/dt><dd>.*?33 %<\/span><\/dd>/);
  assert.match(teamPanel, /<dt>Venta Total ERP<\/dt><dd>.*?\$50\.000\.000<\/span><\/dd><small>Facturado en ERP<\/small>/);
  assert.doesNotMatch(teamPanel, /Monto ganado|Cobertura|Prob\. de cierre|Monto perdido/);
  assert.match(team, /<td>\$40\.000\.000<\/td>/);

  for (const [user, filters, scopeLabel] of [[admin, { ejecutivo: 3 }, 'Meta del asesor'], [executive, {}, 'Mi meta']]) {
    const individual = commercialDashboard(user, { ...inputs, filters, executives: user === executive ? [executive] : inputs.executives });
    const panel = individual.match(/<article class="co-card co-forecast">[\s\S]*?<\/article>/)[0];
    assert.ok(panel.includes(scopeLabel));
    assert.ok(panel.includes(filters.ejecutivo ? '<h2>Forecast - Laura</h2>' : '<h2>Valor de forecast</h2>'));
    assert.match(panel, /<dt>Venta Total ERP<\/dt><dd>.*?\$30\.000\.000<\/span><\/dd>/);
    assert.match(panel, /aria-valuetext="75 % de cumplimiento real"/);
    assert.match(panel, /<dt>Proyección de cumplimiento<\/dt><dd>.*?82,5 %<\/span><\/dd>/);
    assert.match(panel, /Diferencia de ventas<\/span><strong>.*?\$10\.000\.000/);
    assert.doesNotMatch(panel, /\$100\.000\.000<\/span><\/dd>/);
  }

  const emptyGoal = commercialDashboard(admin, {
    ...inputs,
    executives: [{ ...executive, meta: null, venta_total_erp: '5000000.00' }],
    teamGoal: null,
    teamErpSales: '5000000.00',
  });
  const emptyPanel = emptyGoal.match(/<article class="co-card co-forecast">[\s\S]*?<\/article>/)[0];
  assert.match(emptyPanel, /<dt>Meta comercial<\/dt><dd>Sin definir<\/dd>/);
  assert.match(emptyPanel, /<dt>Proyección de cumplimiento<\/dt><dd>—<\/dd>/);
  assert.match(emptyPanel, /Diferencia de ventas<\/span><strong>.*?-\$15\.000\.000/);
  assert.doesNotMatch(emptyPanel, /NaN|Infinity|aria-valuetext/);
});

test('toasts estilo @arunachalam y modal de historial solo para SuperAdmin', () => {
  const { authenticatedPage, forecastPipeline, accountPipeline } = require('../dist/portal/portal.views');
  const { canVisitModulePath } = require('../dist/portal/module-access');

  const superAdmin = { id: 1, rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN', nombre: 'Yohan' };
  const executive = { id: 3, rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', nombre: 'Luis' };
  const leader = { id: 4, rol: 'SOPORTE', perfil_corporativo: 'LIDER_CORPORATIVO', nombre: 'Ana' };

  const toastHtml = authenticatedPage('Tablero', superAdmin, 'tok', '<p>ok</p>', '/dashboard', {
    title: 'Cambios guardados',
    text: 'Los cambios se guardaron correctamente.',
    variant: 'success',
  });
  assert.match(toastHtml, /id="toasts" data-position="bottom-right"/);
  assert.match(toastHtml, /class="toast toast--success"/);
  assert.match(toastHtml, /<h3 class="toast-title">Cambios guardados<\/h3>/);
  assert.match(toastHtml, /<p class="toast-message">Los cambios se guardaron correctamente\.<\/p>/);

  const forecastAdmin = forecastPipeline(superAdmin, { filters: {}, executives: [], opportunities: [] }, 'tok');
  const forecastExec = forecastPipeline(executive, { filters: {}, executives: [], opportunities: [] }, 'tok');
  const forecastLeader = forecastPipeline(leader, { filters: {}, executives: [], opportunities: [] }, 'tok');

  assert.match(forecastAdmin, /data-pipeline-undo/);
  assert.match(forecastAdmin, /id="opportunity-order-dialog"/);
  assert.match(forecastAdmin, /id="opportunity-billing-dialog"[\s\S]*?data-billing-order-field hidden[\s\S]*?Número de orden de ensamble[\s\S]*?name="orden_ensamble"/);
  assert.match(forecastAdmin, /data-open-pipeline-history[\s\S]*?aria-label="Historial de cambios"[\s\S]*?<svg[^>]*data-icon="History"[\s\S]*?<\/svg><\/button>/);
  assert.match(forecastAdmin, /data-open-forecast-opportunity[\s\S]*?Crear oportunidad<\/button>/);
  assert.doesNotMatch(forecastAdmin, /Ver oportunidades<\/a>/);
  assert.match(forecastAdmin, /id="pipeline-history-dialog"/);
  assert.match(forecastAdmin, /data-history-url="\/app\/oportunidades\/forecast\/historial"/);

  assert.match(forecastExec, /data-pipeline-undo/);
  assert.doesNotMatch(forecastExec, /data-open-pipeline-history|id="pipeline-history-dialog"/);
  assert.doesNotMatch(forecastLeader, /data-open-pipeline-history|id="pipeline-history-dialog"/);

  const accountsAdmin = accountPipeline([], true, 'tok', superAdmin);
  const accountsExec = accountPipeline([], false, 'tok', executive);
  assert.match(accountsAdmin, /data-open-pipeline-history/);
  assert.match(accountsAdmin, /data-history-url="\/app\/cuentas\/estado\/historial"/);
  assert.doesNotMatch(accountsExec, /data-open-pipeline-history|id="pipeline-history-dialog"/);

  assert.equal(canVisitModulePath(superAdmin, '/app/oportunidades/forecast/historial'), true);
  assert.equal(canVisitModulePath(superAdmin, '/app/cuentas/estado/historial'), true);
  assert.equal(canVisitModulePath(executive, '/app/oportunidades/forecast/historial'), false);
  assert.equal(canVisitModulePath(leader, '/app/cuentas/estado/historial'), false);
});

test('el CRM incluye el favicon y los logos corporativos blanco y negro', () => {
  const { authenticatedPage, loginPage } = require('../dist/portal/portal.views');
  const { publicOpportunityPage } = require('../dist/portal/forms');
  const user = { id: 1, rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN', nombre: 'Yohan' };
  const appHtml = authenticatedPage('Tablero', user, 'tok', '<p>ok</p>', '/dashboard');
  const loginHtml = loginPage('tok');
  const publicHtml = publicOpportunityPage('tok');
  for (const html of [appHtml, loginHtml, publicHtml]) {
    assert.match(html, /rel="icon" type="image\/png" href="\/public\/favicon-crm\.png"/);
  }
  assert.match(appHtml, /src="\/public\/logo-crm-blanco\.png"/);
  assert.match(loginHtml, /src="\/public\/logo-crm-blanco\.png"/);
  assert.match(publicHtml, /src="\/public\/logo-crm-negro\.png"/);
});

test('Facturado (F) se refresca mensualmente en Forecast y Tablero conservando meses anteriores en historial', () => {
  const { forecastPipeline } = require('../dist/portal/portal.views');
  const { opportunityCurrentMonth, opportunityMonthLabel, isInvoicedOpportunityInPeriod } = require('../dist/portal/opportunities');
  const admin = { id: 1, rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN', nombre: 'Yohan' };
  const currentMonth = opportunityCurrentMonth();
  const [yr, mo] = currentMonth.split('-').map(Number);
  const prevMonth = mo === 1 ? `${yr - 1}-12` : `${yr}-${String(mo - 1).padStart(2, '0')}`;
  const currentDate = `${currentMonth}-10`;
  const prevDate = `${prevMonth}-15`;
  const monthLabel = opportunityMonthLabel(currentMonth);

  assert.equal(isInvoicedOpportunityInPeriod({ fecha_facturacion: currentDate }, {}), true);
  assert.equal(isInvoicedOpportunityInPeriod({ fecha_facturacion: prevDate }, {}), false);
  assert.equal(isInvoicedOpportunityInPeriod({ fecha_facturacion: prevDate }, { periodo: 'todo' }), true);
  assert.equal(isInvoicedOpportunityInPeriod({ fecha_facturacion: prevDate }, { desde: `${prevMonth}-01`, hasta: `${prevMonth}-28` }), true);

  const opportunities = [
    { id: 10, asesor_id: 3, creada_por: 3, estado: 'ES', razon_social: 'Activa', valor_estimado: 5000000 },
    { id: 11, asesor_id: 3, creada_por: 3, estado: 'F', razon_social: 'Facturada mes actual', valor_estimado: 12000000, fecha_facturacion: currentDate },
    { id: 12, asesor_id: 3, creada_por: 3, estado: 'F', razon_social: 'Facturada mes anterior', valor_estimado: 8000000, fecha_facturacion: prevDate },
  ];

  // 1. Forecast pipeline por defecto muestra solo las facturadas del mes en curso
  const boardDefault = forecastPipeline(admin, { filters: {}, executives: [], opportunities }, 'tok');
  const stageF = boardDefault.match(/data-account-stage="F"[\s\S]*?<\/section>/)[0];
  assert.match(stageF, new RegExp(`Facturado · ${monthLabel}`));
  assert.match(stageF, /Facturada mes actual/);
  assert.doesNotMatch(stageF, /Facturada mes anterior/);
  assert.match(stageF, /data-stage-amount>\$12\.000\.000/);
  assert.match(stageF, /Ver historial facturado/);

  // 2. Si el mes actual empieza en cero, la columna F queda limpia lista para nuevas facturaciones
  const boardEmptyMonth = forecastPipeline(admin, { filters: {}, executives: [], opportunities: [opportunities[0], opportunities[2]] }, 'tok');
  const stageFEmpty = boardEmptyMonth.match(/data-account-stage="F"[\s\S]*?<\/section>/)[0];
  assert.match(stageFEmpty, /data-stage-count>0/);
  assert.match(stageFEmpty, /Sin facturadas este mes/);

  // 3. Tablero comercial por defecto aplica el corte mensual a Venta Forecast y Estado de oportunidades
  const dashDefault = commercialDashboard(admin, {
    filters: {}, accounts: [], executives: [], teamGoal: '100000000', teamErpSales: '15000000', opportunities,
  });
  const forecastCard = dashDefault.match(/<article class="co-card co-forecast">[\s\S]*?<\/article>/)[0];
  const statusCard = dashDefault.match(/<article class="co-card co-status">[\s\S]*?<\/article>/)[0];
  assert.match(forecastCard, /Venta Forecast<\/span><strong>.*?\$12\.000\.000.*?1 oportunidad facturada/);
  assert.match(forecastCard, /Diferencia de ventas<\/span><strong>.*?\$3\.000\.000/);
  assert.match(statusCard, /Facturado \(F\)<\/span><b>1<\/b>/);

  // 4. Al pedir Todo el historial (periodo: 'todo'), incluye también meses anteriores
  const dashAll = commercialDashboard(admin, {
    filters: { periodo: 'todo' }, accounts: [], executives: [], teamGoal: '100000000', teamErpSales: '15000000', opportunities,
  });
  const forecastAll = dashAll.match(/<article class="co-card co-forecast">[\s\S]*?<\/article>/)[0];
  const statusAll = dashAll.match(/<article class="co-card co-status">[\s\S]*?<\/article>/)[0];
  assert.match(forecastAll, /Venta Forecast<\/span><strong>.*?\$20\.000\.000.*?2 oportunidades facturadas/);
  assert.match(statusAll, /Facturado \(F\)<\/span><b>2<\/b>/);
});

test('el modal de crear oportunidad en Forecast incluye buscador de cuenta y alta rápida', async () => {
  const { forecastOpportunityDialog } = require('../dist/portal/forms');
  const admin = { id: 1, rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN', nombre: 'Yohan' };
  const store = {
    query: async (sql) => {
      if (sql.includes("rol='CLIENTE'")) return [{ id: 10, nombre: 'JONAN SAS', tax_id: '890400719-2' }];
      return [{ id: 3, nombre: 'Luis Montes' }];
    },
  };
  const html = await forecastOpportunityDialog(store, 'tok', admin);
  assert.match(html, /id="forecast-opportunity-dialog"/);
  assert.match(html, /action="\/app\/oportunidades\/forecast\/crear"/);
  assert.match(html, /id="opportunity-account-search"/);
  assert.match(html, /JONAN SAS · 890400719-2/);
  assert.match(html, /id="quick-account"/);
});
