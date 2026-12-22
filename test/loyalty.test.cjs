const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { FastifyAdapter } = require('@nestjs/platform-fastify');
const { AppModule } = require('../dist/app.module');
const { calculateProgress } = require('../dist/loyalty/progress');

test('conserva el nivel vigente, los límites y el faltante del PLP original', () => {
  assert.equal(calculateProgress(0).current_level, 'PLATA');
  assert.equal(calculateProgress(120_000_000, 'plata').percentage, 100);
  assert.equal(calculateProgress(110_000_000, 'ORO').percentage, 0);
  assert.equal(calculateProgress(150_000_000, 'ORO').missing, 30_000_000);
  assert.equal(calculateProgress(190_000_000, 'ORO').percentage, 100);
  assert.equal(calculateProgress(540_000, 'PLATA').percentage, 0.4);
  assert.equal(calculateProgress(540_000.01, 'PLATA').percentage, 0.5);
  assert.deepEqual(calculateProgress(0, 'DIAMANTE'), {
    current_level: 'DIAMANTE', next_level: null, percentage: 100, missing: 0, is_max: true,
  });

  const historical = calculateProgress(-1, 'LEGADO');
  assert.equal(historical.current_level, 'LEGADO');
  assert.equal(historical.next_level, 'ORO');
  assert.equal(historical.missing, 120_000_001);
});

test('el servicio responde y valida los importes de la API', async (context) => {
  const adapter = new FastifyAdapter();
  const app = await NestFactory.create(AppModule, adapter, { logger: false });
  context.after(() => app.close());
  await app.init();

  const server = adapter.getInstance();
  const health = await server.inject({ method: 'GET', url: '/health' });
  assert.equal(health.statusCode, 200);
  assert.deepEqual(health.json(), { status: 'ok' });

  const url = '/fidelizacion/progreso';
  const previous = process.env.PLP_HIBERNATION;
  context.after(() => {
    if (previous === undefined) delete process.env.PLP_HIBERNATION;
    else process.env.PLP_HIBERNATION = previous;
  });
  process.env.PLP_HIBERNATION = 'true';
  const locked = await server.inject({ method: 'POST', url, payload: { ventas: 150_000_000, nivel: 'oro' } });
  assert.equal(locked.statusCode, 404);

  process.env.PLP_HIBERNATION = 'false';
  const valid = await server.inject({ method: 'POST', url, payload: { ventas: 150_000_000, nivel: 'oro' } });
  assert.equal(valid.statusCode, 200);
  assert.deepEqual(valid.json(), calculateProgress(150_000_000, 'oro'));

  const invalid = await server.inject({ method: 'POST', url, payload: { ventas: '150000000' } });
  assert.equal(invalid.statusCode, 400);
});
