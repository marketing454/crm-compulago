const assert = require('node:assert/strict');
const { test } = require('node:test');
const { corporateAssignmentOptions, modulePage, pipelineAccountDialogs, pipelineOpportunityDialog } = require('../dist/portal/forms');
const { operate } = require('../dist/portal/operations');
const { opportunityToday } = require('../dist/portal/opportunities');
const { PortalStore } = require('../dist/portal/portal.store');
const { accountPipeline, commercialDashboard, forecastPipeline } = require('../dist/portal/portal.views');
const { sections } = require('../dist/portal/sections');
const { ticketScope } = require('../dist/portal/ticket-actions');
const { executiveOpportunitySql, commercialOpportunityOwnerSql, commercialAccountOwnerSql } = require('../dist/portal/corporate-profiles');

const leaders = ['JEFE', 'LIDER_CORPORATIVO'];
const executives = ['EJECUTIVO_CORP', 'EJECUTIVO_B2B_STORE'];
const profile = (perfil_corporativo) => ({ id: 7, rol: 'SOPORTE', nombre: 'María', perfil_corporativo });
const accountForm = {
  id: '0', action: 'guardar', tax_id: '900123456', nombre_empresa: 'Cuenta propia',
  tipo_cuenta: 'NUEVO', tipo_empresa: 'PyME', segmento_vertical: 'INDUSTRIA',
};
const opportunityForm = {
  id: '0', action: 'guardar', cliente_id: '42', estado: 'ES', solucion_0: 'COMPUTO',
  fecha_cierre: opportunityToday(), descripcion: 'Solución propuesta', valor_estimado: '1000',
};

test('mover una cuenta a Forecast exige crear una oportunidad vinculada y evita duplicarla', async () => {
  const store = Object.create(PortalStore.prototype);
  const user = profile('EJECUTIVO_CORP');
  const writes = [];
  let current;
  store.transaction = async (work) => work({ execute: async (sql, params) => {
    if (sql.startsWith('SELECT tipo_cuenta')) {
      return [params[0] === 30 && params[1] === user.id ? [{ tipo_cuenta: current }] : []];
    }
    if (sql.startsWith('SELECT id,agente_id,cuenta_creada_por')) {
      assert.deepEqual(params, [30]);
      return [[{ nombre: 'Cuenta vinculada', tax_id: '900123456', cuenta_creada_por: user.id }]];
    }
    writes.push({ sql, params });
    if (sql.startsWith('UPDATE usuarios SET tipo_cuenta')) [current] = params;
    return [{ insertId: 71 }];
  } });
  const form = { ...opportunityForm, id: '99', cliente_id: '99', estado: 'FORECAST', estado_oportunidad: 'ES', solucion_9: 'OTROS', fecha_cierre: '' };
  const move = (from, data, id = 30) => store.moveAccountStatus(user, id, from, 'FORECAST', '127.0.0.1', data);
  for (const origin of ['NUEVO', 'APERTURA', 'REACTIVACIÓN', 'RECORDACIÓN', 'SEGUIMIENTO', '']) {
    current = origin;
    writes.length = 0;
    await assert.rejects(move(origin, {}), /Completa los datos para crear la oportunidad/);
    await assert.rejects(move(origin, { ...form, solucion_0: '', solucion_9: '' }), /Selecciona al menos una solución/);
    assert.equal(await move(origin, form, 31), 'missing');
    assert.equal(current, origin);
    assert.equal(writes.length, 0);
    assert.deepEqual(await move(origin, form), { opportunityId: 71 });
    assert.equal(current, 'FORECAST');
    assert.equal(writes.length, 4);
    assert.match(writes[0].sql, /^INSERT INTO oportunidades/);
    assert.equal(writes[0].params[0], 30);
    assert.equal(writes[0].params[3], 'COMPUTO, OTROS');
    assert.equal(writes[0].params[6], null);
    assert.equal(writes[0].params[7], 'ES');
    assert.deepEqual(writes[2].params, ['FORECAST', 30]);
    assert.equal(await move(origin, form), 'conflict');
    assert.equal(writes.length, 4);
  }
});

test('las oportunidades admiten una fecha de cierre ausente y validan solo las fechas nuevas', async () => {
  const user = profile('EJECUTIVO_CORP');
  let storedClosing = '2020-01-01';
  const writes = [];
  const db = { execute: async (sql, args) => {
    if (sql.startsWith('SELECT id,agente_id,cuenta_creada_por')) return [[{ nombre: 'Cuenta', cuenta_creada_por: user.id }]];
    if (sql.startsWith('SELECT asesor_id,creada_por,estado')) return [[{
      asesor_id: user.id, creada_por: user.id, estado: 'ES', fecha_cierre: storedClosing,
    }]];
    if (sql.startsWith('INSERT INTO oportunidades') || sql.startsWith('UPDATE oportunidades')) writes.push(args);
    return [{ insertId: 45 }];
  } };
  const save = (values) => operate(db, user, 'oportunidades', { ...opportunityForm, ...values }, '127.0.0.1');
  await save({ fecha_cierre: undefined });
  assert.equal(writes.at(-1)[6], null);
  await save({ fecha_cierre: opportunityToday() });
  assert.equal(writes.at(-1)[6], opportunityToday());
  const count = writes.length;
  await assert.rejects(save({ fecha_cierre: '2027-02-29' }), /fecha estimada de cierre válida/);
  await assert.rejects(save({ fecha_cierre: '2020-01-01' }), /hoy o posterior/);
  assert.equal(writes.length, count);
  await save({ id: '45', fecha_cierre: '' });
  assert.equal(writes.at(-1)[6], storedClosing);
  await save({ id: '45', fecha_cierre: '', quitar_fecha_cierre: 'on' });
  assert.equal(writes.at(-1)[6], null);
  storedClosing = '2099-12-31';
  await save({ id: '45', fecha_cierre: '' });
  assert.equal(writes.at(-1)[6], null);
});

test('las oportunidades aceptan líneas del nuevo catálogo y de formularios ya abiertos', () => {
  const { selectedOpportunitySolutions } = require('../dist/portal/opportunities');
  assert.deepEqual(selectedOpportunitySolutions({ solucion_0: 'on', solucion_5: 'on' }),
    ['SERVER Y ALMACENAMIENTO', 'LICENCIAMIENTO']);
  assert.deepEqual(selectedOpportunitySolutions({ solucion_0: 'COMPUTO', solucion_7: 'SERVICIOS E IMPLEMENTACION', solucion_8: 'CONECTIVIDAD' }),
    ['COMPUTO', 'SERVICIOS E IMPLEMENTACION', 'CONECTIVIDAD']);
  assert.deepEqual(selectedOpportunitySolutions({ solucion_9: 'Inventada', solucion_10: 'on' }), []);
});

test('los embudos ofrecen agarradera y acción Mover en las tarjetas autorizadas', () => {
  const accounts = [
    { _id: 30, _agente: 8, _autor: 7, Cuenta: 'Cuenta propia reasignada', 'Estado de cuenta': 'NUEVO' },
    { _id: 31, _agente: 7, _autor: 8, Cuenta: 'Cuenta de otra persona', 'Estado de cuenta': 'NUEVO' },
  ];
  const opportunities = accounts.map((account) => ({
    id: account._id, asesor_id: account._agente, creada_por: account._autor, razon_social: account.Cuenta, estado: 'ES',
  }));
  for (const role of [...leaders, ...executives]) {
    const user = profile(role);
    const charts = [
      accountPipeline(accounts, false, 'tok', user),
      forecastPipeline(user, { filters: {}, executives: [], opportunities }, 'tok'),
    ];
    for (const html of charts) {
      const count = leaders.includes(role) ? 2 : 1;
      assert.equal((html.match(/data-account-grip/g) ?? []).length, count);
      assert.equal((html.match(/data-account-move/g) ?? []).length, count);
      assert.equal((html.match(/data-pipeline-readonly/g) ?? []).length, 2 - count);
      assert.match(html, /data-pipeline-scroll="1"/);
    }
    const account = charts[0];
    assert.match(account, /id="account-opening"/);
    assert.match(account, /<\/details>\s*<div class="pipeline-card-actions pipeline-account-actions"[\s\S]*?data-account-move/);
    assert.doesNotMatch(account, /data-edit-account/);
  }
});

test('los movimientos conservan el alcance por autor y validan Apertura en el servidor', async () => {
  for (const role of [...leaders, ...executives]) {
    const user = profile(role);
    const team = leaders.includes(role);
    const calls = [];
    const store = Object.create(PortalStore.prototype);
    store.transaction = async (work) => work({ execute: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('FROM cuenta_contactos')) return [[]];
      if (sql.startsWith('SELECT tipo_cuenta')) return [team || params[0] === 30 ? [{ tipo_cuenta: 'NUEVO' }] : []];
      if (sql.startsWith('SELECT estado')) return [team || params[0] === 30 ? [{ estado: 'ES' }] : []];
      return [{}];
    } });
    const moveAccount = (id, form = {}, dest = 'APERTURA') => store.moveAccountStatus(user, id, 'NUEVO', dest, '127.0.0.1', form);
    const moveOpportunity = (id) => store.moveOpportunity(user, id, 'ES', 'POC', '127.0.0.1');
    assert.deepEqual(await moveAccount(30), { contact: { nombre: '', telefono: '', correo: '', cargo: '' } });
    assert.deepEqual(await moveAccount(30, {}, 'REACTIVACIÓN'), { contact: { nombre: '', telefono: '', correo: '', cargo: '' } });
    assert.equal(await moveAccount(30, { contacto_nombre: 'Ana', contacto_telefono: '3001234567', contacto_cargo: 'GERENCIA' }), 'saved');
    assert.equal(await moveAccount(30, { contacto_nombre: 'Ana', contacto_telefono: '3001234567', contacto_cargo: 'GERENCIA' }, 'REACTIVACIÓN'), 'saved');
    assert.equal(await moveOpportunity(30), 'saved');
    assert.equal(await moveOpportunity(31), team ? 'saved' : 'missing');
    assert.equal(await moveAccount(31, { contacto_nombre: 'Ana', contacto_telefono: '3001234567', contacto_cargo: 'GERENCIA' }), team ? 'saved' : 'missing');
    const account = calls.find(({ sql }) => sql.startsWith('SELECT tipo_cuenta'));
    const opportunity = calls.find(({ sql }) => sql.startsWith('SELECT estado'));
    assert.deepEqual(account.params, team ? [30] : [30, user.id]);
    assert.deepEqual(opportunity.params, team ? [30] : [30, user.id]);
    assert.equal(account.sql.includes('AND ' + commercialAccountOwnerSql(user) + '=?'), !team);
    assert.equal(opportunity.sql.includes('AND ' + commercialOpportunityOwnerSql(user) + '=?'), !team);
  }
});

test('cualquier etapa exige orden de ensamble y datos de facturación antes de pasar a Facturado y guarda una sola vez', async () => {
  const store = Object.create(PortalStore.prototype);
  const user = profile('EJECUTIVO_CORP');
  for (const origin of ['ES', 'NUEVA', 'POC', 'CO', 'PF', 'PERDIDA']) {
    const initial = { estado: origin, orden_compra: 'OC-40', orden_ensamble: 'OE-40', fecha_facturacion: null, numero_factura: null };
    const writes = [];
    let current = { ...initial };
    store.transaction = async (work) => work({ execute: async (sql, params) => {
      if (sql.startsWith('SELECT estado')) {
        assert.deepEqual(params, [30, user.id]);
        return [[current]];
      }
      writes.push({ sql, params });
      if (sql.startsWith('UPDATE oportunidades')) {
        const [estado, orden_ensamble, fecha_facturacion, numero_factura] = params;
        current = { ...current, estado, orden_ensamble, fecha_facturacion, numero_factura };
      }
      return [{}];
    } });
    const move = (form) => store.moveOpportunity(user, 30, origin, 'F', '127.0.0.1', form);
    assert.deepEqual(await move(), {
      kind: 'billing-required',
      billing: { orden_compra: 'OC-40', require_orden_compra: false, orden_ensamble: 'OE-40', fecha_facturacion: '', numero_factura: '' },
    });
    await assert.rejects(move({ orden_ensamble: '   ', fecha_facturacion: '2028-02-29', numero_factura: 'FV-13' }), /orden de ensamble/);
    await assert.rejects(move({ orden_ensamble: 'OE-40', fecha_facturacion: '2027-02-29', numero_factura: 'FV-13' }), /fecha de facturación válida/);
    await assert.rejects(move({ orden_ensamble: 'OE-40', fecha_facturacion: '2028-02-29', numero_factura: ' ' }), /número de factura/);
    assert.deepEqual(current, initial);
    assert.equal(writes.length, 0);

    const billing = { orden_compra: 'OC-40', orden_ensamble: 'OE3340638', fecha_facturacion: '2028-02-29', numero_factura: 'FV-13' };
    assert.deepEqual(await move({ orden_ensamble: ' OE3340638 ', fecha_facturacion: '2028-02-29', numero_factura: ' FV-13 ' }), { kind: 'billed', billing });
    assert.deepEqual(writes[0].params, ['F', 'OE3340638', '2028-02-29', 'FV-13', 30]);
    assert.deepEqual(await move({ orden_ensamble: 'OE3340638', fecha_facturacion: '2028-02-29', numero_factura: 'FV-13' }), { kind: 'billed', billing });
    assert.equal(await move({ orden_ensamble: 'OE3340638', fecha_facturacion: '2028-02-29', numero_factura: 'FV-14' }), 'conflict');
    assert.equal(writes.length, 2);
  }

  // Sin orden de compra previa: pasar a F también exige orden_compra y la guarda junto con facturación.
  let withoutOrder = { estado: 'ES', orden_compra: null, orden_ensamble: null, fecha_facturacion: null, numero_factura: null };
  const orderWrites = [];
  store.transaction = async (work) => work({ execute: async (sql, params) => {
    if (sql.startsWith('SELECT estado')) return [[withoutOrder]];
    orderWrites.push({ sql, params });
    if (sql.startsWith('UPDATE oportunidades')) {
      const [estado, orden_compra, orden_ensamble, fecha_facturacion, numero_factura] = params;
      withoutOrder = { estado, orden_compra, orden_ensamble, fecha_facturacion, numero_factura };
    }
    return [{}];
  } });
  const moveWithoutOrder = (form) => store.moveOpportunity(user, 30, 'ES', 'F', '127.0.0.1', form);
  assert.deepEqual(await moveWithoutOrder(), {
    kind: 'billing-required',
    billing: { orden_compra: '', require_orden_compra: true, orden_ensamble: '', fecha_facturacion: '', numero_factura: '' },
  });
  await assert.rejects(
    moveWithoutOrder({ orden_ensamble: 'OE3340638', fecha_facturacion: '2028-02-29', numero_factura: 'FV-13' }),
    /orden de compra/,
  );
  assert.deepEqual(
    await moveWithoutOrder({ orden_compra: ' OC-999 ', orden_ensamble: 'OE3340638', fecha_facturacion: '2028-02-29', numero_factura: 'FV-13' }),
    { kind: 'billed', billing: { orden_compra: 'OC-999', orden_ensamble: 'OE3340638', fecha_facturacion: '2028-02-29', numero_factura: 'FV-13' } },
  );
  assert.deepEqual(orderWrites[0].params, ['F', 'OC-999', 'OE3340638', '2028-02-29', 'FV-13', 30]);
});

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
    assert.match(account, leaders.includes(role) ? /name="asignado" required/ : /name="asignado" value="María" disabled/);
    const pipeline = accountPipeline([{ _id: 42, _agente: 99, _autor: 7, Cuenta: 'Cuenta visible' }], false, 'tok', user);
    assert.match(pipeline, /class="pipeline-tool pipeline-create-account"/);
    assert.match(pipeline, /data-create-opportunity="42"/);
    assert.match(await pipelineAccountDialogs(store, 'tok', user), /id="quick-account"/);
    const opportunity = await modulePage(store, user, 'oportunidades', 'Oportunidades', [], 'tok', { nuevo: '1' });
    assert.match(opportunity, /data-open-quick-account/);
    assert.match(opportunity, /Crear y asociar/);
    const accountPicker = queries.find(({ sql }) => sql.includes("rol='CLIENTE'"));
    if (executives.includes(role)) {
      assert.ok(accountPicker.sql.includes('AND ' + commercialAccountOwnerSql(user) + '=?'));
      assert.deepEqual(accountPicker.params, [user.id]);
    } else {
      assert.doesNotMatch(accountPicker.sql, /AND (agente_id|cuenta_creada_por)=\?/);
      assert.ok(queries.some(({ sql }) => sql.includes("perfil_corporativo='EJECUTIVO_CORP'")));
      assert.match(opportunity, /name="asignado" required/);
      const advisors = await corporateAssignmentOptions(store, user);
      assert.match(pipelineOpportunityDialog('tok', advisors), /name="asignado" required/);
    }
  }
});

test('el guardado registra el autor y controla la cuenta asociada desde el servidor', async () => {
  const writes = [];
  let linked = { id: 42, agente_id: 99, cuenta_creada_por: 99, nombre: 'Cuenta', tax_id: '900123456' };
  const db = { execute: async (sql, params) => {
    if (sql.startsWith('SELECT id,agente_id,cuenta_creada_por')) return [[linked]];
    if (sql.includes("perfil_corporativo='EJECUTIVO_CORP'")) return [params[0] === 99 ? [{ id: 99 }] : []];
    writes.push({ sql, params });
    return [{ insertId: 42 }];
  } };
  for (const role of [...leaders, ...executives]) {
    const user = profile(role);
    writes.length = 0;
    await operate(db, user, 'clientes', { ...accountForm, asignado: '99', cuenta_creada_por: '99', email: 'externo@example.test' }, '127.0.0.1');
    assert.match(writes[0].sql, /cuenta_creada_por/);
    assert.equal(writes[0].params[1], null);
    assert.equal(writes[0].params[3], leaders.includes(role) ? 99 : user.id);
    assert.equal(writes[0].params[11], user.id);
    assert.equal(writes[0].params.at(-1), Number(leaders.includes(role)));
    await assert.rejects(operate(db, user, 'clientes', { ...accountForm, id: '42' }, '127.0.0.1'), /No tienes permiso/);

    linked = { ...linked, agente_id: user.id, cuenta_creada_por: 99 };
    if (executives.includes(role)) {
      await assert.rejects(operate(db, user, 'oportunidades', opportunityForm, '127.0.0.1'), /fuera de tu cartera/);
      linked = { ...linked, agente_id: 99, cuenta_creada_por: user.id };
    }
    writes.length = 0;
    if (leaders.includes(role)) {
      for (const invalid of ['', String(user.id), '98']) {
        await assert.rejects(operate(db, user, 'clientes', { ...accountForm, asignado: invalid }, '127.0.0.1'), /Selecciona un ejecutivo corporativo/);
        await assert.rejects(operate(db, user, 'oportunidades', { ...opportunityForm, asignado: invalid }, '127.0.0.1'), /Selecciona un ejecutivo corporativo/);
      }
      assert.equal(writes.length, 0);
    }
    await operate(db, user, 'oportunidades', { ...opportunityForm, asignado: '99', creada_por: '99' }, '127.0.0.1');
    assert.match(writes[0].sql, /asesor_id,creada_por/);
    const b2bStore = role === 'EJECUTIVO_B2B_STORE';
    assert.deepEqual(writes[0].params.slice(-5), [leaders.includes(role) ? 99 : b2bStore ? null : user.id, user.id,
      b2bStore ? 'B2B Store' : null, b2bStore ? user.nombre : null, Number(leaders.includes(role))]);
  }
  await assert.rejects(operate(db, { id: 10, rol: 'CLIENTE' }, 'clientes', accountForm, '127.0.0.1'), /No tienes permiso/);
});

test('solo se pueden tomar oportunidades de tienda sin asesor y la autoría se conserva', async () => {
  const store = Object.create(PortalStore.prototype);
  const creator = profile('EJECUTIVO_B2B_STORE');
  const taker = { ...profile('EJECUTIVO_CORP'), id: 8 };
  const row = { id: 41, asesor_id: null, creada_por: creator.id, tienda: 'B2B Store', estado: 'NUEVA' };
  const events = [];
  store.transaction = async (work) => work({ execute: async (sql, args) => {
    if (sql.startsWith('UPDATE oportunidades')) {
      assert.match(sql, /SET asesor_id=\?,estado=CASE WHEN estado='NUEVA' THEN 'ES'/);
      assert.match(sql, /WHERE o.id=\? AND o.asesor_id IS NULL AND NULLIF\(o.tienda,''\) IS NOT NULL/);
      const [advisor, id] = args;
      if (id !== row.id || row.asesor_id !== null || !row.tienda) return [{ affectedRows: 0 }];
      row.asesor_id = advisor;
      row.estado = 'ES';
      return [{ affectedRows: 1 }];
    }
    events.push(args);
    return [{}];
  } });
  assert.equal(await store.claimStoreOpportunity(taker, 40, '127.0.0.1'), false);
  assert.equal(await store.claimStoreOpportunity(taker, 41, '127.0.0.1'), true);
  assert.equal(await store.claimStoreOpportunity(creator, 41, '127.0.0.1'), false);
  assert.deepEqual([row.asesor_id, row.creada_por, row.estado], [taker.id, creator.id, 'ES']);
  assert.equal(events.length, 1);
  assert.equal(events[0][1], 'OPORTUNIDAD_B2B_TOMAR');
  const { canEditCommercialOpportunity } = require('../dist/portal/corporate-profiles');
  assert.equal(canEditCommercialOpportunity(taker, row.asesor_id, row.creada_por, row.tienda), true);
  assert.equal(canEditCommercialOpportunity(creator, row.asesor_id, row.creada_por, row.tienda), false);
});

test('listas, fichas, NIT y tablero aplican la autoría a ambos perfiles ejecutivos', async () => {
  for (const role of executives) {
    const user = profile(role);
    const filters = { agente: 99 };
    const lists = sections(user, filters);
    assert.ok(ticketScope(user).where.includes('AND ' + commercialAccountOwnerSql(user, 'c') + '=?'));
    assert.deepEqual(ticketScope(user).args, [user.id, user.id, user.id]);
    assert.ok(lists.clientes.sql.includes("WHERE rol='CLIENTE' AND " + commercialAccountOwnerSql(user) + '=?'));
    assert.deepEqual(lists.clientes.params, [user.id]);
    assert.ok(lists.oportunidades.sql.includes('(' + commercialAccountOwnerSql(user, 'c') + ')=(' + commercialOpportunityOwnerSql(user) + ')'));
    assert.ok(lists.oportunidades.sql.includes('WHERE ' + executiveOpportunitySql + ' AND ' + commercialOpportunityOwnerSql(user) + '=?'));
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
    assert.ok(queries[0].sql.includes('AND ' + commercialAccountOwnerSql(user, 'c') + '=?'));
    assert.deepEqual(queries[0].params, [user.id]);
    assert.ok(queries[1].sql.includes('AND ' + commercialAccountOwnerSql(user, 'c') + '=?'));
    assert.deepEqual(queries[1].params, [41, user.id]);

    queries.length = 0;
    const summary = await store.commercialSummary(user, { ejecutivo: 99 });
    assert.ok(queries[0].sql.includes('WHERE ' + executiveOpportunitySql + ' AND ' + commercialOpportunityOwnerSql(user) + '=?'));
    assert.ok(queries[1].sql.includes("WHERE rol='CLIENTE' AND " + commercialAccountOwnerSql(user) + '=?'));
    assert.match(queries[2].sql, /AND u.id=\?/);
    assert.doesNotMatch(queries[2].sql, /meta_equipo/);
    assert.equal(summary.teamGoal, null);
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

test('revertir movimientos registra auditoría de reversión y pipelineMoveHistory calcula canRevert', async () => {
  const store = Object.create(PortalStore.prototype);
  const user = { id: 1, rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN', nombre: 'Yohan' };
  const auditInserts = [];
  store.transaction = async (work) => work({
    execute: async (sql, params) => {
      if (sql.startsWith('SELECT estado')) return [[{ estado: 'POC', orden_compra: null, fecha_facturacion: null, numero_factura: null }]];
      if (sql.startsWith('SELECT tipo_cuenta')) return [[{ tipo_cuenta: 'APERTURA' }]];
      if (sql.includes('INSERT INTO audit_logs')) auditInserts.push(params);
      return [{}];
    },
  });

  assert.equal(await store.moveOpportunity(user, 6, 'POC', 'ES', '127.0.0.1', { revertido: '1' }), 'saved');
  assert.equal(await store.moveAccountStatus(user, 12, 'APERTURA', 'NUEVO', '127.0.0.1', { revertido: '1' }), 'saved');
  assert.equal(auditInserts[0][1], 'OPORTUNIDADES_ESTADO_REVERTIDO');
  assert.match(auditInserts[0][2], /Oportunidad #6 · POC → ES \(revertido\)/);
  assert.equal(auditInserts[1][1], 'CUENTA_ESTADO_REVERTIDO');
  assert.match(auditInserts[1][2], /Cuenta #12 · APERTURA → NUEVO \(revertido\)/);

  store.query = async (sql) => {
    if (sql.includes('FROM audit_logs')) {
      return [
        { id: 101, ts: 1766500000, event_type: 'OPORTUNIDADES_ESTADO', description: 'Oportunidad #6 · NUEVA → POC', usuario: 'Luis Montes', rol: 'SOPORTE', perfil_corporativo: 'EJECUTIVO_CORP' },
        { id: 100, ts: 1766499000, event_type: 'OPORTUNIDADES_ESTADO_REVERTIDO', description: 'Oportunidad #7 · CO → ES (revertido)', usuario: 'Yohan', rol: 'ADMIN', perfil_corporativo: 'SUPERADMIN' },
      ];
    }
    return [
      { id: 6, razon_social: 'JONAN SAS', nit_cc: '890400719-2', estado: 'POC' },
      { id: 7, razon_social: 'INTERSHIP', nit_cc: '901377812-0', estado: 'PF' },
    ];
  };
  const history = await store.pipelineMoveHistory('forecast', 50);
  assert.equal(history.length, 2);
  assert.equal(history[0].recordCode, 'OPT-6');
  assert.equal(history[0].recordName, 'JONAN SAS');
  assert.equal(history[0].reverted, false);
  assert.equal(history[0].canRevert, true);
  assert.equal(history[0].revertTarget, 'ES');

  assert.equal(history[1].recordCode, 'OPT-7');
  assert.equal(history[1].reverted, true);
  assert.equal(history[1].canRevert, false);
  assert.equal(history[1].revertTarget, 'CO');
});

test('Estudio y Por orden de compra exigen número de orden de compra obligatorio al pasar a CO', async () => {
  const store = Object.create(PortalStore.prototype);
  const user = profile('EJECUTIVO_CORP');
  for (const origin of ['ES', 'NUEVA', 'POC']) {
    let current = { estado: origin, orden_compra: null, fecha_facturacion: null, numero_factura: null };
    const writes = [];
    store.transaction = async (work) => work({
      execute: async (sql, params) => {
        if (sql.startsWith('SELECT estado')) return [[current]];
        writes.push({ sql, params });
        if (sql.startsWith('UPDATE oportunidades')) {
          const [estado, orden_compra] = params;
          current = { ...current, estado, orden_compra };
        }
        return [{}];
      },
    });
    const move = (form) => store.moveOpportunity(user, 30, origin, 'CO', '127.0.0.1', form);
    assert.deepEqual(await move(), { kind: 'purchase-order-required', purchaseOrder: { orden_compra: '' } });
    await assert.rejects(move({ orden_compra: '   ' }), /número de orden de compra/);
    await assert.rejects(move({ orden_compra: 'X'.repeat(81) }), /número de orden de compra/);
    assert.equal(writes.length, 0);

    assert.deepEqual(await move({ orden_compra: ' OC-2026-88 ' }), {
      kind: 'purchase-order-saved',
      purchaseOrder: { orden_compra: 'OC-2026-88' },
    });
    assert.deepEqual(writes[0].params, ['CO', 'OC-2026-88', 30]);
    assert.equal(writes[1].params[1], 'OPORTUNIDADES_ESTADO');
    assert.deepEqual(await move({ orden_compra: 'OC-2026-88' }), {
      kind: 'purchase-order-saved',
      purchaseOrder: { orden_compra: 'OC-2026-88' },
    });
    assert.equal(await move({ orden_compra: 'OC-OTRA' }), 'conflict');
  }

  // Pasar a PF exige orden de compra cuando aún no existe y la omite si ya está registrada.
  for (const origin of ['ES', 'POC', 'CO']) {
    let withoutOrder = { estado: origin, orden_compra: null, fecha_facturacion: null, numero_factura: null };
    const writes = [];
    store.transaction = async (work) => work({
      execute: async (sql, params) => {
        if (sql.startsWith('SELECT estado')) return [[withoutOrder]];
        writes.push({ sql, params });
        if (sql.startsWith('UPDATE oportunidades')) {
          withoutOrder = { ...withoutOrder, estado: params[0], orden_compra: params[1] };
        }
        return [{}];
      },
    });
    const moveToPf = (form) => store.moveOpportunity(user, 30, origin, 'PF', '127.0.0.1', form);
    assert.deepEqual(await moveToPf(), { kind: 'purchase-order-required', purchaseOrder: { orden_compra: '' } });
    await assert.rejects(moveToPf({ orden_compra: '  ' }), /orden de compra/);
    assert.deepEqual(await moveToPf({ orden_compra: 'OC-PF-77' }), {
      kind: 'purchase-order-saved',
      purchaseOrder: { orden_compra: 'OC-PF-77' },
    });
    assert.deepEqual(writes[0].params, ['PF', 'OC-PF-77', 30]);
  }

  let withOrder = { estado: 'CO', orden_compra: 'OC-YA-EXISTE', fecha_facturacion: null, numero_factura: null };
  store.transaction = async (work) => work({
    execute: async (sql) => (sql.startsWith('SELECT estado') ? [[withOrder]] : [{}]),
  });
  assert.equal(await store.moveOpportunity(user, 30, 'CO', 'PF', '127.0.0.1'), 'saved');
});

test('cualquier etapa de oportunidades exige motivo o comentario obligatorio al pasar a Perdida', async () => {
  const store = Object.create(PortalStore.prototype);
  const user = profile('EJECUTIVO_CORP');
  for (const origin of ['ES', 'NUEVA', 'POC', 'CO', 'PF', 'F', 'GANADA']) {
    let current = { estado: origin, orden_compra: null, orden_ensamble: null, fecha_facturacion: null, numero_factura: null, motivo_perdida: null };
    const writes = [];
    store.transaction = async (work) => work({
      execute: async (sql, params) => {
        if (sql.startsWith('SELECT estado')) return [[current]];
        writes.push({ sql, params });
        if (sql.startsWith('UPDATE oportunidades')) {
          current = { ...current, estado: params[0], motivo_perdida: params[1] };
        }
        return [{}];
      },
    });
    const moveToLoss = (form) => store.moveOpportunity(user, 45, origin, 'PERDIDA', '127.0.0.1', form);
    assert.deepEqual(await moveToLoss(), { kind: 'loss-reason-required', loss: { motivo_perdida: '' } });
    await assert.rejects(moveToLoss({ motivo_perdida: '   ' }), /motivo o comentario/);
    await assert.rejects(moveToLoss({ motivo_perdida: 'abc' }), /motivo o comentario/);
    assert.equal(writes.length, 0);

    assert.deepEqual(await moveToLoss({ motivo_perdida: '  El cliente eligió otra propuesta por precio.  ' }), {
      kind: 'loss-saved',
      loss: { motivo_perdida: 'El cliente eligió otra propuesta por precio.' },
    });
    assert.deepEqual(writes[0].params, ['PERDIDA', 'El cliente eligió otra propuesta por precio.', 45]);
    assert.equal(writes[1].params[1], 'OPORTUNIDADES_ESTADO');
    assert.deepEqual(await moveToLoss({ motivo_perdida: 'El cliente eligió otra propuesta por precio.' }), {
      kind: 'loss-saved',
      loss: { motivo_perdida: 'El cliente eligió otra propuesta por precio.' },
    });
    assert.equal(await moveToLoss({ motivo_perdida: 'Otro motivo distinto' }), 'conflict');
  }

  const html = forecastPipeline(user, {
    opportunities: [{
      id: 45, cliente_id: 10, razon_social: 'JONAN SAS', nit: '890400719-2',
      estado: 'PERDIDA', valor_estimado: 5000000, lineas_solucion: 'COMPUTO',
      motivo_perdida: 'Presupuesto congelado hasta Q2', dias: 2,
    }],
    filters: {},
    executives: [],
  }, 'tok');
  assert.match(html, /id="opportunity-loss-dialog"/);
  assert.match(html, /Registrar motivo de pérdida/);
  assert.match(html, /data-card-field="loss-reason"/);
  assert.match(html, /Presupuesto congelado hasta Q2/);
  assert.match(html, /data-forecast-group-toggle/);
  assert.match(html, /data-account-group="c:10"/);
});
