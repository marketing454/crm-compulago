const assert = require('node:assert/strict');
const { test } = require('node:test');
const { commercialGoalForm, profilePermissionForm } = require('../dist/portal/forms');
const { canVisitModulePath, profileModuleKeys } = require('../dist/portal/module-access');
const { operate } = require('../dist/portal/operations');
const { PortalStore } = require('../dist/portal/portal.store');
const { accountPipeline, authenticatedPage, commercialDashboard } = require('../dist/portal/portal.views');
const { visibleModuleGroups } = require('../dist/portal/sections');

const admin = { id: 1, rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN', nombre: 'Admin' };
const executive = (hidden) => ({
  id: 2, rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP', nombre: 'Ejecutiva', secciones_ocultas: hidden,
});

test('la administración de perfiles se reserva al SuperAdmin y permite revisar todos los permisos del equipo', () => {
  assert.equal(canVisitModulePath(admin, '/permisos-perfil'), true);
  const html = profilePermissionForm('test', 'JEFE', ['cuentas.estado']);
  assert.equal([...html.matchAll(/name="visible"/g)].length, profileModuleKeys.length);
  assert.match(html, /value="cuentas.listado" checked/);
  assert.doesNotMatch(html, /value="cuentas.estado" checked|perfil=SUPERADMIN/);
  const user = executive([]);
  assert.equal(canVisitModulePath(user, '/permisos-perfil?perfil=JEFE'), false);
  assert.doesNotMatch(authenticatedPage('Dashboard', user, 'test', '', '/dashboard'), /href="\/permisos-perfil/);
  assert.match(authenticatedPage('Dashboard', admin, 'test', '', '/dashboard'), /href="\/permisos-perfil/);
});

test('la visibilidad filtra módulos y submenús y cubre las rutas de lectura y guardado', () => {
  const user = executive(['cuentas.listado', 'oportunidades', 'calendario.agenda', 'soporte.tickets', 'configuracion']);
  for (const href of ['/portal/clientes', '/portal/%63lientes/exportar', '/app/oportunidades/forecast/mover',
    '/app/oportunidades/b2b-store', '/app/oportunidades/b2b-store/tomar', '/portal/oportunidades?editar=2',
    '/app/cuentas/estado/oportunidades', '/app/calendario', '/tickets/nuevo', '/perfil']) {
    assert.equal(canVisitModulePath(user, href), false, href);
  }
  for (const href of ['/app/cuentas/estado', '/clientes/3', '/portal/clientes/alta-rapida',
    '/app/calendario/actividades', '/tickets/plantillas']) {
    assert.equal(canVisitModulePath(user, href), true, href);
  }
  const modules = visibleModuleGroups(user);
  assert.equal(modules.find(({ key }) => key === 'cuentas').href, '/app/cuentas/estado');
  assert.equal(modules.find(({ key }) => key === 'calendario').href, '/app/calendario/actividades');
  assert.equal(modules.some(({ key }) => key === 'oportunidades'), false);
  const board = accountPipeline([{ _id: 3, _autor: user.id, Cuenta: 'Prueba' }], false, 'test', user);
  assert.match(board, /data-open-quick-account/);
  assert.doesNotMatch(board, /href="\/(portal\/(clientes|oportunidades)|tickets)/);
  const layout = authenticatedPage('Estado', user, 'test', board, '/app/cuentas/estado');
  assert.doesNotMatch(layout, /href="\/(perfil|portal\/oportunidades|app\/calendario")/);
  const allHidden = executive(profileModuleKeys);
  assert.equal(visibleModuleGroups(allHidden).length, 0);
  assert.doesNotThrow(() => authenticatedPage('Inicio', allHidden, 'test', '', '/inicio'));
  assert.equal(canVisitModulePath(executive(['cuentas']), '/tickets'), true);
  assert.equal(canVisitModulePath(executive(['cuentas']), '/tickets/nuevo'), false);
  assert.equal(canVisitModulePath(executive(['oportunidades.b2b']), '/app/oportunidades/b2b-store/tomar'), false);
  assert.equal(canVisitModulePath(executive([]), '/app/oportunidades/b2b-store/tomar'), true);
  assert.equal(canVisitModulePath({ rol: 'CLIENTE' }, '/app/oportunidades/b2b-store'), false);
});

test('el tablero omite datos y paneles comerciales de un módulo deshabilitado', async () => {
  const user = executive(['oportunidades']);
  const store = Object.create(PortalStore.prototype);
  const queries = [];
  store.query = async (sql) => { queries.push(sql); return []; };
  const data = await store.commercialSummary(user);
  const html = commercialDashboard(user, data);
  assert.equal(queries.some((sql) => sql.includes('FROM oportunidades')), false);
  assert.match(html, /Avance de las cuentas/);
  assert.doesNotMatch(html, /Valor de forecast|Siguiente acción|href="\/portal\/oportunidades/);
});

test('el registro rechaza las solicitudes de SuperAdmin sin guardar datos', async () => {
  const db = { execute: async () => assert.fail('No se debe consultar ni guardar una solicitud privilegiada') };
  const form = { action: 'solicitar', rol: 'SUPERADMIN', email: 'prueba@ejemplo.test' };
  await assert.rejects(operate(db, { id: 0, rol: 'PUBLICO' }, 'registros', form, '127.0.0.1'), /perfil válido/);
  await assert.rejects(operate(db, executive([]), 'registros', form, '127.0.0.1'), /perfil válido/);
});

test('Metas comerciales solo se muestra a quienes administran el equipo y acepta metas por destinatario', async () => {
  const managers = [admin, { rol: 'SOPORTE', perfil_corporativo: 'JEFE' }, { rol: 'SOPORTE', perfil_corporativo: 'LIDER_CORPORATIVO' }];
  for (const user of managers) {
    assert.equal(canVisitModulePath(user, '/metas-comerciales'), true);
    assert.equal(visibleModuleGroups(user).some(({ key }) => key === 'metas'), true);
  }
  for (const user of [executive([]), { rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_B2B_STORE' }, { rol: 'CLIENTE' },
    { rol: 'SOPORTE', perfil_corporativo: 'JEFE', secciones_ocultas: ['metas'] }]) {
    assert.equal(canVisitModulePath(user, '/metas-comerciales'), false);
    assert.equal(visibleModuleGroups(user).some(({ key }) => key === 'metas'), false);
  }
  const html = commercialGoalForm('test', { team: '530000000.50', executives: [{ id: 5, nombre: 'Ana', monto: '40000000.50', venta_total_erp: '12345678.90' }] });
  const general = html.match(/aria-labelledby="team-goal-title"([\s\S]*?)<\/section>/)[1];
  assert.match(general, /\$530\.000\.000,5/);
  assert.doesNotMatch(general, /<form|<input|<button/);
  assert.match(html, /id="meta-5"[\s\S]*?40\.000\.000,50/);
  assert.match(html, /Venta Total ERP \(COP\)<input[^>]*name="venta_total_erp" value="12\.345\.678,90"/);
  const store = Object.create(PortalStore.prototype);
  const writes = [];
  store.transaction = async (work) => work({ execute: async (sql, params) => {
    writes.push({ sql, params });
    return sql.startsWith('SELECT') ? [params[0] === 5 ? [{ id: 5 }] : []] : [{}];
  } });
  assert.throws(() => store.saveCommercialGoal(executive([]), 0, '500', '127.0.0.1'), /no puede administrar/);
  assert.throws(() => store.saveCommercialGoal(admin, 0, '500', '127.0.0.1'), /calcula automáticamente/);
  assert.throws(() => store.saveCommercialGoal(admin, 5, '0', '127.0.0.1'), /mayor que cero/);
  await assert.rejects(store.saveCommercialGoal(admin, 6, '500', '127.0.0.1'), /ya no pertenece/);
  await store.saveCommercialGoal(admin, 5, '40.000.000,50', '127.0.0.1');
  assert.deepEqual(writes.find(({ sql }) => sql.startsWith('INSERT INTO crm_metas_comerciales')).params, [5, '40000000.50']);
  await store.saveCommercialGoal(managers[2], 5, '', '127.0.0.1', '12.345.678,90');
  assert.deepEqual(writes.find(({ sql }) => sql.includes('INSERT INTO crm_metas_comerciales(destinatario_id,monto,venta_total_erp)')).params,
    [5, null, '12345678.90']);
  await store.saveCommercialGoal(managers[2], 5, '500', '127.0.0.1', '');
  assert.deepEqual(writes.at(-2).params, [5, '500', null]);
  assert.throws(() => store.saveCommercialGoal(managers[2], 5, '500', '127.0.0.1', '-1'), /Venta Total ERP/);
});
