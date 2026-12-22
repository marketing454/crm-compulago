const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ticketInput, updateTicket } = require('../dist/portal/ticket-actions');
const { OperationError } = require('../dist/portal/operations');

test('rechaza archivos que no corresponden al formato declarado', async () => {
  const request = {
    isMultipart: () => true,
    async *parts() {
      yield {
        type: 'file',
        filename: 'documento.pdf',
        toBuffer: async () => Buffer.from('Texto sin firma PDF'),
      };
    },
  };
  await assert.rejects(ticketInput(request), OperationError);
});

test('un cliente no puede responder a un ticket finalizado ni cambiar estados', async () => {
  for (const estado of ['FINALIZADO', 'CERRADO', 'ABIERTO']) {
    const db = {
      execute: async (sql) => {
        assert.match(sql, /t.usuario_id=\? FOR UPDATE/);
        return [[{ id: 20, estado, usuario_id: 5 }]];
      },
    };
    const fields = {
      contenido: 'Solicitud',
      estado: estado === 'ABIERTO' ? 'ESCALADO' : '',
    };
    await assert.rejects(
      updateTicket(
        db,
        { rol: 'CLIENTE', id: 5 },
        '20',
        fields,
        [],
        'localhost',
        [],
      ),
      OperationError,
    );
  }
});

test('tomar un ticket exige que siga sin asignar al bloquearlo', async () => {
  const db = {
    execute: async (sql) => {
      assert.match(sql, /FOR UPDATE/);
      return [[{ id: 20, estado: 'ABIERTO', soporte_id: 22 }]];
    },
  };
  await assert.rejects(
    updateTicket(
      db,
      { rol: 'SOPORTE', id: 7 },
      '20',
      { action: 'tomar' },
      [],
      'localhost',
      [],
    ),
    OperationError,
  );
});
