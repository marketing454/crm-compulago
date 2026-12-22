const assert = require('node:assert/strict');
const { test } = require('node:test');
const { crmEnv, runtimeConfig } = require('../dist/runtime-config');

const settings = {
  PORTAL_URL: 'https://crm.example.test',
  SESSION_SECRET: 'x'.repeat(32),
  DB_NAME: 'crm_test',
  DB_USER: 'crm_test_user',
  DB_PASSWORD: 'test-only',
};

function environment(prefix) {
  return {
    NODE_ENV: 'production',
    ...Object.fromEntries(Object.entries(settings).map(([name, value]) => [prefix + name, value])),
  };
}

test('producción admite las variables CRM y la configuración histórica', () => {
  const current = runtimeConfig(environment('CRM_'));
  const legacy = runtimeConfig(environment('PLP_'));
  assert.equal(current.url.origin, settings.PORTAL_URL);
  assert.equal(current.secret, settings.SESSION_SECRET);
  assert.deepEqual(current, legacy);
});

test('las variables CRM tienen prioridad y los errores muestran sus nombres actuales', () => {
  const env = { ...environment('PLP_'), CRM_DB_NAME: 'crm_actual', CRM_DB_PASSWORD: '' };
  assert.equal(crmEnv('DB_NAME', env), 'crm_actual');
  assert.throws(() => runtimeConfig(env), /Falta configurar CRM_DB_PASSWORD/);
});
