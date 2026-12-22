const assert = require('node:assert/strict');
const { test } = require('node:test');
const { profilePermissionForm } = require('../dist/portal/forms');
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
    '/portal/oportunidades?editar=2', '/app/cuentas/estado/oportunidades', '/app/calendario', '/tickets/nuevo', '/perfil']) {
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
