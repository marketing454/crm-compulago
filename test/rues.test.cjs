const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  dianVerificationDigit,
  formatColombiaTitle,
  selectBestRuesRecord,
  lookupColombiaCompanyByNit,
  clearRuesCache,
} = require('../dist/portal/rues');

test('dianVerificationDigit calcula exactamente el DV oficial DIAN (módulo 11)', () => {
  assert.equal(dianVerificationDigit('900167320'), '4');
  assert.equal(dianVerificationDigit('890400719'), '2');
  assert.equal(dianVerificationDigit('800197268'), '4');
  assert.equal(dianVerificationDigit('860002964'), '4');
  assert.equal(dianVerificationDigit('900.167.320'), '4');
  assert.equal(dianVerificationDigit('000000'), '');
  assert.equal(dianVerificationDigit(''), '');
});

test('selectBestRuesRecord prioriza matrícula ACTIVA y descarta falsos positivos de cédulas ajenas', () => {
  const best = selectBestRuesRecord(
    [
      {
        nit: '900167320',
        numero_identificacion: '900167320',
        codigo_clase_identificacion: '02',
        digito_verificacion: '4',
        razon_social: 'L J PROP CENTER LTDA',
        estado_matricula: 'CANCELADA',
        ultimo_ano_renovado: '2017',
      },
      {
        nit: '900167320',
        numero_identificacion: '900167320',
        codigo_clase_identificacion: '02',
        codigo_categoria_matricula: '01',
        digito_verificacion: '4',
        razon_social: 'LJ PROP CENTER S.A.S.',
        estado_matricula: 'ACTIVA',
        camara_comercio: 'CARTAGENA',
        organizacion_juridica: 'SOCIEDADES POR ACCIONES SIMPLIFICADAS SAS',
        cod_ciiu_act_econ_pri: '3011',
        ultimo_ano_renovado: '2026',
        representante_legal: 'JALLER SALLEG LUIS FERNANDO',
        fecha_actualizacion: '2026/11/18 22:06:52',
      },
    ],
    '900167320',
  );

  assert.ok(best);
  assert.equal(best.razonSocial, 'LJ PROP CENTER S.A.S.');
  assert.equal(best.dv, '4');
  assert.equal(best.estadoMatricula, 'ACTIVA');
  assert.equal(best.representanteLegal, 'Jaller Salleg Luis Fernando');
  assert.equal(best.camaraComercio, 'Cartagena');
  assert.equal(best.ciiuPrincipal, '3011');
  assert.equal(best.ultimoAnoRenovado, '2026');

  // Falsos positivos donde persona natural con cédula distinta trae NIT ajeno
  const rejected = selectBestRuesRecord(
    [
      {
        nit: '800197268',
        numero_identificacion: '1006484686',
        codigo_clase_identificacion: '01',
        codigo_categoria_matricula: '00',
        razon_social: 'BARRERA ANDRADE ALEXANDER',
        estado_matricula: 'ACTIVA',
      },
    ],
    '800197268',
  );
  assert.equal(rejected, null);
});

test('lookupColombiaCompanyByNit consulta RUES, usa caché y tolera caídas de red sin lanzar error', async () => {
  clearRuesCache();
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    return {
      ok: true,
      status: 200,
      json: async () => [
        {
          nit: '890400719',
          numero_identificacion: '890400719',
          codigo_clase_identificacion: '02',
          digito_verificacion: '2',
          razon_social: 'JONAN S.A.S',
          estado_matricula: 'ACTIVA',
          camara_comercio: 'CARTAGENA',
          representante_legal: 'SAER SAKER CLAUDIA PATRICIA',
        },
      ],
    };
  };

  const first = await lookupColombiaCompanyByNit('890400719', mockFetch);
  const second = await lookupColombiaCompanyByNit('890400719', mockFetch);
  assert.equal(calls, 1);
  assert.equal(first.company?.razonSocial, 'JONAN S.A.S');
  assert.equal(second.company?.representanteLegal, 'Saer Saker Claudia Patricia');

  clearRuesCache();
  const offline = await lookupColombiaCompanyByNit('900999888', async () => {
    throw new Error('network down');
  });
  assert.equal(offline.company, null);
  assert.equal(offline.unavailable, true);
});

test('formatColombiaTitle y UI de vista previa con botón Aceptar están presentes en portal.js y portal.css', () => {
  assert.equal(formatColombiaTitle('CAMARA DE COMERCIO DE CARTAGENA'), 'Camara de Comercio de Cartagena');
  const root = path.resolve(__dirname, '..');
  const js = fs.readFileSync(path.join(root, 'public', 'portal.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'public', 'portal.css'), 'utf8');
  assert.match(js, /nit-preview-dialog/);
  assert.match(js, /data-nit-accept/);
  assert.match(js, /Aceptar y llenar campos/);
  assert.match(js, /data-nit-dismiss/);
  assert.match(js, /is-autofilled/);
  assert.match(css, /\.nit-preview-dialog\s*\{/);
  assert.match(css, /input\.is-autofilled\s*\{/);
});
