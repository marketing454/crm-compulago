import { isUtf8 } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import type { PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type { FastifyRequest } from 'fastify';
import type { Ticket, User } from './portal.store';
import { categories, states, isClosed } from './sections';
import { OperationError } from './operations';
import { commercialAccountOwnerSql, isCommercialExecutive } from './corporate-profiles';

export const targets = ['Técnico', 'Garantía', 'Fábrica'];
export const maxFile = 5 * 1024 * 1024;
type Upload = { name: string; mime: string; filename: string; data: Buffer };
type Fields = Record<string, unknown>;

function requireInput(condition: unknown, message = 'Revisa los campos obligatorios.'): asserts condition {
  if (!condition) throw new OperationError(message);
}

async function validateFile(name: string, data: Buffer): Promise<Upload> {
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(data).catch(() => undefined);
  const ext = name
    .split('.')
    .pop()
    ?.toLowerCase()
    .replace(/^jpeg$/, 'jpg');
  requireInput(
    ext && ['jpg', 'png', 'webp', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt'].includes(ext),
    'Formato de archivo no admitido.',
  );
  let mime = detected?.mime;
  if (ext === 'txt' && !detected && !data.includes(0) && isUtf8(data)) {
    mime = 'text/plain';
  } else if (detected?.ext === 'cfb' && ['doc', 'xls'].includes(ext)) {
    mime = ext === 'doc' ? 'application/msword' : 'application/vnd.ms-excel';
  } else requireInput(detected?.ext === ext, 'El contenido del archivo no coincide con su extensión.');
  requireInput(data.length && mime && name.length <= 255, 'Archivo vacío o inválido.');
  return { name, mime, filename: randomUUID() + '.' + ext, data };
}

export async function ticketInput(request: FastifyRequest) {
  const files: Upload[] = [];
  if (!request.isMultipart()) return { fields: (request.body ?? {}) as Fields, files };
  const fields: Fields = Object.create(null);
  for await (const part of request.parts()) {
    if (part.type === 'field') {
      requireInput(!part.valueTruncated);
      fields[part.fieldname] = part.value;
    } else {
      const buffer = await part.toBuffer();
      if (part.filename) files.push(await validateFile(part.filename, buffer));
    }
  }
  return { fields, files };
}

export function ticketScope(user: User) {
  if (user.rol === 'ADMIN') return { where: '1=1', args: [] };
  if (user.rol === 'SOPORTE') {
    const where = '(t.soporte_id=? OR c.agente_id=? OR t.soporte_id IS NULL)';
    return isCommercialExecutive(user)
      ? { where: where + ' AND ' + commercialAccountOwnerSql(user, 'c') + '=?', args: [user.id, user.id, user.id] }
      : { where, args: [user.id, user.id] };
  }
  return { where: 't.usuario_id=?', args: [user.id] };
}
export function evidence(ticket: Ticket): string[] {
  return String(ticket.evidencia ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

export async function updateTicket(
  db: PoolConnection,
  user: User,
  route: string,
  fields: Fields,
  files: Upload[],
  ip: string,
  notices: { recipient: number; message: string }[],
) {
  const staff = user.rol !== 'CLIENTE';
  const admin = user.rol === 'ADMIN';
  const text = (key: string) => (typeof fields[key] === 'string' ? fields[key].trim() : '');
  const action = text('action') || 'respuesta';
  const content = text('contenido');
  const state = text('estado');
  const subject = text('asunto'),
    category = text('categoria'),
    description = text('descripcion');
  const serial = text('serial');
  let id = Number(route);
  const run = async (sql: string, values: (string | number | null | Buffer)[]) => {
    const [result] = await db.execute<ResultSetHeader>(sql, values);
    return result.insertId;
  };
  async function get(sql: string, values: number[]) {
    const [rows] = await db.execute<RowDataPacket[]>(sql, values);
    requireInput(rows.length, 'Registro no disponible.');
    return rows[0];
  }
  const log = (message: string) =>
    run('INSERT INTO ticket_seguimiento(ticket_id,usuario_id,contenido) VALUES(?,?,?)', [
      id,
      user.id,
      message,
    ]);
  async function saveFiles(post?: number) {
    for (const file of files) {
      await run('INSERT INTO ticket_archivos(filename,ticket_id,original_name,contenido) VALUES(?,?,?,?)', [
        file.filename,
        id,
        file.name,
        file.data,
      ]);
      if (post)
        await run(
          'INSERT INTO ticket_seguimiento_adjuntos(seguimiento_id,filename,original_name,mime,size) VALUES(?,?,?,?,?)',
          [post, file.filename, file.name, file.mime, file.data.length],
        );
    }
  }
  const notify = (recipient: number, message: string) => {
    notices.push({ recipient, message });
    return run('INSERT INTO notificaciones(usuario_id,mensaje) VALUES(?,?)', [
      recipient,
      `Ticket #${id} · ${message}`,
    ]);
  };
  const audit = (event: string) =>
    run('INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)', [
      user.id,
      'TICKET_' + event.toUpperCase(),
      `Ticket #${id} · ${event}`,
      ip,
    ]);
  if (route === 'nuevo' || action === 'editar') {
    requireInput(
      subject &&
        subject.length <= 150 &&
        description &&
        description.length <= 8000 &&
        categories.includes(category) &&
        serial.length <= 100 &&
        !/[\r\n\]]/.test(serial),
    );
  }
  if (route === 'nuevo') {
    let clientId = user.id;
    let supportId: number | null = null;
    let deptId: number | null = null;
    if (staff) {
      clientId = Number(text('cliente'));
      requireInput(Number.isSafeInteger(clientId) && clientId > 0, 'Selecciona un cliente.');
      const executive = isCommercialExecutive(user);
      const client = await get(
        "SELECT c.id,c.agente_id,a.departamento_id FROM usuarios c LEFT JOIN usuarios a ON a.id=c.agente_id AND a.rol='SOPORTE' WHERE c.id=? AND c.rol='CLIENTE'" +
          (admin ? '' : ' AND c.agente_id=?') +
          (executive ? ' AND ' + commercialAccountOwnerSql(user, 'c') + '=?' : '') +
          ' FOR UPDATE',
        [clientId, ...(admin ? [] : [user.id]), ...(executive ? [user.id] : [])],
      );
      supportId = client.agente_id ?? (admin ? null : user.id);
      deptId = client.departamento_id ?? null;
    } else {
      const client = await get(
        "SELECT c.agente_id,a.departamento_id FROM usuarios c JOIN usuarios a ON a.id=c.agente_id AND a.rol='SOPORTE' WHERE c.id=? FOR UPDATE",
        [user.id],
      );
      supportId = client.agente_id;
      deptId = client.departamento_id;
    }
    id = await run(
      "INSERT INTO tickets(usuario_id,soporte_id,departamento_id,asunto,categoria,descripcion,evidencia,estado,creado_en,actualizado_en) VALUES(?,?,?,?,?,?,?,'ABIERTO',NOW(),NOW())",
      [
        clientId,
        supportId,
        deptId,
        subject,
        category,
        (serial ? '[SERVICETAG/SERIAL: ' + serial + ']\n\n' : '') + description,
        files.map((f) => f.filename).join(','),
      ],
    );
    await saveFiles();
    await notify(clientId, staff ? 'Se creó un ticket para tu cuenta' : 'Recibimos tu solicitud de soporte');
    if (supportId && supportId !== user.id) await notify(supportId, 'Nueva solicitud de soporte');
    await audit('crear');
    return id;
  }
  requireInput(Number.isSafeInteger(id) && id > 0);
  const scope = ticketScope(user);
  const ticket = await get(
    `SELECT t.* FROM tickets t JOIN usuarios c ON c.id=t.usuario_id WHERE t.id=? AND ${scope.where} FOR UPDATE`,
    [id, ...scope.args],
  );
  requireInput(
    staff || (!isClosed(ticket.estado) && action === 'respuesta' && !state),
    'No puedes modificar este ticket.',
  );
  if (action === 'eliminar') {
    requireInput(admin);
    await run(
      'DELETE a FROM ticket_seguimiento_adjuntos a JOIN ticket_seguimiento s ON s.id=a.seguimiento_id WHERE s.ticket_id=?',
      [id],
    );
    await run('DELETE FROM ticket_seguimiento WHERE ticket_id=?', [id]);
    await run('DELETE FROM tickets WHERE id=?', [id]);
    await audit(action);
    return null;
  }
  if (action === 'respuesta') {
    requireInput(
      (content || state) &&
        content.length <= 8000 &&
        (!state || states.includes(state)) &&
        (!files.length || content),
      'Escribe un mensaje para adjuntar archivos.',
    );
    if (content) {
      const post = await log(content);
      await saveFiles(post);
      const recipient = staff ? ticket.usuario_id : ticket.soporte_id;
      if (recipient) await notify(recipient, 'Nuevo seguimiento');
    }
    if (state && state !== ticket.estado) {
      const destination = text('destino');
      if (state === 'ESCALADO')
        requireInput(targets.includes(destination), 'Selecciona el destino del escalamiento.');
      const change =
        `Estado: ${ticket.estado} → ${state}` + (state === 'ESCALADO' ? ' · ' + destination : '');
      await log(change);
      await notify(ticket.usuario_id, change);
      await run('UPDATE tickets SET estado=? WHERE id=?', [state, id]);
    }
  } else if (action === 'editar') {
    await run('UPDATE tickets SET asunto=?,categoria=?,descripcion=? WHERE id=?', [
      subject,
      category,
      description,
      id,
    ]);
    await log('Se actualizaron los datos del ticket.');
  } else if (action === 'departamento') {
    const department = await get('SELECT id,nombre FROM departamentos WHERE id=? FOR UPDATE', [
      Number(text('departamento')),
    ]);
    await run('UPDATE tickets SET departamento_id=?,soporte_id=NULL WHERE id=?', [department.id, id]);
    await log('Enviado a la cola de ' + department.nombre);
  } else if (action === 'agente' || action === 'tomar') {
    if (action === 'tomar')
      requireInput(!ticket.soporte_id && user.rol === 'SOPORTE', 'El ticket ya tiene agente.');
    const agent = await get(
      "SELECT id,nombre,departamento_id FROM usuarios WHERE rol='SOPORTE' AND id=? FOR UPDATE",
      [action === 'tomar' ? user.id : Number(text('agente'))],
    );
    const transfer = action === 'agente' && fields.transferir === 'on';
    await run('UPDATE tickets SET soporte_id=?,departamento_id=? WHERE id=?', [
      agent.id,
      agent.departamento_id,
      id,
    ]);
    if (transfer) await run('UPDATE usuarios SET agente_id=? WHERE id=?', [agent.id, ticket.usuario_id]);
    await log('Ticket asignado a ' + agent.nombre + (transfer ? ' con traslado del cliente.' : '.'));
    if (agent.id !== user.id) await notify(agent.id, 'Ticket asignado');
  } else throw new OperationError('Acción desconocida.');
  await run('UPDATE tickets SET actualizado_en=NOW() WHERE id=?', [id]);
  await audit(action);
  return id;
}
