import { PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import type { User } from './portal.store';
import { accountDocument, invalidAccountDocumentFields, validContactPhone } from './accounts';
import { canonicalOpportunitySolution, isOpportunityWorkflowStage, opportunitySolutions, opportunityToday, parseOpportunityAmount, savedOpportunitySolutions, selectedOpportunitySolutions, validOpportunityDate } from './opportunities';
import {
  accountStatuses,
  allCompulagoStores,
  companyTypes,
  currentPeriod,
  opportunityProfiles,
  verticalSegments,
} from './sections';
import { projectedLevel } from '../loyalty/progress';
import { isPlpHibernating, isPlpOperation } from '../loyalty/plp-access';
import { canCreateCommercialAccount, canEditCommercialOpportunity, canEditCommercialRecord, canViewCommercialTeam, corporateAccessRole, corporateExecutivesSql, executiveOpportunitySql, isB2BStoreExecutive, isCorporateProfile, isManagedCorporateProfile, mustAssignCommercialExecutive, superAdminApproval } from './corporate-profiles';

export class OperationError extends Error {}
function ensure(valid: unknown, message = 'Revisa los campos del formulario.'): asserts valid {
  if (!valid) throw new OperationError(message);
}
export const tiers = ['PLATA', 'ORO', 'DIAMANTE'];
function proposed(value: string) {
  try {
    const json = JSON.parse(value);
    if (json && typeof json === 'object' && !Array.isArray(json)) return json as Record<string, unknown>;
  } catch {}
  throw new OperationError('La solicitud tiene un formato desconocido.');
}

export async function operate(
  db: PoolConnection,
  user: Pick<User, 'id' | 'rol' | 'nombre' | 'perfil_corporativo'>,
  key: string,
  form: Record<string, unknown>,
  ip: string,
) {
  function field(name: string, max = 100, optional = false) {
    const raw = form[name];
    const value = typeof raw === 'string' ? raw.trim() : '';
    ensure((optional || value) && value.length <= max);
    return value;
  }
  function estimatedClosingDate(previous = '') {
    ensure(form.fecha_cierre == null || typeof form.fecha_cierre === 'string', 'Ingresa una fecha estimada de cierre válida.');
    const value = field('fecha_cierre', 10, true);
    const today = opportunityToday();
    if (!value) {
      const preserve = form.quitar_fecha_cierre !== 'on' &&
        (!Object.hasOwn(form, 'fecha_cierre') || previous < today);
      return preserve && validOpportunityDate(previous) ? previous : null;
    }
    ensure(validOpportunityDate(value), 'Ingresa una fecha estimada de cierre válida.');
    ensure(value >= today || value === previous, 'La fecha estimada de cierre debe ser hoy o posterior.');
    return value;
  }
  async function one(sql: string, args: (number | string)[] = []) {
    const [rows] = await db.execute<RowDataPacket[]>(sql, args);
    ensure(rows.length, 'El registro ya no está disponible o no tienes acceso.');
    return rows[0];
  }
  async function write(sql: string, args: (string | number | null)[]) {
    const [result] = await db.execute<ResultSetHeader>(sql, args);
    return result.insertId;
  }
  async function assignedExecutive() {
    const selected = field('asignado', 12, true);
    const id = Number(selected);
    const message = 'Selecciona un ejecutivo corporativo para asignar el registro.';
    ensure(/^\d+$/.test(selected) && Number.isSafeInteger(id) && id > 0 && id !== user.id, message);
    const [[executive]] = await db.execute<RowDataPacket[]>(
      `SELECT id FROM usuarios WHERE id=? AND ${corporateExecutivesSql} FOR UPDATE`, [id],
    );
    ensure(executive, message);
    return id;
  }
  const admin = user.rol === 'ADMIN';
  const support = user.rol === 'SOPORTE';
  const action = field('action');
  const plpActive = !isPlpHibernating();
  ensure(plpActive || !isPlpOperation(key, form), 'El módulo PLP está temporalmente deshabilitado.');
  let id = Number(field('id', 12, true));
  ensure(Number.isSafeInteger(id) && id >= 0);
  const period = currentPeriod();
  async function client(clientId: number) {
    const row = await one(
      "SELECT id,nivel,ventas_h1,ventas_h2,agente_id FROM usuarios WHERE id=? AND rol='CLIENTE' FOR UPDATE",
      [clientId],
    );
    ensure(admin || (support && row.agente_id === user.id), 'Cliente fuera de tu cartera.');
    return row;
  }
  async function applyLevel(row: RowDataPacket, level: unknown) {
    ensure(typeof level === 'string' && tiers.includes(level), 'Selecciona un nivel VIP válido.');
    const total = Number(period.semester === 'H1' ? row.ventas_h1 : row.ventas_h2);
    await write('UPDATE usuarios SET nivel=?,nivel_proyectado=? WHERE id=?', [level, projectedLevel(total, level), row.id]);
  }
  function requestedLevel() {
    ensure(field('tipo') === 'nivel', 'Solo se admiten cambios de nivel VIP.');
    const level = field('nivel');
    ensure(tiers.includes(level), 'Selecciona un nivel VIP válido.');
    return level;
  }
  function requestLevel(row: RowDataPacket, level: string, reason: string) {
    return write(
      "INSERT INTO solicitudes_cambio(usuario_id,solicitante_id,tipo_cambio,valor_anterior,valor_nuevo,estado,comentario_admin) VALUES(?,?,'NIVEL',?,?,'PENDIENTE',?)",
      [row.id, user.id, JSON.stringify({ nivel: row.nivel }), JSON.stringify({ nivel: level }), reason],
    );
  }
  let detail = '';
  if (key === 'leads' && action === 'contactar') {
    const phone = field('telefono', 50).replace(/\D/g, '');
    const email = field('email', 254).toLowerCase();
    ensure(
      /^\d{7,20}$/.test(phone) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      'Revisa el correo y el teléfono.',
    );
    const [recent] = await db.execute<RowDataPacket[]>(
      'SELECT ip,email,created_at>=NOW()-INTERVAL 1 HOUR AS recent FROM leads WHERE (ip=? OR email=?) AND created_at>=NOW()-INTERVAL 1 DAY FOR UPDATE',
      [ip, email],
    );
    for (const matches of [recent.filter((r) => r.ip === ip), recent.filter((r) => r.email === email)]) {
      ensure(
        matches.length < 20 && matches.filter((r) => r.recent).length < 5,
        'Alcanzaste el límite de mensajes. Intenta más tarde.',
      );
    }
    id = await write(
      'INSERT INTO leads(empresa,nit,email,telefono,mensaje,ip,user_agent) VALUES(?,?,?,?,?,?,?)',
      [
        field('empresa'),
        field('nit', 30),
        email,
        phone,
        field('mensaje', 4000),
        ip,
        field('agent', 255, true),
      ],
    );
  } else if (key === 'oportunidades') {
    const isPublic = user.rol === 'PUBLICO';
    ensure(isPublic ? action === 'reportar' : (admin || support) && ['guardar', 'eliminar'].includes(action));
    if (action === 'eliminar') {
      ensure(id);
      const existing = await one(`SELECT id,asesor_id,creada_por,tienda,asignada_por_equipo FROM oportunidades o WHERE id=? AND ${executiveOpportunitySql} FOR UPDATE`, [id]);
      ensure(canEditCommercialOpportunity(user, existing.asesor_id, existing.creada_por, existing.tienda, existing.asignada_por_equipo), 'No tienes permiso para eliminar esta oportunidad.');
      await write('DELETE FROM oportunidades WHERE id=?', [id]);
    } else if (isPublic) {
      const nit = field('nit_cc', 50);
      const company = field('razon_social', 180);
      const contact = field('contacto', 150);
      const phone = field('telefono', 50);
      const email = field('correo', 254).toLowerCase();
      ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Ingresa un correo electrónico válido.');
      const profileVal = field('perfil', 40, true);
      if (profileVal) ensure(opportunityProfiles.includes(profileVal), 'Selecciona un perfil válido.');
      const selectedLines = opportunitySolutions.filter((_, idx) => form['linea_' + idx] === 'on');
      ensure(selectedLines.length > 0, 'Selecciona al menos una línea de solución.');
      const description = field('descripcion', 8000);
      const closeDate = estimatedClosingDate();
      const storeName = field('tienda', 120);
      const advisorName = field('asesor_nombre', 150);
      ensure(allCompulagoStores.includes(storeName), 'Selecciona una tienda válida.');
      const documentKey = accountDocument(nit)?.key ?? null;
      const [matchedClient] = await db.execute<RowDataPacket[]>(
        "SELECT id FROM usuarios WHERE rol='CLIENTE' AND (documento_cuenta=? OR tax_id=? OR email=?) ORDER BY (documento_cuenta=?) DESC LIMIT 1",
        [documentKey, nit, email, documentKey],
      );
      const [linkedAccounts] = matchedClient.length
        ? await db.execute<RowDataPacket[]>("SELECT id FROM usuarios WHERE id=? AND rol='CLIENTE' FOR UPDATE", [matchedClient[0].id])
        : [[]];
      id = await write(
        "INSERT INTO oportunidades(asesor_nombre,tienda,cliente_id,nit_cc,razon_social,contacto,telefono,correo,perfil,lineas_solucion,descripcion,fecha_cierre,estado) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'NUEVA')",
        [advisorName, storeName, linkedAccounts[0]?.id ?? null, nit, company, contact, phone, email,
          profileVal || null, selectedLines.join(', '), description, closeDate],
      );
      detail = company;
    } else {
      const accountId = Number(field('cliente_id', 12, true));
      ensure(Number.isSafeInteger(accountId) && accountId >= 0, 'Selecciona la cuenta asociada.');
      const account = accountId ? await one(
        "SELECT id,agente_id,cuenta_creada_por,asignada_por_equipo,nombre,nombre_empresa,tax_id FROM usuarios WHERE id=? AND rol='CLIENTE' FOR UPDATE",
        [accountId],
      ) : undefined;
      ensure(!account || canViewCommercialTeam(user) || canEditCommercialRecord(user, account.agente_id, account.cuenta_creada_por, account.asignada_por_equipo),
        'La cuenta está fuera de tu cartera.');
      const existing = id
        ? await one(`SELECT asesor_id,creada_por,estado,lineas_solucion,tienda,asignada_por_equipo,cliente_id,nit_cc,razon_social,
          DATE_FORMAT(fecha_cierre,'%Y-%m-%d') fecha_cierre
          FROM oportunidades o WHERE id=? AND ${executiveOpportunitySql} FOR UPDATE`, [id])
        : undefined;
      ensure(!existing || canEditCommercialOpportunity(user, existing.asesor_id, existing.creada_por, existing.tienda, existing.asignada_por_equipo), 'No tienes permiso para editar esta oportunidad.');
      ensure(account || existing?.tienda || existing?.asignada_por_equipo, 'Selecciona la cuenta asociada.');

      const status = field('estado', 30, true);
      ensure(status && (isOpportunityWorkflowStage(status) || existing?.estado === status), 'Selecciona un estado válido.');
      const selected = selectedOpportunitySolutions(form);
      const otherLines = savedOpportunitySolutions(existing?.lineas_solucion).filter((line) =>
        !opportunitySolutions.some((option) => option === canonicalOpportunitySolution(line)),
      );
      ensure(selected.length || otherLines.length, 'Selecciona al menos una solución.');
      const solutions = [...selected, ...otherLines].join(', ');
      ensure(solutions.length <= 500, 'La lista de soluciones supera la longitud permitida.');
      const closeDate = estimatedClosingDate(String(existing?.fecha_cierre ?? ''));
      const estimatedValue = parseOpportunityAmount(field('valor_estimado', 20, true));
      ensure(estimatedValue !== undefined, 'Ingresa un valor en pesos con hasta dos decimales. Ej. 15.000.000,50.');
      const invoiceDate = field('fecha_facturacion', 10, true);
      ensure(!invoiceDate || validOpportunityDate(invoiceDate), 'Ingresa una fecha de facturación válida.');
      const company = account ? account.nombre_empresa || account.nombre : existing?.razon_social;
      const values = [
        account ? accountId : existing?.cliente_id ?? null,
        (account ? account.tax_id : existing?.nit_cc) || '',
        company,
        solutions,
        field('descripcion', 8000),
        estimatedValue,
        closeDate,
        status,
        field('orden_compra', 80, true) || null,
        field('orden_ensamble', 80, true) || null,
        invoiceDate || null,
        field('numero_factura', 80, true) || null,
      ];
      if (existing) {
        await write(
          'UPDATE oportunidades SET cliente_id=?,nit_cc=?,razon_social=?,lineas_solucion=?,descripcion=?,valor_estimado=?,fecha_cierre=?,estado=?,orden_compra=?,orden_ensamble=?,fecha_facturacion=?,numero_factura=?,asesor_id=? WHERE id=?',
          [...values, existing.asesor_id ?? user.id, id],
        );
      } else {
        const b2bStore = isB2BStoreExecutive(user);
        const assignedByTeam = mustAssignCommercialExecutive(user);
        const advisor = assignedByTeam ? await assignedExecutive() : b2bStore ? null : user.id;
        id = await write(
          "INSERT INTO oportunidades(cliente_id,nit_cc,razon_social,lineas_solucion,descripcion,valor_estimado,fecha_cierre,estado,orden_compra,orden_ensamble,fecha_facturacion,numero_factura,asesor_id,creada_por,tienda,asesor_nombre,asignada_por_equipo,contacto,telefono,correo) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'','','')",
          [...values, advisor, user.id, b2bStore ? 'B2B Store' : null, b2bStore ? user.nombre : null, Number(assignedByTeam)],
        );
      }
      detail = company;
    }
  } else if (key === 'clientes' && action === 'ajuste') {
    const row = await client(id);
    const level = requestedLevel();
    detail = field('motivo', 500);
    ensure(detail.length >= 10, 'Escribe un motivo de al menos 10 caracteres.');
    if (support) await requestLevel(row, level, detail);
    else await applyLevel(row, level);
  } else if (key === 'registros' && action === 'solicitar') {
    ensure(admin || support || user.id === 0);
    const role = field('rol');
    const corporate = isManagedCorporateProfile(role);
    const email = field('email', 254).toLowerCase();
    ensure(corporate || (user.id !== 0 && ['CLIENTE', 'SOPORTE'].includes(role)), 'Selecciona un perfil válido.');
    ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    const nit = corporate ? '' : field('nit', 50, role === 'SOPORTE');
    const password = field('password', 72);
    ensure(
      password.length >= 8 &&
        /[A-Za-z]/.test(password) &&
        /\d/.test(password) &&
        Buffer.byteLength(password) <= 72,
      'La contraseña debe tener al menos 8 caracteres, letras y números y hasta 72 bytes.',
    );
    const [existing] = await db.execute<RowDataPacket[]>(
      "SELECT id FROM solicitudes_registro WHERE estado='PENDIENTE' AND (email=? OR (nit_cedula=? AND nit_cedula<>'')) FOR UPDATE",
      [email, nit],
    );
    ensure(!existing.length, 'Ya existe una solicitud pendiente.');
    const [accounts] = await db.execute<RowDataPacket[]>('SELECT id FROM usuarios WHERE email=?', [email]);
    ensure(!accounts.length, 'El correo ya está registrado.');
    id = await write(
      "INSERT INTO solicitudes_registro(nombre_empresa,email,telefono,nit_cedula,password,rol_solicitado,solicitante_id,estado) VALUES(?,?,?,?,?,?,?,'PENDIENTE')",
      [field('nombre'), email, field('telefono', 50), nit, await hash(password, 12), role, user.id || null],
    );
  } else {
    ensure(admin || (key === 'clientes' && !id && action === 'guardar' && canCreateCommercialAccount(user)),
      'No tienes permiso para realizar esta acción.');
    switch (key) {
      case 'registros':
      case 'aprobaciones': {
        const registration = key === 'registros';
        ensure(['APROBADO', 'RECHAZADO', 'guardar', 'eliminar'].includes(action) ||
          (registration && action === superAdminApproval));
        const table = registration ? 'solicitudes_registro' : 'solicitudes_cambio';
        const approvalType = registration ? '' : " AND tipo_cambio='NIVEL'";
        if (action === 'eliminar') {
          ensure(id);
          await one(`SELECT id FROM ${table} WHERE id=?${approvalType} FOR UPDATE`, [id]);
          await write(`DELETE FROM ${table} WHERE id=?`, [id]);
          break;
        }
        if (action === 'guardar') {
          if (registration) {
            ensure(id);
            await one("SELECT id FROM solicitudes_registro WHERE id=? AND estado='PENDIENTE' FOR UPDATE", [id]);
            const role = field('rol');
            const corporate = isCorporateProfile(role);
            const email = field('email', 254).toLowerCase();
            ensure((corporate || ['CLIENTE', 'SOPORTE'].includes(role)) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
            const nit = corporate ? '' : field('nit', 50, role === 'SOPORTE');
            await write(
              'UPDATE solicitudes_registro SET nombre_empresa=?,nit_cedula=?,email=?,telefono=?,rol_solicitado=? WHERE id=?',
              [field('nombre'), nit, email, field('telefono', 50, true), role, id],
            );
          } else if (id) {
            await one(`SELECT id FROM solicitudes_cambio WHERE id=?${approvalType} FOR UPDATE`, [id]);
            detail = field('motivo', 500);
            await write('UPDATE solicitudes_cambio SET comentario_admin=? WHERE id=?', [detail, id]);
          } else {
            const row = await client(Number(field('cliente')));
            const level = requestedLevel();
            detail = field('motivo', 500);
            id = await requestLevel(row, level, detail);
          }
          break;
        }
        const pending = await one(`SELECT * FROM ${table} WHERE id=? AND estado='PENDIENTE'${approvalType} FOR UPDATE`, [
          id,
        ]);
        const approved = action === 'APROBADO' || action === superAdminApproval;
        if (approved) {
          if (registration) {
            const profile = isCorporateProfile(pending.rol_solicitado) ? pending.rol_solicitado : null;
            const role = profile ? corporateAccessRole(profile) : pending.rol_solicitado;
            ensure(
              (profile || ['CLIENTE', 'SOPORTE'].includes(role)) && pending.password,
              'Se requiere una solicitud con contraseña y perfil válido.',
            );
            ensure((role === 'ADMIN') === (action === superAdminApproval), 'Confirma el perfil indicado en la solicitud.');
            const [agent] = await db.execute<RowDataPacket[]>(
              "SELECT id FROM usuarios WHERE id=? AND rol='SOPORTE'",
              [pending.solicitante_id],
            );
            await write(
              "INSERT INTO usuarios(nombre,email,telefono,tax_id,password,rol,perfil_corporativo,nivel,agente_id) VALUES(?,?,?,?,?,?,?,'PLATA',?)",
              [
                pending.nombre_empresa,
                pending.email,
                pending.telefono,
                pending.nit_cedula,
                pending.password,
                role,
                profile,
                role === 'CLIENTE' ? (agent[0]?.id ?? null) : null,
              ],
            );
          } else {
            const row = await client(pending.usuario_id);
            const changes = proposed(pending.valor_nuevo);
            if (pending.valor_anterior) {
              const before = proposed(pending.valor_anterior);
              ensure(!Object.hasOwn(before, 'nivel') || before.nivel === row.nivel,
                'El cliente cambió de nivel desde la solicitud. Revisa los valores antes de continuar.');
            }
            await applyLevel(row, changes.nivel);
          }
        }
        const resolution = registration
          ? 'approved_by=?,approved_at=NOW()'
          : 'aprobado_por_id=?,fecha_resolucion=NOW()';
        await write(`UPDATE ${table} SET estado=?,${resolution} WHERE id=?`, [approved ? 'APROBADO' : action, user.id, id]);
        break;
      }
      case 'usuarios': {
        ensure(['guardar', 'eliminar'].includes(action));
        if (action === 'eliminar') {
          ensure(id);
          ensure(id !== user.id, 'No puedes eliminar tu propia cuenta.');
          await one("SELECT id FROM usuarios WHERE id=? AND rol IN ('ADMIN','SOPORTE') FOR UPDATE", [id]);
          const [hasClients] = await db.execute<RowDataPacket[]>(
            "SELECT id FROM usuarios WHERE rol='CLIENTE' AND agente_id=? LIMIT 1 FOR UPDATE",
            [id],
          );
          const [hasTickets] = await db.execute<RowDataPacket[]>(
            'SELECT id FROM tickets WHERE soporte_id=? LIMIT 1 FOR UPDATE',
            [id],
          );
          ensure(
            !hasClients.length && !hasTickets.length,
            'Reasigna las cuentas y tickets antes de eliminar este usuario.',
          );
          await write('DELETE FROM respuestas_rapidas WHERE user_id=?', [id]);
          await write('DELETE FROM notificaciones WHERE usuario_id=?', [id]);
          await write('DELETE FROM usuarios WHERE id=?', [id]);
          break;
        }
        const selection = field('rol');
        const profile = isCorporateProfile(selection) ? selection : null;
        const role = profile ? corporateAccessRole(profile) : selection;
        ensure(['ADMIN', 'SOPORTE'].includes(role), 'Selecciona un rol válido.');
        if (id === user.id) ensure(role === 'ADMIN', 'No puedes cambiar tu propio rol de administrador.');
        const assigned = Number(field('asignado', 12, true)) || null;
        if (assigned) await one('SELECT id FROM departamentos WHERE id=? FOR UPDATE', [assigned]);
        const email = field('email', 254);
        ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
        const params = [field('nombre'), email, field('telefono', 50, true), role, profile, assigned];
        if (id) {
          await one("SELECT id FROM usuarios WHERE id=? AND rol IN ('ADMIN','SOPORTE') FOR UPDATE", [id]);
          const nextPassword = field('password', 72, true);
          if (nextPassword) {
            ensure(
              nextPassword.length >= 8 &&
                /[A-Za-z]/.test(nextPassword) &&
                /\d/.test(nextPassword) &&
                Buffer.byteLength(nextPassword) <= 72,
              'La contraseña debe tener al menos 8 caracteres, letras y números y hasta 72 bytes.',
            );
            await write(
              'UPDATE usuarios SET nombre=?,email=?,telefono=?,rol=?,perfil_corporativo=?,departamento_id=?,password=? WHERE id=?',
              [...params, await hash(nextPassword, 12), id],
            );
          } else {
            await write(
              'UPDATE usuarios SET nombre=?,email=?,telefono=?,rol=?,perfil_corporativo=?,departamento_id=? WHERE id=?',
              [...params, id],
            );
          }
        } else {
          const password = field('password', 72);
          ensure(
            password.length >= 8 &&
              /[A-Za-z]/.test(password) &&
              /\d/.test(password) &&
              Buffer.byteLength(password) <= 72,
          );
          id = await write(
            "INSERT INTO usuarios(nombre,email,telefono,rol,perfil_corporativo,departamento_id,nivel,password) VALUES(?,?,?,?,?,?,'PLATA',?)",
            [...params, await hash(password, 12)],
          );
        }
        break;
      }
      case 'clientes':
      case 'agentes': {
        ensure(['guardar', 'eliminar'].includes(action));
        const customer = key === 'clientes';
        const role = customer ? 'CLIENTE' : 'SOPORTE';
        if (action === 'eliminar') {
          ensure(id);
          await one('SELECT id FROM usuarios WHERE id=? AND rol=? FOR UPDATE', [id, role]);
          if (customer) {
            const [hasSales] = await db.execute<RowDataPacket[]>(
              'SELECT id FROM compras WHERE cliente_id=? LIMIT 1 FOR UPDATE',
              [id],
            );
            const [hasTickets] = await db.execute<RowDataPacket[]>(
              'SELECT id FROM tickets WHERE usuario_id=? LIMIT 1 FOR UPDATE',
              [id],
            );
            ensure(
              !hasSales.length && !hasTickets.length,
              'No se puede eliminar un cliente con compras o tickets registrados.',
            );
            const [opportunities] = await db.execute<RowDataPacket[]>(
              'SELECT id FROM oportunidades WHERE cliente_id=? LIMIT 1 FOR UPDATE',
              [id],
            );
            ensure(!opportunities.length, 'Reasigna las oportunidades asociadas antes de eliminar esta cuenta.');
            await write('DELETE FROM usuario_beneficios WHERE usuario_id=?', [id]);
            await write('DELETE FROM solicitudes_cambio WHERE usuario_id=?', [id]);
            await write('DELETE FROM sales_history WHERE cliente_id=?', [id]);
            await write('DELETE FROM cuenta_contactos WHERE cuenta_id=?', [id]);
          } else {
            const [hasClients] = await db.execute<RowDataPacket[]>(
              "SELECT id FROM usuarios WHERE rol='CLIENTE' AND agente_id=? LIMIT 1 FOR UPDATE",
              [id],
            );
            const [hasTickets] = await db.execute<RowDataPacket[]>(
              'SELECT id FROM tickets WHERE soporte_id=? LIMIT 1 FOR UPDATE',
              [id],
            );
            ensure(
              !hasClients.length && !hasTickets.length,
              'Reasigna los clientes y tickets antes de eliminar el agente.',
            );
            await write('DELETE FROM respuestas_rapidas WHERE user_id=?', [id]);
          }
          await write('DELETE FROM notificaciones WHERE usuario_id=?', [id]);
          await write('DELETE FROM usuarios WHERE id=?', [id]);
          break;
        }
        const assignedByTeam = customer && !id && mustAssignCommercialExecutive(user);
        const assigned = assignedByTeam ? await assignedExecutive() : admin ? Number(field('asignado', 12, true)) || null : user.id;
        if (assigned && admin)
          await one(
            customer
              ? "SELECT id FROM usuarios WHERE rol='SOPORTE' AND id=? FOR UPDATE"
              : 'SELECT id FROM departamentos WHERE id=? FOR UPDATE',
            [assigned],
          );
        const column = customer ? 'agente_id' : 'departamento_id';
        const existing = id
          ? await one('SELECT id,email,tax_id,tipo_cuenta FROM usuarios WHERE id=? AND rol=? FOR UPDATE', [id, role])
          : undefined;
        const creatingAccount = customer && !id;
        const email = admin ? field('email', 254, customer).toLowerCase() || (customer ? existing?.email : null) || null : null;
        ensure(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Ingresa un correo de acceso válido.');
        const companyName = customer ? field('nombre_empresa', 180, !creatingAccount) || null : null;
        const contact = creatingAccount
          ? {
              name: field('contacto_nombre', 150, true),
              phone: field('contacto_telefono', 50, true),
              email: field('contacto_correo', 254, true).toLowerCase(),
              role: admin ? field('contacto_cargo', 80, true) || null : null,
            }
          : null;
        if (contact) {
          ensure(!contact.phone || validContactPhone(contact.phone), 'Ingresa un teléfono válido para el contacto.');
          ensure(!contact.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email), 'Ingresa un correo válido para el contacto.');
        }
        const params = [
          creatingAccount ? companyName : field('nombre', customer ? 180 : 100),
          email,
          contact?.phone ?? field('telefono', 50, true),
          assigned,
        ];
        const crm = customer
          ? (() => {
              const nit = field('tax_id', 50, true);
              const digit = form.tax_id_dv;
              const document = accountDocument(nit, digit);
              const unchanged = !creatingAccount && nit === (existing?.tax_id ?? '') && (digit === undefined || digit === '');
              ensure(unchanged || document, invalidAccountDocumentFields);
              const compType = field('tipo_empresa', 40, !creatingAccount) || null;
              const segment = field('segmento_vertical', 40, !creatingAccount) || null;
              const source = admin ? field('fuente_contacto', 100, true) || null : null;
              const status = field('tipo_cuenta', 40, !creatingAccount) || null;
              const tags = admin ? field('etiquetas', 500, true) || null : null;
              if (compType) ensure(companyTypes.includes(compType), 'Tipo de empresa no válido.');
              if (segment) ensure(verticalSegments.includes(segment), 'Segmento vertical no válido.');
              if (status) {
                ensure(accountStatuses.includes(status) || status === existing?.tipo_cuenta, 'Estado de cuenta no válido.');
              }
              return [companyName, document?.formatted ?? (nit || null), compType, segment, source, status, tags];
            })()
          : [];
        const nextPassword = admin ? field('password', 72, customer || Boolean(id)) : '';
        if (customer) {
          ensure(!nextPassword || email, 'Indica el correo para activar el acceso al portal.');
          ensure(!email || existing?.email || nextPassword, 'Define una contraseña para activar el acceso al portal.');
        }
        if (nextPassword) {
          ensure(
            nextPassword.length >= 8 &&
              /[A-Za-z]/.test(nextPassword) &&
              /\d/.test(nextPassword) &&
              Buffer.byteLength(nextPassword) <= 72,
            'La contraseña debe tener al menos 8 caracteres, letras y números y hasta 72 bytes.',
          );
        }
        if (id) {
          const crmSql = customer
            ? ',nombre_empresa=?,tax_id=?,tipo_empresa=?,segmento_vertical=?,fuente_contacto=?,tipo_cuenta=?,etiquetas=?'
            : '';
          if (nextPassword) {
            await write(
              `UPDATE usuarios SET nombre=?,email=?,telefono=?,${column}=?${crmSql},password=? WHERE id=?`,
              [...params, ...crm, await hash(nextPassword, 12), id],
            );
          } else {
            await write(`UPDATE usuarios SET nombre=?,email=?,telefono=?,${column}=?${crmSql} WHERE id=?`, [
              ...params,
              ...crm,
              id,
            ]);
          }
        } else {
          const passwordHash = await hash(nextPassword || randomUUID(), 12);
          if (contact) {
            id = await write(
              `INSERT INTO usuarios(nombre,email,telefono,${column},nombre_empresa,tax_id,tipo_empresa,segmento_vertical,fuente_contacto,tipo_cuenta,etiquetas,cuenta_creada_por,rol,nivel,password,asignada_por_equipo) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'PLATA',?,?)`,
              [...params, ...crm, user.id, role, passwordHash, Number(assignedByTeam)],
            );
            if (contact.name || contact.phone || contact.email || contact.role) {
              await write(
                'INSERT INTO cuenta_contactos(cuenta_id,nombre,telefono,correo,cargo) VALUES(?,?,?,?,?)',
                [id, contact.name, contact.phone || null, contact.email || null, contact.role],
              );
            }
          } else {
            id = await write(
              `INSERT INTO usuarios(nombre,email,telefono,${column},rol,nivel,password) VALUES(?,?,?,?,?,'PLATA',?)`,
              [...params, role, passwordHash],
            );
          }
        }
        if (customer && admin && plpActive) {
          await write('DELETE FROM usuario_beneficios WHERE usuario_id=?', [id]);
          const [items] = await db.query<RowDataPacket[]>('SELECT id FROM beneficios');
          for (const item of items)
            if (form['beneficio_' + item.id] === 'on')
              await write('INSERT INTO usuario_beneficios(usuario_id,beneficio_id) VALUES(?,?)', [
                id,
                item.id,
              ]);
        }
        break;
      }
      case 'auditoria': {
        ensure(['guardar', 'eliminar'].includes(action));
        if (action === 'eliminar') {
          ensure(id);
          await one('SELECT id FROM audit_logs WHERE id=? FOR UPDATE', [id]);
          await write('DELETE FROM audit_logs WHERE id=?', [id]);
          break;
        }
        const desc = field('descripcion', 255);
        if (id) {
          await one('SELECT id FROM audit_logs WHERE id=? FOR UPDATE', [id]);
          await write('UPDATE audit_logs SET description=? WHERE id=?', [desc, id]);
        } else {
          const event = field('evento', 60).toUpperCase();
          id = await write(
            'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
            [user.id, event, desc, ip],
          );
        }
        break;
      }
      case 'departamentos':
      case 'catalogo':
      case 'noticias': {
        ensure(['guardar', 'eliminar'].includes(action));
        const table = key === 'catalogo' ? 'beneficios' : key;
        if (id) await one(`SELECT id FROM ${table} WHERE id=? FOR UPDATE`, [id]);
        if (action === 'eliminar') {
          ensure(id);
          if (key === 'catalogo') {
            await write('DELETE FROM beneficios_nivel WHERE beneficio_id=?', [id]);
            await write('DELETE FROM usuario_beneficios WHERE beneficio_id=?', [id]);
          }
          if (key === 'departamentos') {
            const [members] = await db.execute<RowDataPacket[]>(
              'SELECT id FROM usuarios WHERE departamento_id=? FOR UPDATE',
              [id],
            );
            ensure(!members.length, 'Reasigna los agentes antes de eliminar el departamento.');
            const [queued] = await db.execute<RowDataPacket[]>(
              'SELECT id FROM tickets WHERE departamento_id=? LIMIT 1 FOR UPDATE',
              [id],
            );
            ensure(!queued.length, 'Reasigna los tickets antes de eliminar el departamento.');
          }
          await write(`DELETE FROM ${table} WHERE id=?`, [id]);
          break;
        }
        if (key === 'noticias') {
          const status = field('estado');
          ensure(['publicado', 'borrador'].includes(status));
          const values = [
            field('titulo', 180),
            field('categoria', 80),
            field('resumen', 1000, true),
            field('contenido', 15000),
            status,
          ];
          if (id)
            await write(
              'UPDATE noticias SET titulo=?,categoria=?,resumen=?,contenido=?,estado=? WHERE id=?',
              [...values, id],
            );
          else
            id = await write(
              'INSERT INTO noticias(titulo,categoria,resumen,contenido,estado,slug) VALUES(?,?,?,?,?,?)',
              [...values, randomUUID()],
            );
        } else if (key === 'catalogo') {
          const values = [field('nombre'), field('descripcion', 1000, true), field('icono', 100, true)];
          if (id)
            await write('UPDATE beneficios SET nombre=?,descripcion=?,icono=? WHERE id=?', [...values, id]);
          else id = await write('INSERT INTO beneficios(nombre,descripcion,icono) VALUES(?,?,?)', values);
          await write('DELETE FROM beneficios_nivel WHERE beneficio_id=?', [id]);
          for (const level of tiers)
            if (form[level] === 'on')
              await write('INSERT INTO beneficios_nivel(beneficio_id,nivel) VALUES(?,?)', [id, level]);
        } else if (id) await write('UPDATE departamentos SET nombre=? WHERE id=?', [field('nombre'), id]);
        else id = await write('INSERT INTO departamentos(nombre) VALUES(?)', [field('nombre')]);
        break;
      }
      default:
        throw new OperationError('Acción no disponible.');
    }
  }
  await write('INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)', [
    user.id || null,
    (key + '_' + action).toUpperCase(),
    `${key} #${id} · ${action} ${detail}`.slice(0, 255),
    ip,
  ]);
  return id;
}
