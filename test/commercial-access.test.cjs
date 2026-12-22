const assert = require('node:assert/strict');
const { test } = require('node:test');
const { modulePage, pipelineAccountDialogs } = require('../dist/portal/forms');
const { operate } = require('../dist/portal/operations');
const { opportunityToday } = require('../dist/portal/opportunities');
const { PortalStore } = require('../dist/portal/portal.store');
const { accountPipeline, commercialDashboard } = require('../dist/portal/portal.views');
const { sections } = require('../dist/portal/sections');
const { ticketScope } = require('../dist/portal/ticket-actions');

const leaders = ['JEFE', 'LIDER_CORPORATIVO'];
const executives = ['EJECUTIVO_CORP', 'EJECUTIVO_B2B_STORE'];
const profile = (perfil_corporativo) => ({ id: 7, rol: 'SOPORTE', nombre: 'María', perfil_corporativo });
const accountForm = {
  id: '0', action: 'guardar', tax_id: '900123456', nombre_empresa: 'Cuenta propia',
  tipo_cuenta: 'NUEVO', tipo_empresa: 'PyME', segmento_vertical: 'INDUSTRIA',
};
const opportunityForm = {
  id: '0', action: 'guardar', cliente_id: '42', estado: 'ES', solucion_0: 'on',
  fecha_cierre: opportunityToday(), descripcion: 'Solución propuesta', valor_estimado: '1000',
};

test('los perfiles corporativos pueden crear desde los formularios y el embudo', async () => {
  for (const role of [...leaders, ...executives]) {
    const user = profile(role);
    const queries = [];
    const store = { query: async (sql, params) => {
      queries.push({ sql, params });
      return [{ id: 42, nombre: 'Cuenta visible', tax_id: '900123456' }];
    } };
    const account = await modulePage(store, user, 'clientes', 'Cuentas', [], 'tok', { nuevo: '1' });
    assert.match(account, /<h1>Crear cuenta<\/h1>/);
    assert.match(account, /name="asignado" value="María" disabled/);
    const pipeline = accountPipeline([{ _id: 42, _agente: 99, _autor: 7, Cuenta: 'Cuenta visible' }], false, 'tok', user);
    assert.match(pipeline, /class="pipeline-tool pipeline-create-account"/);
    assert.match(pipeline, /data-create-opportunity="42"/);
    assert.match(await pipelineAccountDialogs(store, 'tok', user), /id="quick-account"/);
    const opportunity = await modulePage(store, user, 'oportunidades', 'Oportunidades', [], 'tok', { nuevo: '1' });
    assert.match(opportunity, /data-open-quick-account/);
    assert.match(opportunity, /Crear y asociar/);
    assert.equal(queries.length, 1);
    if (executives.includes(role)) {
      assert.match(queries[0].sql, /AND cuenta_creada_por=\?/);
      assert.deepEqual(queries[0].params, [user.id]);
    } else {
      assert.doesNotMatch(queries[0].sql, /AND (agente_id|cuenta_creada_por)=\?/);
    }
  }
});

test('el guardado registra el autor y controla la cuenta asociada desde el servidor', async () => {
  const writes = [];
  let linked = { id: 42, agente_id: 99, cuenta_creada_por: 99, nombre: 'Cuenta', tax_id: '900123456' };
  const db = { execute: async (sql, params) => {
    if (sql.startsWith('SELECT id,agente_id,cuenta_creada_por')) return [[linked]];
    writes.push({ sql, params });
    return [{ insertId: 42 }];
  } };
  for (const role of [...leaders, ...executives]) {
    const user = profile(role);
    writes.length = 0;
    await operate(db, user, 'clientes', { ...accountForm, asignado: '99', cuenta_creada_por: '99', email: 'externo@example.test' }, '127.0.0.1');
    assert.match(writes[0].sql, /cuenta_creada_por/);
    assert.equal(writes[0].params[1], null);
    assert.equal(writes[0].params[3], user.id);
    assert.equal(writes[0].params[11], user.id);
    await assert.rejects(operate(db, user, 'clientes', { ...accountForm, id: '42' }, '127.0.0.1'), /No tienes permiso/);

    linked = { ...linked, agente_id: user.id, cuenta_creada_por: 99 };
    if (executives.includes(role)) {
      await assert.rejects(operate(db, user, 'oportunidades', opportunityForm, '127.0.0.1'), /fuera de tu cartera/);
      linked = { ...linked, agente_id: 99, cuenta_creada_por: user.id };
    }
    writes.length = 0;
    await operate(db, user, 'oportunidades', { ...opportunityForm, creada_por: '99' }, '127.0.0.1');
    assert.match(writes[0].sql, /asesor_id,creada_por/);
    assert.deepEqual(writes[0].params.slice(-2), [user.id, user.id]);
  }
  await assert.rejects(operate(db, { id: 10, rol: 'CLIENTE' }, 'clientes', accountForm, '127.0.0.1'), /No tienes permiso/);
});

test('listas, fichas, NIT y tablero aplican la autoría a ambos perfiles ejecutivos', async () => {
  for (const role of executives) {
    const user = profile(role);
    const filters = { agente: 99 };
    const lists = sections(user, filters);
    assert.match(ticketScope(user).where, /AND c.cuenta_creada_por=\?/);
    assert.deepEqual(ticketScope(user).args, [user.id, user.id, user.id]);
    assert.match(lists.clientes.sql, /WHERE rol='CLIENTE' AND cuenta_creada_por=\?/);
    assert.deepEqual(lists.clientes.params, [user.id]);
    assert.match(lists.oportunidades.sql, /c.cuenta_creada_por=o.creada_por WHERE o.creada_por=\?/);
    assert.deepEqual(lists.oportunidades.params, [user.id]);

    const queries = [];
    const store = Object.create(PortalStore.prototype);
    store.query = async (sql, params) => {
      queries.push({ sql, params });
      if (sql.includes('WHERE documento_cuenta=?')) {
        return [{ id: 41, nombre: 'Cuenta ajena', agente_id: user.id, cuenta_creada_por: 99 }];
      }
      return [];
    };
    await store.accountPipeline(user);
    await store.customer(user, 41, true);
    assert.deepEqual(await store.lookupAccountDocument(user, '900123456'), { kind: 'restricted' });
    assert.equal(queries.length, 3);
    assert.match(queries[0].sql, /AND c.cuenta_creada_por=\?/);
    assert.deepEqual(queries[0].params, [user.id]);
    assert.match(queries[1].sql, /AND c.cuenta_creada_por=\?/);
    assert.deepEqual(queries[1].params, [41, user.id]);

    queries.length = 0;
    await store.commercialSummary(user, { ejecutivo: 99 });
    assert.match(queries[0].sql, /WHERE o.creada_por=\?/);
    assert.match(queries[1].sql, /WHERE rol='CLIENTE' AND cuenta_creada_por=\?/);
    assert.match(queries[2].sql, /AND u.id=\?/);
    assert.deepEqual(queries.map(({ params }) => params), [[user.id], [user.id], [user.id]]);
    const rendered = commercialDashboard(user, {
      filters: {}, executives: [user],
      accounts: [{ id: 42, agente_id: 99, cuenta_creada_por: user.id, tipo_cuenta: 'NUEVO' }],
      opportunities: [{ id: 50, asesor_id: 99, creada_por: user.id, cliente_id: 42, estado: 'ES', valor_estimado: 1000 }],
    });
    assert.match(rendered, /Mi desempeño/);
    assert.match(rendered, /0?1 oportunidad abierta/);
    assert.match(rendered, /oportunidades\?editar=50/);
    assert.doesNotMatch(rendered, /Sin asignar/);
  }
});
