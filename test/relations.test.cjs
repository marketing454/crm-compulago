const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sections } = require('../dist/portal/sections');
const { authenticatedPage, customerLink, records } = require('../dist/portal/portal.views');
const { modulePage } = require('../dist/portal/forms');

function setPlpHibernation(context, value) {
  const previous = process.env.PLP_HIBERNATION;
  process.env.PLP_HIBERNATION = value;
  context.after(() => {
    if (previous === undefined) delete process.env.PLP_HIBERNATION;
    else process.env.PLP_HIBERNATION = previous;
  });
}

test('sections aplica filtros relacionales respetando el alcance por rol', (context) => {
  setPlpHibernation(context, 'false');
  const admin = { id: 1, rol: 'ADMIN', nombre: 'Admin' };
  const adminClients = sections(admin, { agente: 7, nivel: 'ORO' }).clientes;
  assert.match(adminClients.sql, /agente_id=\?/);
  assert.match(adminClients.sql, /nivel=\?/);
  assert.deepEqual(adminClients.params, [7, 'ORO']);

  const adminApprovals = sections(admin, { agente: 7, cliente: 12 }).aprobaciones;
  assert.match(adminApprovals.sql, /WHERE s\.tipo_cambio='NIVEL'/);
  assert.deepEqual(adminApprovals.params, [12, 7]);

  const adminAudit = sections(admin, { usuario: 12 }).auditoria;
  assert.match(adminAudit.sql, /WHERE a\.user_id=\?/);
  assert.deepEqual(adminAudit.params, [12]);

  const support = { id: 7, rol: 'SOPORTE', nombre: 'Agente' };
  const supportClients = sections(support, { agente: 99, nivel: 'PLATA' }).clientes;
  assert.deepEqual(supportClients.params, [7, 'PLATA']);

  for (const user of [admin, support, { id: 12, rol: 'CLIENTE' }]) {
    assert.equal(Object.hasOwn(sections(user), 'compras'), false);
    assert.equal(Object.hasOwn(sections(user), 'historial'), false);
  }
});

test('customerLink separa acceso comercial del acceso a soporte en tickets', () => {
  const ticket = { usuario_id: 20, cliente: 'Acme SAS', asesor: 7 };
  assert.match(customerLink({ id: 1, rol: 'ADMIN' }, ticket), /href="\/clientes\/20"/);
  assert.match(customerLink({ id: 7, rol: 'SOPORTE' }, ticket), /href="\/clientes\/20"/);
  assert.equal(customerLink({ id: 8, rol: 'SOPORTE' }, ticket), 'Acme SAS');
  assert.match(customerLink({ id: 20, rol: 'CLIENTE' }, ticket), /href="\/clientes\/20"/);
  assert.equal(customerLink({ id: 21, rol: 'CLIENTE' }, ticket), 'Acme SAS');
});

test('records conecta entidades relacionadas y formatea aprobaciones de nivel', () => {
  const clientsHtml = records(
    'Clientes',
    [
      {
        _id: 10,
        _cliente: 10,
        _agente: 3,
        Agente: 'Laura',
        Cliente: 'Tecno',
        Nivel: 'ORO',
        Tickets: 2,
      },
    ],
    '',
    () => '',
    true,
    'clientes',
  );
  assert.match(clientsHtml, /href="\/clientes\/10"/);
  assert.match(clientsHtml, /href="\/portal\/clientes\?agente=3"/);
  assert.match(clientsHtml, /href="\/portal\/clientes\?nivel=ORO"/);
  assert.match(clientsHtml, /href="\/tickets\?cliente=10"/);

  const approvalsHtml = records(
    'Aprobaciones',
    [
      {
        _id: 5,
        _cliente: 10,
        _agente: 3,
        Cliente: 'Tecno',
        Solicitante: 'Laura',
        Anterior: '{"nivel":"PLATA"}',
        Nuevo: '{"nivel":"ORO"}',
        Estado: 'PENDIENTE',
      },
    ],
    '',
    () => '',
    true,
    'aprobaciones',
  );
  assert.match(approvalsHtml, /Nivel: PLATA/);
  assert.match(approvalsHtml, /Nivel: ORO/);
  assert.match(approvalsHtml, /href="\/portal\/clientes\?agente=3"/);

  const catalogHtml = records(
    'Beneficios VIP',
    [{ _id: 1, Beneficio: 'Soporte 24/7', Niveles: 'ORO,DIAMANTE' }],
    '',
    () => '',
    true,
    'catalogo',
  );
  assert.match(catalogHtml, /href="\/portal\/clientes\?nivel=ORO"/);
  assert.match(catalogHtml, /href="\/portal\/clientes\?nivel=DIAMANTE"/);
});

test('todos los módulos generan acciones de iconos rápidos, modal de confirmación y toast', async () => {
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin', pendientes: 0 };
  const pageHtml = authenticatedPage(
    'Clientes',
    admin,
    'tok',
    '<p>ok</p>',
    '/portal/clientes',
    { text: 'Cambios guardados correctamente.', tone: 'ok' },
  );
  assert.match(pageHtml, /id="detail-drawer"/);
  assert.match(pageHtml, /id="confirm-modal"/);
  assert.match(pageHtml, /id="toasts"/);
  assert.match(pageHtml, /Cambios guardados correctamente\./);

  const modules = [
    ['agentes', { _id: 3, _agente: 3, Agente: 'Soporte' }],
    ['departamentos', { _id: 1, _departamento: 1, Departamento: 'TI' }],
    ['registros', { _id: 4, Empresa: 'Beta', Estado: 'PENDIENTE' }],
    ['aprobaciones', { _id: 6, Cliente: 'Demo', Estado: 'PENDIENTE' }],
    ['catalogo', { _id: 7, Beneficio: 'VIP' }],
    ['noticias', { _id: 8, Título: 'Noticia' }],
    ['auditoria', { _id: 10, Evento: 'LOGIN' }],
  ];
  for (const [key, row] of modules) {
    const html = await modulePage({}, admin, key, key, [row], 'tok', {});
    assert.match(html, /class="row-item"/, `${key} debe tener filas clicables para el modal izquierdo`);
    assert.match(html, /class="drawer-tpl"/, `${key} debe incluir plantilla de detalle`);
    assert.match(html, /class="icon-btn/, `${key} debe tener iconos rápidos`);
    assert.match(html, /data-confirm=/, `${key} debe incluir modal de confirmación`);
    assert.match(html, /\?nuevo=1/, `${key} debe permitir crear`);
    assert.match(html, /\?editar=/, `${key} debe permitir editar`);
    assert.match(html, /value="eliminar"/, `${key} debe permitir eliminar`);
  }
});

test('perfil, recuperación de contraseña y exportación CSV están habilitados', async () => {
  const { validPassword } = require('../dist/portal/portal.store');
  const { forgotPasswordPage, loginPage, profile, resetPasswordPage } = require('../dist/portal/portal.views');

  assert.equal(validPassword('corta1'), false);
  assert.equal(validPassword('sinnumeros'), false);
  assert.equal(validPassword('12345678'), false);
  assert.equal(validPassword('ClaveSegura2026'), true);

  assert.match(loginPage('tok'), /href="\/olvide-clave"/);
  assert.match(loginPage('tok'), /href="\/public\/portal-select\.css"/);
  assert.match(loginPage('tok'), /src="\/public\/portal-select\.js"/);
  assert.match(forgotPasswordPage('tok'), /action="\/olvide-clave"/);
  assert.match(resetPasswordPage('tok', 'a'.repeat(64), true, '', 'a@b.co'), /name="nueva"/);
  assert.match(resetPasswordPage('tok', 'bad', false), /no es válido o ya expiró/);

  const prof = profile(
    { id: 1, nombre: 'Demo', email: 'a@b.co', telefono: '300', tax_id: '900', rol: 'CLIENTE' },
    'tok',
  );
  assert.match(prof, /name="telefono"/);
  assert.match(prof, /name="tax_id"/);
  assert.match(prof, /value="password"/);
  assert.match(prof, /name="actual"/);

  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin', pendientes: 0 };
  const opportunitiesHtml = await modulePage({}, admin, 'oportunidades', 'Oportunidades', [], 'tok', {});
  assert.match(opportunitiesHtml, /href="\/portal\/oportunidades\/exportar"/);
});

test('el registro comparte la portada del ingreso y ofrece los cuatro perfiles de equipo', () => {
  const { publicRegistration } = require('../dist/portal/forms');
  const html = publicRegistration('tok', false);
  assert.match(html, /class="signin"[\s\S]*?crm-equipo-comercial\.webp[\s\S]*?action="\/registro"/);
  assert.deepEqual([...html.matchAll(/<option value="[^"]+">([^<]+)<\/option>/g)].map((match) => match[1]), [
    'Jefe',
    'Coordinador/Líder Corporativo',
    'Ejecutivo Corporativo',
    'Ejecutivo B2B Store',
  ]);
});

test('Cuentas muestra solo las columnas comerciales y el borrado depende de una selección', async () => {
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin' };
  const accounts = [
    { _id: 4, _cliente: 4, _agente: 9, NIT: '900123456', Cuenta: 'Demo', Empresa: 'Demo S.A.S.', 'Estado de cuenta': 'NUEVO', Tipo: 'PyME', Segmento: 'SALUD', Agente: 'Ana' },
    { _id: 5, _cliente: 5, _agente: null, NIT: '900654321', Cuenta: 'SinExec', Empresa: 'SinExec S.A.S.', 'Estado de cuenta': 'APERTURA', Tipo: 'ESI', Segmento: 'INDUSTRIA', Agente: null },
  ];
  const html = await modulePage({}, admin, 'clientes', 'Cuentas', accounts, 'tok', {}, 'cuenta=Demo');
  const header = html.match(/<thead><tr>(.*?)<\/tr><\/thead>/s)[1];
  assert.deepEqual([...header.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(([, label]) => label), [
    'NIT', 'Razón social / Nombre', 'Estado', 'Ejecutivo', 'Tipo', 'Segmento',
  ]);
  assert.match(html, /href="\/portal\/clientes\?agente=9">Ana<\/a>/);
  assert.match(html, /Sin asignar/);
  assert.match(html, /href="\/clientes\/4">.*Demo S\.A\.S\./);
  assert.match(html, /id="accounts-delete" method="post" action="\/portal\/clientes\?cuenta=Demo"/);
  assert.match(html, /name="action" value="borrar_seleccion" hidden data-accounts-delete/);
  assert.match(html, /form="accounts-delete" name="cuentas" value="4"/);
  assert.match(html, /name="cuenta" value="Demo"/);
  assert.doesNotMatch(html, /Exportar CSV|Buscar en la tabla|value="eliminar"/);

  for (const perfil_corporativo of ['JEFE', 'LIDER_CORPORATIVO']) {
    const leaderHtml = await modulePage({}, { id: 6, rol: 'SOPORTE', perfil_corporativo, nombre: 'Líder' }, 'clientes', 'Cuentas', accounts, 'tok', {});
    const leaderHead = leaderHtml.match(/<thead><tr>(.*?)<\/tr><\/thead>/s)[1];
    assert.deepEqual([...leaderHead.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(([, label]) => label), [
      'NIT', 'Razón social / Nombre', 'Estado', 'Ejecutivo', 'Tipo', 'Segmento',
    ]);
  }

  for (const perfil_corporativo of ['EJECUTIVO_CORP', 'EJECUTIVO_B2B_STORE', null]) {
    const execHtml = await modulePage({}, { id: 3, rol: 'SOPORTE', perfil_corporativo, nombre: 'Exec' }, 'clientes', 'Mis cuentas', accounts, 'tok', {});
    const execHead = execHtml.match(/<thead><tr>(.*?)<\/tr><\/thead>/s)[1];
    assert.deepEqual([...execHead.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(([, label]) => label), [
      'NIT', 'Razón social / Nombre', 'Estado', 'Tipo', 'Segmento',
    ]);
  }
  const support = await modulePage({}, { id: 3, rol: 'SOPORTE' }, 'clientes', 'Mis cuentas', accounts, 'tok', {});
  assert.doesNotMatch(support, /data-accounts-delete|data-select-account/);
});

test('el sidebar agrupa los pipelines plegables y ubica Configuración junto al cierre de sesión', async () => {
  const { moduleGroups } = require('../dist/portal/sections');
  const { accountPipeline, comingSoonPage } = require('../dist/portal/portal.views');
  assert.deepEqual(
    moduleGroups.map((g) => g.label),
    ['Dashboard', 'Metas comerciales', 'Cuentas', 'Oportunidades', 'Calendario', 'Informes', 'PLP', 'Usuarios', 'Permisos por perfil', 'Configuración'],
  );
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin', pendientes: 0 };
  const cuentasHtml = authenticatedPage('Cuentas', admin, 'tok', '<p>ok</p>', '/portal/clientes');
  assert.doesNotMatch(cuentasHtml, /Prospectos|Historial de cuentas|\/portal\/leads|\/app\/cuentas\/historial|aria-label="Accesos de Cuentas"/);
  assert.equal(Object.hasOwn(sections(admin), 'leads'), false);
  const nav = cuentasHtml.match(/<nav class="crm-navigation"[^>]*>([\s\S]+?)<\/nav>/)[1];
  assert.deepEqual(
    [...nav.matchAll(/<a [^>]*aria-label="([^"]+)"/g)].map((match) => match[1]),
    ['Dashboard', 'Metas comerciales', 'Cuentas', 'Estado (Pipeline)', 'Oportunidades', 'Forecast (Pipeline)', 'B2B Store', 'Calendario', 'Informes', 'PLP', 'Usuarios', 'Permisos por perfil'],
  );
  assert.match(nav, /data-tip="Cuentas" aria-current="page"/);
  assert.match(nav, /aria-expanded="true" aria-controls="sidebar-cuentas"/);
  assert.match(nav, /id="sidebar-cuentas"><li><a [^>]*href="\/app\/cuentas\/estado"/);
  assert.match(nav, /aria-expanded="false" aria-controls="sidebar-oportunidades"/);
  assert.match(nav, /id="sidebar-oportunidades" hidden><li><a [^>]*href="\/app\/oportunidades\/forecast"/);
  assert.match(cuentasHtml, /class="crm-sidebar-foot">\s*<a [^>]*href="\/perfil"[^>]*aria-label="Configuración"[\s\S]*?<form method="post" action="\/logout">/);
  const pipelineHtml = authenticatedPage('Estado', admin, 'tok', accountPipeline([
    { _id: 1, Cuenta: 'Cuenta de apertura', 'Estado de cuenta': 'APERTURA', Valor: 125000, Fuente: 'Referido', Tipo: 'PyME', Agente: 'Ana' },
    { _id: 4, Cuenta: 'Cuenta sin estado' },
  ], true, 'tok'), '/app/cuentas/estado');
  assert.match(pipelineHtml, /aria-expanded="true" aria-controls="sidebar-cuentas"/);
  assert.match(pipelineHtml, /data-tip="Estado \(Pipeline\)" aria-current="page"/);
  assert.match(pipelineHtml, /<h2[^>]*>Apertura<\/h2>[\s\S]*?href="\/clientes\/1"[^>]*>Cuenta de apertura/);
  assert.match(pipelineHtml, /<h2[^>]*>Sin estado actual<\/h2>[\s\S]*?href="\/clientes\/4"[^>]*>Cuenta sin estado/);
  assert.doesNotMatch(pipelineHtml, /data-stage-amount|Valor abierto|Referido/);
  assert.match(pipelineHtml, /data-card-field="type"[^>]*>PyME/);
  assert.match(pipelineHtml, /data-card-field="nit"[^>]*>[^<]*<\/dd><\/div>\s*<div><dt>Asesor<\/dt><dd data-card-field="owner"[^>]*>Ana<\/dd><\/div>\s*<\/dl>\s*<details class="pipeline-card-details">/);
  assert.match(pipelineHtml, /data-card-field="owner"[^>]*>Sin asignar<\/dd>/);
  assert.match(pipelineHtml, /data-pipeline-search placeholder="Buscar cuenta o NIT"/);
  assert.match(pipelineHtml, /data-filter-stage="APERTURA"/);
  assert.match(pipelineHtml, /data-pipeline-summary[^>]*>2 cuentas en 7 etapas/);
  assert.deepEqual([...pipelineHtml.matchAll(/data-account-stage="([^"]*)"/g)].map((match) => match[1]),
    ['NUEVO', 'APERTURA', 'REACTIVACIÓN', 'RECORDACIÓN', 'SEGUIMIENTO', '', 'FORECAST']);
  assert.match(pipelineHtml, /data-filter-stage="FORECAST"/);
  assert.match(pipelineHtml, /href="\/portal\/clientes\?tipo_cuenta=FORECAST"/);
  assert.match(pipelineHtml, /<option value="FORECAST">Forecast<\/option>/);
  assert.match(accountPipeline([]), /<h2[^>]*>Forecast<\/h2>[\s\S]*?Sin cuentas/);
  assert.match(accountPipeline([]), /data-pipeline-summary[^>]*>0 cuentas en 6 etapas/);
  assert.doesNotMatch(pipelineHtml, /data-pipeline-tip="Ver (oportunidades|tickets)"/);
  assert.match(pipelineHtml, /data-pipeline-tip="Ver contactos"/);
  assert.match(pipelineHtml, /<summary class="pipeline-action" aria-label="Mover cuenta" data-pipeline-tip="Mover cuenta"><svg[^>]*data-icon="ArrowLeftRight"/);
  assert.match(pipelineHtml, /<\/details>\s*<div class="pipeline-card-actions pipeline-account-actions"/);
  assert.match(pipelineHtml, /data-create-opportunity="1"[^>]*aria-controls="quick-opportunity"/);
  assert.match(pipelineHtml, /data-account-move method="post" action="\/app\/cuentas\/estado\/mover"/);
  const opening = pipelineHtml.match(/<dialog id="account-opening"[\s\S]*?<\/dialog>/)[0];
  assert.match(opening, /name="contacto_nombre" required/);
  assert.match(opening, /name="contacto_telefono" type="tel" required/);
  assert.match(opening, /name="contacto_cargo" required/);
  assert.match(opening, /name="contacto_correo" type="email" maxlength/);
  assert.doesNotMatch(opening, /name="contacto_correo"[^>]*required/);
  assert.doesNotMatch(accountPipeline([{ _id: 1, Cuenta: 'Consulta' }]), /data-pipeline-editable|data-account-move|data-open-quick-account/);

  const usuariosHtml = authenticatedPage('Usuarios', admin, 'tok', '<p>ok</p>', '/portal/usuarios');
  assert.match(usuariosHtml, /data-tip="Usuarios" aria-current="page"/);
  assert.match(usuariosHtml, /Administradores/);
  assert.match(usuariosHtml, /Agentes/);

  const usersModule = await modulePage(
    {},
    admin,
    'usuarios',
    'Usuarios',
    [{ _id: 2, Usuario: 'Admin', Rol: 'ADMIN' }, { _id: 3, _agente: 3, _perfil: 'EJECUTIVO_CORP', Usuario: 'Asesor', Rol: 'SOPORTE' }],
    'tok',
    {},
  );
  assert.match(usersModule, /Crear usuario/);
  assert.match(usersModule, /SuperAdmin/);
  assert.match(usersModule, /Ejecutivo Corporativo/);

  const calendar = moduleGroups.find((g) => g.key === 'calendario');
  const soon = comingSoonPage(calendar, calendar.items[0]);
  assert.match(soon, /Próximamente/);
  assert.match(soon, /Agenda comercial/);
});

test('Oportunidades muestra las columnas OPT, el formulario y las acciones del registro', async () => {
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin', pendientes: 0 };
  const support = { id: 3, rol: 'SOPORTE', nombre: 'Asesor', pendientes: 0 };
  const navHtml = authenticatedPage('Reporte de oportunidades', support, 'tok', '<p>ok</p>', '/portal/oportunidades');
  assert.match(navHtml, /data-tip="Oportunidades" aria-current="page"/);
  assert.match(navHtml, /aria-expanded="true" aria-controls="sidebar-oportunidades"/);
  assert.match(navHtml, /id="sidebar-oportunidades"><li><a [^>]*href="\/app\/oportunidades\/forecast"/);
  assert.match(navHtml, /aria-expanded="false" aria-controls="sidebar-cuentas"/);
  assert.doesNotMatch(navHtml, /data-tip="Usuarios"/);
  assert.match(navHtml, /Nueva oportunidad/);

  const tableHtml = await modulePage(
    {},
    admin,
    'oportunidades',
    'Oportunidades',
    [
      {
        _id: 1,
        _agente: 3,
        _dias: 31,
        ID: 1,
        'Fecha estimada de cierre': '2026-12-30',
        'Fecha de creación': '01/12/2026',
        Cuenta: 'Industrias Demo SAS',
        NIT: '900123456',
        Soluciones: 'Computadores, Software',
        Valor: 12500000,
        Ejecutivo: 'Zuny Viña',
        Estado: 'CO',
        Descripción: 'Renovación de 20 portátiles',
      },
      { _id: 2, ID: 2, Cuenta: 'Cuenta sin asesor', Ejecutivo: null },
    ],
    'tok',
    {},
  );
  assert.match(tableHtml, /href="\/portal\/oportunidades\/exportar"/);
  assert.match(tableHtml, /Industrias Demo SAS/);
  assert.match(tableHtml, /class="row-item"/);
  assert.match(tableHtml, /class="icon-btn/);
  assert.match(tableHtml, /Nueva oportunidad/);
  assert.match(tableHtml, /CO — Con orden de compra/);
  assert.match(tableHtml, /probability-baja[^>]*>Baja/);
  assert.match(tableHtml, /data-open-record/);
  assert.deepEqual([...tableHtml.matchAll(/<th scope="col">([^<]+)/g)].map((match) => match[1]),
    ['ID', 'NIT', 'Cuenta', 'Valor', 'Ejecutivo', 'Fecha de creación', 'Estado', 'Probabilidad']);
  assert.match(tableHtml, /<td><a href="\/portal\/oportunidades\?agente=3">Zuny Viña<\/a><\/td>/);
  assert.match(tableHtml, /<td>Sin asignar<\/td>/);

  const formHtml = await modulePage(
    { query: async (sql, values) => {
      assert.match(sql, /AND agente_id=\?/);
      assert.deepEqual(values, [3]);
      return [{ id: 4, nombre: 'Industrias Demo SAS', tax_id: '900123456' }];
    } },
    support,
    'oportunidades',
    'Oportunidades',
    [],
    'tok',
    { nuevo: '1', cliente: '4' },
  );
  for (const field of [
    'name="cliente_id" required',
    'data-nit="900123456" selected',
    'placeholder="Buscar por NIT o razón social"',
    'name="solucion_0"',
    'name="solucion_9"',
    'name="valor_estimado"',
    'name="descripcion"',
    'name="fecha_cierre"',
    'name="estado"',
    'name="orden_compra"',
    'name="fecha_facturacion"',
    'name="numero_factura"',
  ]) {
    assert.ok(formHtml.includes(field), `Falta campo ${field}`);
  }
  assert.doesNotMatch(formHtml, /name="solucion_10"|name="probabilidad"|name="nit_cc"/);
  assert.match(formHtml, /<legend>Línea de solución \*<\/legend>[\s\S]*?name="solucion_9"[\s\S]*?name="valor_estimado"/);
  assert.doesNotMatch(formHtml, /selección múltiple/);
  assert.doesNotMatch(formHtml, /data-open-quick-account|id="quick-account"/);
  assert.deepEqual(
    [...formHtml.matchAll(/<section class="account-create-section" aria-labelledby="([^"]+)">\s*<h2 id="\1"><span><svg[^>]*data-icon="([^"]+)"/g)]
      .map(([, id, symbol]) => [id, symbol]),
    [
      ['opportunity-identification', 'Building2'],
      ['opportunity-information', 'Target'],
      ['opportunity-status', 'SlidersHorizontal'],
    ],
  );
  assert.match(formHtml, /<details class="account-create-section opportunity-billing" aria-labelledby="opportunity-billing">\s*<summary><h2 id="opportunity-billing"><span><svg[^>]*data-icon="ReceiptText"/);
  const { pipelineOpportunityDialog, publicOpportunityPage } = require('../dist/portal/forms');
  const solutions = ['COMPUTO', 'IMPRESION', 'SERVER Y ALMACENAMIENTO', 'LICENCIAMIENTO', 'PROTECCION Y SEGURIDAD',
    'IMAGEN Y VIDEO', 'RESPALDO ENERGETICO', 'SERVICIOS E IMPLEMENTACION', 'CONECTIVIDAD', 'OTROS'];
  for (const html of [formHtml, pipelineOpportunityDialog('tok')]) {
    assert.deepEqual([...html.matchAll(/class="line-chip task-checkbox-label"><span class="task-checkbox"><input type="checkbox" name="solucion_\d+" value="([^"]+)"/g)]
      .map(([, value]) => value), solutions);
    assert.match(html, /Fecha estimada de cierre \(opcional\)/);
    assert.match(html, /name="fecha_cierre" value="" min="[0-9-]+" data-min-today>/);
    assert.doesNotMatch(html, /name="fecha_cierre"[^>]*required/);
  }
  const publicReport = publicOpportunityPage('tok');
  assert.equal([...publicReport.matchAll(/name="linea_\d+"/g)].length, solutions.length);
  assert.match(publicReport, /name="fecha_cierre" value="" min="[0-9-]+" data-min-today>/);
});

test('editar una oportunidad marca las líneas históricas equivalentes y conserva las demás', async () => {
  const store = { query: async (sql) => sql.includes('FROM oportunidades') ? [{
    cliente_id: 1, estado: 'ES', lineas_solucion: 'Server, Licencia específica, COMPUTO, CCTV / Seguridad modular, CONECTIVIDAD',
  }] : [{ id: 1, nombre: 'Cuenta' }] };
  const html = await modulePage(store, { id: 2, rol: 'ADMIN' }, 'oportunidades', 'Oportunidades', [{ _id: 1 }], 'tok', { editar: '1' });
  assert.deepEqual([...html.matchAll(/name="solucion_\d+" value="([^"]+)" checked/g)].map(([, value]) => value),
    ['COMPUTO', 'SERVER Y ALMACENAMIENTO', 'PROTECCION Y SEGURIDAD', 'CONECTIVIDAD']);
  assert.match(html, /Soluciones del reporte original: Licencia específica/);
});

test('el alta rápida de Oportunidades y del embudo comparten los campos del formulario de Cuentas', async () => {
  const { pipelineAccountDialogs } = require('../dist/portal/forms');
  const { accountPipeline } = require('../dist/portal/portal.views');
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin' };
  const store = { query: async () => [] };
  const opportunityHtml = await modulePage(store, admin, 'oportunidades', 'Oportunidades', [], 'tok', { nuevo: '1' });
  const accountHtml = await modulePage(store, admin, 'clientes', 'Cuentas', [], 'tok', { nuevo: '1' });
  const pipelineHtml = accountPipeline([], true, 'tok', admin) + await pipelineAccountDialogs(store, 'tok', admin);
  const [pipelineDialog] = pipelineHtml.match(/<dialog id="quick-account"[\s\S]*?<\/dialog>/);
  assert.match(pipelineHtml, /class="pipeline-tool pipeline-create-account" data-open-quick-account\s+aria-haspopup="dialog" aria-controls="quick-account">[\s\S]*?Crear cuenta<\/button>/);
  assert.match(pipelineDialog, /action="\/portal\/clientes\/alta-rapida"/);
  assert.match(pipelineDialog, /<button type="submit">Crear cuenta<\/button>/);
  const ids = [...pipelineHtml.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  assert.equal(ids.length, new Set(ids).size);
  assert.match(opportunityHtml, /data-open-quick-account[^>]*aria-haspopup="dialog"[^>]*>[\s\S]*?data-icon="UserPlus"/);
  const [dialog] = opportunityHtml.match(/<dialog id="quick-account"[\s\S]*?<\/dialog>/);
  assert.match(dialog, /action="\/portal\/clientes\/alta-rapida"/);
  assert.match(dialog, /Crear y asociar/);
  assert.deepEqual([...pipelineDialog.matchAll(/name="([^"]+)"/g)].map((match) => match[1]),
    [...dialog.matchAll(/name="([^"]+)"/g)].map((match) => match[1]));
  assert.deepEqual([...dialog.matchAll(/name="([^"]+)"/g)].map((match) => match[1]),
    [...accountHtml.matchAll(/name="([^"]+)"/g)].map((match) => match[1]).filter((name) => name !== 'action'));
});

test('la probabilidad de OPT usa los límites inclusivos de días desde la creación', () => {
  const { opportunityProbability } = require('../dist/portal/opportunities');
  assert.deepEqual([0, 15, 16, 30, 31, 60, 61].map((days) => opportunityProbability(days).label),
    ['Alta', 'Alta', 'Media', 'Media', 'Baja', 'Baja', 'Perdida']);
  assert.equal(opportunityProbability(null), null);
});

test('el guardado crea cuentas con contacto vacío o parcial y valida los datos que se incluyen', async () => {
  const { operate } = require('../dist/portal/operations');
  const writes = [];
  const db = {
    execute: async (sql, values) => {
      writes.push({ sql, values });
      return [{ insertId: 42 }];
    },
  };
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin' };
  const form = {
    action: 'guardar', tax_id: '900123456', nombre_empresa: 'Cuenta de prueba',
    tipo_cuenta: 'NUEVO', tipo_empresa: 'PyME', segmento_vertical: 'INDUSTRIA',
  };
  const save = (contact) => operate(db, admin, 'clientes', { ...form, ...contact }, '127.0.0.1');
  await save({});
  assert.match(writes[0].sql, /INSERT INTO usuarios.*nombre_empresa,tax_id/);
  assert.equal(writes.some(({ sql }) => sql.includes('INSERT INTO cuenta_contactos')), false);

  writes.length = 0;
  await save({ contacto_correo: '  ventas@ejemplo.com  ' });
  const contact = writes.find(({ sql }) => sql.includes('INSERT INTO cuenta_contactos'));
  assert.deepEqual(contact?.values, [42, '', null, 'ventas@ejemplo.com', null]);

  writes.length = 0;
  await assert.rejects(save({ contacto_telefono: 'abc' }), /Ingresa un teléfono válido/);
  await assert.rejects(save({ contacto_correo: 'ventas' }), /Ingresa un correo válido/);
  assert.equal(writes.length, 0);
});

test('el alta de cuentas exige identificación, razón social y clasificación y deja el contacto opcional', async () => {
  const { customerPage } = require('../dist/portal/portal.views');
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin', pendientes: 0 };
  const formHtml = await modulePage(
    { query: async () => [] },
    admin,
    'clientes',
    'Cuentas',
    [],
    'tok',
    { nuevo: '1' },
  );
  for (const field of [
    'name="nombre_empresa"',
    'name="tax_id"',
    'name="tipo_empresa"',
    'name="segmento_vertical"',
    'name="tipo_cuenta"',
    'name="asignado"',
    'name="nombre_empresa" value="" required',
    'name="tax_id" value="" required',
    'name="tax_id_dv" value="" aria-label="Dígito de verificación"',
    'name="tipo_cuenta" required',
    'name="tipo_empresa" required',
    'name="segmento_vertical" required',
    'Consultar ID / NIT',
    'SoHo',
    'PyME',
    'TPyME',
    'ESI',
    'Especialistas',
    'EDUCACIÓN',
    'POS &amp; ROOM',
    'REACTIVACIÓN',
    'RECORDACIÓN',
    'POS And Rooms',
    'COMERCIO',
    'FINANCIERO',
    'CONSTRUCCIÓN',
    'PORTUARIO',
    'Otros',
  ]) {
    assert.ok(formHtml.includes(field), `Falta ${field} en formulario de Cuentas`);
  }
  for (const field of ['contacto_nombre', 'contacto_telefono', 'contacto_correo']) {
    const contactInput = formHtml.match(new RegExp(`<input[^>]*name="${field}"[^>]*>`))?.[0];
    assert.ok(contactInput, `Falta el campo ${field}`);
    assert.doesNotMatch(contactInput, /\brequired\b/);
  }
  assert.match(formHtml, /<option value="FORECAST">FORECAST<\/option>/);
  assert.match(formHtml, /account-create-classification[\s\S]*?<label>Propietario \(Asesor\)<select name="asignado"/);
  assert.doesNotMatch(formHtml, /Opciones de cuenta|name="(?:fuente_contacto|etiquetas|email|password|beneficio_\d+)"/);

  const detailHtml = customerPage(
    admin,
    {
      id: 1,
      nombre: 'COLETTA & FAZZI S.A.S.',
      nombre_empresa: 'COLETTA & FAZZI S.A.S.',
      tax_id: '9005502191',
      tipo_empresa: 'PyME',
      segmento_vertical: 'INDUSTRIA',
      tipo_cuenta: 'SEGUIMIENTO',
      fuente_contacto: 'Nueva cuenta (empresa)',
      etiquetas: 'VIP, Corporativo',
      email: 'info@coletta.co',
      telefono: '3001234567',
      nivel: 'ORO',
    },
    [],
    [],
    [{ id: 10, nombre: 'Natalia David', cargo: 'COMPRAS', telefono: '300111', correo: 'nat@coletta.co' }],
    [],
    'tok',
  );
  assert.match(detailHtml, /acct-avatar/);
  assert.match(detailHtml, /Detalles de la cuenta/);
  assert.match(detailHtml, /Contactos asociados \(1\)/);
  assert.match(detailHtml, /Estado de cuenta/);
  assert.match(detailHtml, /Natalia David/);
  assert.match(detailHtml, /action="\/clientes\/1\/contactos"/);
  assert.doesNotMatch(detailHtml, /Últimas compras|Historial de ventas|\/portal\/compras|\/portal\/historial|Registrar compra/);
});

test('al reactivar PLP conserva tickets, fidelización y noticias sin la gestión de ventas', (context) => {
  setPlpHibernation(context, 'false');
  const { dashboard } = require('../dist/portal/portal.views');
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin' };
  const html = authenticatedPage('Resumen PLP', admin, 'tok', dashboard(admin, [], { levels: [], agents: 0 }), '/plp');
  assert.match(html, /Tickets recientes/);
  assert.match(html, /Beneficios VIP/);
  assert.match(html, /Noticias/);
  assert.doesNotMatch(html, /\/portal\/(?:compras|historial)|Registrar compra|Ventas mensuales|Ventas del semestre|Historial de ventas/);
});

test('PLP en hibernación muestra el acceso de bloqueo solo al administrador', (context) => {
  setPlpHibernation(context, 'true');
  const { plpHibernationPage } = require('../dist/portal/portal.views');
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin' };
  const support = { id: 7, rol: 'SOPORTE', nombre: 'Soporte' };
  const client = { id: 9, rol: 'CLIENTE', nombre: 'Cliente' };
  const adminHtml = authenticatedPage('PLP en hibernación', admin, 'tok', plpHibernationPage(), '/plp');
  assert.match(adminHtml, /data-tip="PLP" aria-current="page"/);
  assert.match(adminHtml, /id="plp-hibernation-title">PLP en hibernación/);
  assert.doesNotMatch(adminHtml, /Accesos de PLP|\/portal\/(?:aprobaciones|catalogo|noticias)|href="\/beneficios"/);
  for (const user of [support, client]) {
    const html = authenticatedPage('Perfil', user, 'tok', '<p>Perfil</p>', '/perfil');
    assert.doesNotMatch(html, /href="\/plp"|PLP en hibernación/);
    assert.match(html, /href="\/tickets"/);
  }
  const modules = sections(admin, { nivel: 'PLATA' });
  assert.ok(modules.clientes && modules.oportunidades);
  assert.doesNotMatch(modules.clientes.sql, /nivel[= ]/);
  for (const key of ['catalogo', 'noticias', 'aprobaciones']) assert.equal(modules[key], undefined);
});

test('tablero comercial ejecutivo renderiza KPIs, pipeline, desempeño por ejecutivo y desglose', () => {
  const { commercialDashboard } = require('../dist/portal/portal.views');
  const admin = { id: 2, rol: 'ADMIN', nombre: 'Admin' };
  const html = commercialDashboard(admin, {
    filters: {},
    opportunities: [
      {
        id: 1,
        cliente_id: 1,
        asesor_id: 3,
        razon_social: 'Ips Cmt',
        asesor: 'Carlos Montes',
        categoria: 'SALUD',
        valor_estimado: 20000000,
        estado: 'COTIZADA',
        probabilidad: 'ALTA',
        fecha_creacion: '12/12/2026',
        dias: 2,
        fecha_cierre: '2026-12-30',
        lineas_solucion: 'COMPUTO, LICENCIAMIENTO',
      },
      {
        id: 2,
        cliente_id: 1,
        asesor_id: 3,
        razon_social: 'Medihelp',
        asesor: 'Carlos Montes',
        categoria: 'SALUD',
        valor_estimado: 3930000,
        estado: 'GANADA',
        probabilidad: 'ALTA',
        fecha_creacion: '10/12/2026',
        dias: 4,
        fecha_cierre: '2026-12-10',
        lineas_solucion: 'COMPUTO',
      },
    ],
    accounts: [{ id: 1, agente_id: 3, segmento_vertical: 'SALUD', tipo_cuenta: 'APERTURA' }],
    executives: [{ id: 3, nombre: 'Carlos Montes', rol: 'SOPORTE' }],
  });
  assert.match(html, /Valor de forecast/);
  assert.match(html, /Estado de oportunidades/);
  assert.match(html, /Pipeline de oportunidades/);
  assert.match(html, /Avance de las cuentas/);
  assert.match(html, /Desempeño por ejecutivo/);
  assert.match(html, /Desglose de oportunidades en forecast/);
  assert.match(html, /Carlos Montes/);
});
test('los NIT con DV separado conservan la misma clave que el formato con guion', () => {
  const { accountDocument } = require('../dist/portal/accounts');
  const expected = { key: '900123456', verificationDigit: '0', formatted: '900123456-0' };
  assert.deepEqual(accountDocument('900.123.456', '0'), expected);
  assert.deepEqual(accountDocument('900.123.456–0'), expected);
  assert.deepEqual(accountDocument('900123456-0', ''), expected);
  assert.deepEqual(accountDocument('00018276', ''), { key: '00018276', verificationDigit: '', formatted: '00018276' });
  assert.equal(accountDocument('900123456', '12'), undefined);
  assert.equal(accountDocument('900123456-0', '1'), undefined);
  assert.equal(accountDocument('000', '0'), undefined);
});
test('el valor de una oportunidad admite miles y centavos sin cambiar el importe', () => {
  const { parseOpportunityAmount, formatOpportunityAmount, opportunityToday } = require('../dist/portal/opportunities');
  assert.equal(parseOpportunityAmount('15.000.000,50'), '15000000.50');
  assert.equal(parseOpportunityAmount('15000000.50'), '15000000.50');
  assert.equal(parseOpportunityAmount('15.000'), '15000');
  assert.equal(parseOpportunityAmount('15,50'), '15.50');
  assert.equal(parseOpportunityAmount('9.999.999.999.999,99'), '9999999999999.99');
  assert.equal(parseOpportunityAmount('10.000.000.000.000'), undefined);
  assert.equal(parseOpportunityAmount('15,000'), undefined);
  assert.equal(parseOpportunityAmount('15.00.000'), undefined);
  assert.equal(formatOpportunityAmount('15000000.50'), '15.000.000,50');
  assert.equal(opportunityToday(new Date('2026-12-23T02:00:00Z')), '2026-12-22');
});
