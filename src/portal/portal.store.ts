import { operate, OperationError } from './operations';
import { DatabaseSessions } from './database-sessions';
import { readFileSync } from 'node:fs';
import { ticketScope, updateTicket } from './ticket-actions';
import { createTransport } from 'nodemailer';
import { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { createHash, randomBytes } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { createPool, Pool, RowDataPacket } from 'mysql2/promise';
import { accountDocument, invalidAccountDocumentFields, validContactPhone } from './accounts';
import { accountStatuses, commercialOpportunityAccount, companyTypes, contactRoles, segmentLabels, verticalSegments } from './sections';
import { OpportunityStage, forecastStageStates, isOpportunityWorkflowStage, opportunityAge, opportunityBillingDay, opportunityCreatedDay, opportunityWorkflow, parseOpportunityAmount, validOpportunityDate } from './opportunities';
import { type ActivityStatus, type CalendarActivity, type ForecastMilestone, isActivityStatus, parseActivityForm } from './calendar';
import { crmEnv } from '../runtime-config';
import { canManageCommercialGoals, canViewCommercialTeam, commercialAccountOwnerId, commercialAccountOwnerSql, commercialOpportunityOwnerSql, corporateExecutivesSql, executiveOpportunitySql, isCommercialExecutive, isSuperAdmin, pendingStoreOpportunitySql, staffProfileLabel, type ManagedCorporateProfile } from './corporate-profiles';
import { canSeeAccounts, canSeeOpportunities, canVisitModulePath, hiddenProfileSections } from './module-access';

export interface User extends RowDataPacket {
  id: number;
  nombre: string;
  email: string | null;
  rol: string;
  perfil_corporativo?: string | null;
  secciones_ocultas?: readonly string[];
  nivel: string | null;
  agente_id: number | null;
}

export interface Ticket extends RowDataPacket {
  id: number;
  asunto: string;
  estado: string;
  descripcion: string;
  actualizado_en: string | null;
}

export interface Benefit extends RowDataPacket {
  id: number;
  nombre: string;
  descripcion: string | null;
}

const userFields =
  'id, nombre, email, telefono, tax_id, rol, perfil_corporativo, nivel, agente_id, departamento_id, nivel_proyectado';

export function validPassword(password: string) {
  return (
    password.length >= 8 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password) &&
    Buffer.byteLength(password) <= 72
  );
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function credentialVersion(passwordHash: string) {
  return hashToken(passwordHash);
}

@Injectable()
export class PortalStore implements OnApplicationShutdown {
  private readonly logger = new Logger(PortalStore.name);
  private readonly pool?: Pool;

  constructor() {
    const database = crmEnv('DB_NAME');
    const user = crmEnv('DB_USER');
    const ca = crmEnv('DB_TLS_CA');
    if (database && user) {
      this.pool = createPool({
        host: crmEnv('DB_HOST') || '127.0.0.1',
        port: Number(crmEnv('DB_PORT') ?? 3306),
        database,
        user,
        password: crmEnv('DB_PASSWORD'),
        connectionLimit: 5,
        queueLimit: 20,
        connectTimeout: 3000,
        dateStrings: true,
        charset: 'utf8mb4',
        ...(ca ? { ssl: {
          ca: readFileSync(ca, 'utf8'),
          rejectUnauthorized: true,
          verifyIdentity: true,
        } } : {}),
      });
    }
  }

  sessions() {
    if (!this.pool) throw new Error('Configura la base de datos del portal.');
    return new DatabaseSessions(this.pool);
  }

  async readiness(withSessions: boolean) {
    const [assemblyOrder] = await this.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oportunidades' AND COLUMN_NAME='orden_ensamble'",
    );
    if (!assemblyOrder) {
      try {
        await this.query('ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS orden_ensamble VARCHAR(80) NULL AFTER orden_compra');
      } catch {
        throw new Error('Aplica orden-ensamble-oportunidades.sql para habilitar el campo orden_ensamble en oportunidades.');
      }
    }
    const [lossReasonCol] = await this.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oportunidades' AND COLUMN_NAME='motivo_perdida'",
    );
    if (!lossReasonCol) {
      try {
        await this.query('ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS motivo_perdida TEXT NULL AFTER numero_factura');
      } catch {
        throw new Error('Aplica motivo-perdida-oportunidades.sql para habilitar el campo motivo_perdida en oportunidades.');
      }
    }
    await this.query("SELECT c.documento_cuenta, c.perfil_corporativo, c.cuenta_creada_por, o.creada_por, o.orden_compra, o.orden_ensamble, o.fecha_facturacion, o.numero_factura, o.motivo_perdida, t.contenido, r.token_hash FROM usuarios c JOIN oportunidades o JOIN cuenta_contactos cc JOIN ticket_archivos t JOIN password_resets r LIMIT 0");
    const [optionalClosing] = await this.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oportunidades' AND COLUMN_NAME='fecha_cierre' AND IS_NULLABLE='YES'",
    );
    if (!optionalClosing) {
      try {
        await this.query('ALTER TABLE oportunidades MODIFY COLUMN fecha_cierre DATE NULL');
      } catch {
        throw new Error('Aplica cierre-opcional-oportunidades.sql para permitir oportunidades sin fecha de cierre.');
      }
    }
    await this.query('SELECT perfil,secciones_ocultas FROM crm_perfil_visibilidad LIMIT 0');
    await this.query('SELECT destinatario_id,monto,venta_total_erp FROM crm_metas_comerciales LIMIT 0');
    await this.query('SELECT u.asignada_por_equipo,o.asignada_por_equipo FROM usuarios u JOIN oportunidades o LIMIT 0');
    const [activitiesTable] = await this.query(
      "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='crm_actividades'",
    );
    if (!activitiesTable) {
      try {
        await this.query(`CREATE TABLE IF NOT EXISTS crm_actividades (
          id INT AUTO_INCREMENT PRIMARY KEY,
          titulo VARCHAR(180) NOT NULL,
          tipo VARCHAR(24) NOT NULL DEFAULT 'SEGUIMIENTO',
          fecha DATE NOT NULL,
          hora_inicio TIME NULL,
          hora_fin TIME NULL,
          estado VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
          prioridad VARCHAR(12) NOT NULL DEFAULT 'MEDIA',
          cuenta_id INT NULL,
          oportunidad_id INT NULL,
          responsable_id INT NOT NULL,
          creado_por INT NOT NULL,
          ubicacion VARCHAR(255) NULL,
          notas TEXT NULL,
          resultado TEXT NULL,
          completada_en TIMESTAMP NULL,
          creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_act_fecha (fecha),
          INDEX idx_act_responsable (responsable_id, estado, fecha),
          INDEX idx_act_cuenta (cuenta_id),
          INDEX idx_act_oportunidad (oportunidad_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      } catch {
        throw new Error('Aplica calendario-crm.sql para habilitar el módulo de Calendario y Actividades.');
      }
    }
    await this.query('SELECT id,titulo,tipo,fecha,estado,prioridad,responsable_id FROM crm_actividades LIMIT 0');
    if (withSessions) await this.query('SELECT session_id,generation,payload,expires_at FROM portal_sessions LIMIT 0');
  }

  async query<T extends RowDataPacket>(sql: string, values: (string | number)[] = []) {
    if (!this.pool) throw new Error('Configura la base de datos en CRM_DB_NAME y CRM_DB_USER.');
    const [rows] = await this.pool.execute<T[]>(sql, values);
    return rows;
  }

  async profileVisibility(profile: ManagedCorporateProfile) {
    const [entry] = await this.query('SELECT secciones_ocultas FROM crm_perfil_visibilidad WHERE perfil=?', [profile]);
    return entry ? hiddenProfileSections(entry.secciones_ocultas) : [];
  }

  saveProfileVisibility(user: User, profile: ManagedCorporateProfile, hidden: string[], ip: string) {
    if (!isSuperAdmin(user)) throw new OperationError('Se requiere un SuperAdmin.');
    return this.transaction(async (db) => {
      await db.execute(
        'INSERT INTO crm_perfil_visibilidad(perfil,secciones_ocultas) VALUES(?,?) ON DUPLICATE KEY UPDATE secciones_ocultas=VALUES(secciones_ocultas)',
        [profile, JSON.stringify(hiddenProfileSections(hidden))],
      );
      await db.execute(
        'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [user.id, 'VISIBILIDAD_PERFIL', 'Actualizó los permisos del perfil ' + profile, ip],
      );
    });
  }

  async commercialGoals(user: User) {
    if (!canManageCommercialGoals(user)) throw new OperationError('Tu perfil no puede administrar metas.');
    const executives = await this.query(`SELECT u.id,u.nombre,m.monto,m.venta_total_erp,SUM(m.monto) OVER () meta_equipo
      FROM usuarios u LEFT JOIN crm_metas_comerciales m ON m.destinatario_id=u.id AND m.destinatario_id>0
      WHERE u.rol='SOPORTE' AND u.perfil_corporativo='EJECUTIVO_CORP' ORDER BY u.nombre,u.id`);
    return { team: executives[0]?.meta_equipo ?? null, executives };
  }

  saveCommercialGoal(user: User, recipient: number, input: string, ip: string, erpInput?: string) {
    if (!canManageCommercialGoals(user)) throw new OperationError('Tu perfil no puede administrar metas.');
    if (!Number.isSafeInteger(recipient) || recipient <= 0) {
      throw new OperationError('Selecciona un ejecutivo corporativo. La meta del equipo se calcula automáticamente.');
    }
    const value = input.trim();
    const amount = value ? parseOpportunityAmount(value) : null;
    if (amount === undefined || (amount !== null && Number(amount) <= 0)) {
      throw new OperationError('Ingresa una meta mayor que cero en pesos colombianos, con hasta dos decimales.');
    }
    const erpValue = erpInput?.trim();
    const erpAmount = erpValue ? parseOpportunityAmount(erpValue) : null;
    if (erpAmount === undefined) {
      throw new OperationError('Ingresa la Venta Total ERP en pesos colombianos, con hasta dos decimales.');
    }
    return this.transaction(async (db) => {
      const [[executive]] = await db.execute<RowDataPacket[]>(
        `SELECT id FROM usuarios WHERE id=? AND ${corporateExecutivesSql} FOR UPDATE`, [recipient],
      );
      if (!executive) throw new OperationError('Este usuario ya no pertenece a los ejecutivos corporativos.');
      if (erpInput === undefined) {
        await db.execute(
          `INSERT INTO crm_metas_comerciales(destinatario_id,monto) VALUES(?,?)
           ON DUPLICATE KEY UPDATE monto=VALUES(monto)`,
          [recipient, amount],
        );
      } else {
        await db.execute(
          `INSERT INTO crm_metas_comerciales(destinatario_id,monto,venta_total_erp) VALUES(?,?,?)
           ON DUPLICATE KEY UPDATE monto=VALUES(monto),venta_total_erp=VALUES(venta_total_erp)`,
          [recipient, amount, erpAmount],
        );
      }
      await db.execute('INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [user.id, 'META_COMERCIAL', `Actualizó ${erpInput === undefined ? 'la meta' : 'la meta y la Venta Total ERP'} del ejecutivo #${recipient}`, ip]);
    });
  }

  async change(
    user: Pick<User, 'id' | 'rol' | 'nombre' | 'perfil_corporativo'>,
    key: string,
    form: Record<string, unknown>,
    ip: string,
  ) {
    return this.transaction((db) => operate(db, user, key, form, ip));
  }

  deleteAccounts(user: User, ids: number[], ip: string) {
    return this.transaction(async (db) => {
      for (const id of ids) {
        await operate(db, user, 'clientes', { action: 'eliminar', id: String(id) }, ip);
      }
    });
  }

  async transaction<T>(work: (db: PoolConnection) => Promise<T>) {
    const connection = await this.pool!.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async byEmail(email: string) {
    const [user] = await this.query<User & { password: string }>(
      `SELECT ${userFields}, password FROM usuarios WHERE email = ? LIMIT 1`,
      [email],
    );
    return user;
  }

  async bySession(id: number, version: string) {
    const [user] = await this.query<User>(
      `SELECT ${userFields},(SELECT COUNT(*) FROM notificaciones WHERE usuario_id=usuarios.id AND leido=0) pendientes
       FROM usuarios WHERE id=? AND SHA2(password,256)=?`,
      [id, version],
    );
    return user;
  }

  async customer(user: User, id: number, includeTeam = false) {
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const unrestricted = user.rol === 'ADMIN' || (includeTeam && canViewCommercialTeam(user));
    const [customer] = await this.query<User>(
      `SELECT c.id,c.nombre,c.nombre_empresa,c.tipo_empresa,c.segmento_vertical,c.fuente_contacto,c.tipo_cuenta,c.etiquetas,c.email,c.telefono,c.tax_id,c.rol,c.nivel,c.nivel_proyectado,c.agente_id,c.cuenta_creada_por,c.asignada_por_equipo,a.nombre agente,d.nombre departamento
    FROM usuarios c LEFT JOIN usuarios a ON a.id=c.agente_id LEFT JOIN departamentos d ON d.id=a.departamento_id
    WHERE c.rol='CLIENTE' AND c.id=? ${unrestricted ? '' : user.rol === 'SOPORTE' ? 'AND ' + commercialAccountOwnerSql(user, 'c') + '=?' : 'AND c.id=?'}`,
      unrestricted ? [id] : [id, user.id],
    );
    return customer;
  }

  accountContacts(accountId: number) {
    return this.query<RowDataPacket>(
      'SELECT id,nombre,telefono,correo,cargo,creado_en FROM cuenta_contactos WHERE cuenta_id=? ORDER BY id ASC',
      [accountId],
    );
  }

  accountPipeline(user: User) {
    const unrestricted = canViewCommercialTeam(user);
    return this.query(
      `SELECT c.id _id,c.agente_id _agente,c.cuenta_creada_por _autor,c.asignada_por_equipo _asignada_equipo,c.nombre Cuenta,c.nombre_empresa Empresa,c.tax_id NIT,
        c.segmento_vertical Segmento,c.tipo_empresa Tipo,c.tipo_cuenta \`Estado de cuenta\`,a.nombre Agente
      FROM usuarios c
      LEFT JOIN usuarios a ON a.id=c.agente_id
      WHERE c.rol='CLIENTE'${unrestricted ? '' : ' AND ' + commercialAccountOwnerSql(user, 'c') + '=?'}
      ORDER BY c.nombre,c.id`,
      unrestricted ? [] : [user.id],
    );
  }

  updatePipelineAccount(accountId: number, user: User, ip: string, form: Record<string, unknown>) {
    if (user.rol !== 'ADMIN') throw new OperationError('No tienes permiso para editar esta cuenta.');
    const field = (key: string, max: number) => {
      const raw = form[key];
      const value = typeof raw === 'string' ? raw.trim() : '';
      if (value.length > max) throw new OperationError('Revisa la longitud de los campos.');
      return value;
    };
    const company = field('nombre_empresa', 180);
    const nit = field('tax_id', 50);
    const digit = form.tax_id_dv;
    const document = accountDocument(nit, digit);
    const origin = field('origen', 40);
    const stage = field('tipo_cuenta', 40);
    const type = field('tipo_empresa', 40);
    const segment = field('segmento_vertical', 40);
    const owner = field('asignado', 12);
    const contactId = field('contacto_id', 12);
    const name = field('contacto_nombre', 150);
    const phone = field('contacto_telefono', 50);
    const email = field('contacto_correo', 254);
    const role = field('contacto_cargo', 80);
    if (!company) throw new OperationError('Ingresa el nombre o la razón social.');
    if (owner && !/^\d+$/.test(owner)) throw new OperationError('Selecciona un propietario válido.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new OperationError('Ingresa un correo válido para el contacto.');
    if (role && !contactRoles.includes(role)) throw new OperationError('Selecciona un cargo válido para el contacto.');

    return this.transaction(async (db) => {
      const advisor = owner
        ? (await db.execute<RowDataPacket[]>("SELECT id FROM usuarios WHERE rol='SOPORTE' AND id=? FOR UPDATE", [owner]))[0][0]
        : undefined;
      const [[account]] = await db.execute<RowDataPacket[]>(
        "SELECT nombre,nombre_empresa,tax_id,tipo_cuenta,tipo_empresa,segmento_vertical,agente_id FROM usuarios WHERE id=? AND rol='CLIENTE' FOR UPDATE",
        [accountId],
      );
      if (!account) return { kind: 'missing' } as const;
      const current = String(account.tipo_cuenta ?? '');
      if (origin !== current) return { kind: 'conflict' } as const;
      if (stage && stage !== current && !accountStatuses.includes(stage)) throw new OperationError('Selecciona un estado válido.');
      if (type && type !== account.tipo_empresa && !companyTypes.includes(type)) throw new OperationError('Selecciona un tipo de empresa válido.');
      if (segment && segment !== account.segmento_vertical && !verticalSegments.includes(segment)) throw new OperationError('Selecciona un segmento válido.');
      if (owner && owner !== String(account.agente_id) && !advisor) throw new OperationError('El propietario seleccionado ya no está disponible.');
      const unchangedDocument = nit === (account.tax_id ?? '') && (digit === undefined || digit === '');
      if (!document && !unchangedDocument) throw new OperationError(invalidAccountDocumentFields);
      const [contacts] = await db.execute<RowDataPacket[]>(
        'SELECT id,nombre,telefono,correo,cargo FROM cuenta_contactos WHERE cuenta_id=? ORDER BY id FOR UPDATE',
        [accountId],
      );
      const [primary, ...otherContacts] = contacts;
      if (contactId !== String(primary?.id ?? '')) return { kind: 'conflict' } as const;

      const status = stage || current;
      const changeContact = name !== (primary?.nombre ?? '') || phone !== (primary?.telefono ?? '') ||
        email !== (primary?.correo ?? '') || Boolean(role && role !== primary?.cargo);
      const validPrimary = Boolean(name && validContactPhone(phone));
      const requiresContact = current === 'NUEVO' && (status === 'APERTURA' || status === 'REACTIVACIÓN');
      const stageLabel = status === 'REACTIVACIÓN' ? 'Reactivación' : 'Apertura';
      const anotherContact = otherContacts.some((contact) => String(contact.nombre ?? '').trim() && validContactPhone(String(contact.telefono ?? '')));
      const existingContact = anotherContact || (primary?.nombre?.trim() && validContactPhone(primary.telefono ?? ''));
      if (requiresContact && !validPrimary && !anotherContact) {
        throw new OperationError(`Completa el nombre y el teléfono del contacto para pasar la cuenta a ${stageLabel}.`);
      }
      if (phone && phone !== (primary?.telefono ?? '') && !validContactPhone(phone)) {
        throw new OperationError('Ingresa un teléfono válido para el contacto.');
      }
      if (requiresContact && !existingContact && !(role || contactRoles.includes(primary?.cargo))) {
        return { kind: 'contact-role-required', stageLabel } as const;
      }

      const nextNit = document?.formatted ?? (nit || null);
      const displayName = !account.nombre || account.nombre === account.nombre_empresa || !account.nombre_empresa ? company : account.nombre;
      await db.execute(
        'UPDATE usuarios SET nombre=?,nombre_empresa=?,tax_id=?,tipo_cuenta=?,tipo_empresa=?,segmento_vertical=?,agente_id=? WHERE id=?',
        [displayName, company, nextNit, status || null, type || null, segment || null, owner || null, accountId],
      );
      if (changeContact) {
        if (primary) {
          await db.execute('UPDATE cuenta_contactos SET nombre=?,telefono=?,correo=?,cargo=? WHERE id=? AND cuenta_id=?',
            [name, phone || null, email || null, role || primary.cargo || null, primary.id, accountId]);
        } else {
          await db.execute('INSERT INTO cuenta_contactos(cuenta_id,nombre,telefono,correo,cargo) VALUES(?,?,?,?,?)',
            [accountId, name, phone || null, email || null, role || null]);
        }
      }
      await db.execute(
        'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [user.id, 'CLIENTES_GUARDAR', `clientes #${accountId} · edición rápida`, ip],
      );
      if (current !== status) {
        await db.execute(
          'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
          [user.id, 'CUENTA_ESTADO', `Cuenta #${accountId} · ${current || 'Sin estado'} → ${status}`, ip],
        );
      }
      return { kind: 'saved', account: {
        name: displayName, company, nit: nextNit, status, type, segment,
        segmentLabel: segmentLabels[segment] ?? (segment.charAt(0) + segment.slice(1).toLocaleLowerCase('es-CO')),
      } } as const;
    });
  }

  moveAccountStatus(user: User, accountId: number, from: string, status: string, ip: string, form: Record<string, unknown>) {
    return this.transaction(async (db) => {
      const team = canViewCommercialTeam(user);
      const [[account]] = await db.execute<RowDataPacket[]>(
        "SELECT tipo_cuenta FROM usuarios WHERE id=? AND rol='CLIENTE'" +
          (team ? '' : ' AND ' + commercialAccountOwnerSql(user) + '=?') + ' FOR UPDATE',
        team ? [accountId] : [accountId, user.id],
      );
      if (!account) return 'missing';
      const current = String(account.tipo_cuenta ?? '');
      if (current === status) return status === 'FORECAST' && current !== from ? 'conflict' : 'saved';
      if (current !== from) return 'conflict';

      let opportunityId: number | undefined;
      if (status === 'FORECAST') {
        if (!Object.hasOwn(form, 'estado_oportunidad')) {
          throw new OperationError('Completa los datos para crear la oportunidad antes de mover la cuenta a Forecast.');
        }
        opportunityId = await operate(db, user, 'oportunidades', {
          ...form, id: '0', action: 'guardar', cliente_id: String(accountId), estado: form.estado_oportunidad,
        }, ip);
      }

      if (current === 'NUEVO' && (status === 'APERTURA' || status === 'REACTIVACIÓN')) {
        const [contacts] = await db.execute<RowDataPacket[]>(
          'SELECT id,nombre,telefono,correo,cargo FROM cuenta_contactos WHERE cuenta_id=? ORDER BY id FOR UPDATE',
          [accountId],
        );
        const hasContact = contacts.some((contact) =>
          String(contact.nombre ?? '').trim() && validContactPhone(String(contact.telefono ?? '')),
        );
        if (!hasContact) {
          const [partial] = contacts;
          if (!Object.hasOwn(form, 'contacto_nombre')) {
            return { contact: {
              nombre: partial?.nombre ?? '',
              telefono: partial?.telefono ?? '',
              correo: partial?.correo ?? '',
              cargo: partial?.cargo ?? '',
            } };
          }
          const field = (key: string) => typeof form[key] === 'string' ? form[key].trim() : '';
          const name = field('contacto_nombre');
          const phone = field('contacto_telefono');
          const email = field('contacto_correo').toLowerCase();
          const role = field('contacto_cargo');
          if (!name || name.length > 150) throw new OperationError('Ingresa el nombre del contacto.');
          if (!validContactPhone(phone)) throw new OperationError('Ingresa un teléfono válido para el contacto.');
          if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
            throw new OperationError('Ingresa un correo válido para el contacto.');
          }
          if (!contactRoles.includes(role)) throw new OperationError('Selecciona el cargo del contacto.');

          if (partial) {
            await db.execute(
              'UPDATE cuenta_contactos SET nombre=?,telefono=?,correo=?,cargo=? WHERE id=? AND cuenta_id=?',
              [name, phone, email || null, role, partial.id, accountId],
            );
          } else {
            await db.execute(
              'INSERT INTO cuenta_contactos(cuenta_id,nombre,telefono,correo,cargo) VALUES(?,?,?,?,?)',
              [accountId, name, phone, email || null, role],
            );
          }
          const event = partial ? 'CUENTA_CONTACTO_COMPLETAR' : 'CUENTA_CONTACTO_CREAR';
          await db.execute(
            'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
            [user.id, event, `Cuenta #${accountId} · ${name}`, ip],
          );
        }
      }

      const reverted = form.revertido === '1' || form.revertido === true;
      await db.execute('UPDATE usuarios SET tipo_cuenta=? WHERE id=?', [status, accountId]);
      await db.execute(
        'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
        [
          user.id,
          reverted ? 'CUENTA_ESTADO_REVERTIDO' : 'CUENTA_ESTADO',
          `Cuenta #${accountId} · ${current || 'Sin estado'} → ${status}${reverted ? ' (revertido)' : ''}`,
          ip,
        ],
      );
      return opportunityId === undefined ? 'saved' : { opportunityId };
    });
  }

  async lookupAccountDocument(user: User, document: string) {
    const team = canViewCommercialTeam(user);
    const [account] = await this.query(
      "SELECT id,tax_id,COALESCE(NULLIF(nombre_empresa,''),nombre) nombre,agente_id,cuenta_creada_por,asignada_por_equipo FROM usuarios WHERE documento_cuenta=?",
      [document],
    );
    if (account) {
      if (!team && Number(commercialAccountOwnerId(user, account.agente_id, account.cuenta_creada_por, account.asignada_por_equipo)) !== user.id) return { kind: 'restricted' };
      return { kind: 'account', id: account.id, name: account.nombre, nit: account.tax_id, document: accountDocument(account.tax_id) };
    }

    const [opportunity] = await this.query(
      "SELECT razon_social nombre, contacto, telefono, correo, nit_cc FROM oportunidades o WHERE SUBSTRING_INDEX(REPLACE(REPLACE(nit_cc,'.',''),' ',''),'-',1)=?" +
        ' AND ' + executiveOpportunitySql +
        (team ? '' : ' AND ' + commercialOpportunityOwnerSql(user) + '=?') +
        (isCommercialExecutive(user)
          ? ' AND EXISTS (SELECT 1 FROM usuarios c WHERE c.id=o.cliente_id AND (' + commercialAccountOwnerSql(user, 'c') + ')=(' + commercialOpportunityOwnerSql(user) + '))'
          : '') + ' ORDER BY actualizado_en DESC,id DESC LIMIT 1',
      team ? [document] : [document, user.id],
    );
    if (opportunity) {
      const { nit_cc, ...data } = opportunity;
      return { kind: 'opportunity', data, document: accountDocument(nit_cc) };
    }

    if (!team) return { kind: 'none' };
    const [lead] = await this.query(
      "SELECT empresa nombre, telefono, email correo, nit FROM leads WHERE SUBSTRING_INDEX(REPLACE(REPLACE(nit,'.',''),' ',''),'-',1)=? ORDER BY id DESC LIMIT 1",
      [document],
    );
    if (lead) {
      const { nit, ...data } = lead;
      return { kind: 'lead', data, document: accountDocument(nit) };
    }
    return { kind: 'none' };
  }

  async saveAccountContact(
    user: User,
    accountId: number,
    form: Record<string, unknown>,
    ip: string,
  ) {
    const account = await this.customer(user, accountId);
    if (!account || user.rol === 'CLIENTE') {
      throw new OperationError('No tienes permiso para modificar los contactos de esta cuenta.');
    }
    const action = typeof form.action === 'string' ? form.action : 'guardar';
    if (action === 'eliminar') {
      const contactId = Number(form.contact_id || 0);
      if (!Number.isSafeInteger(contactId) || contactId <= 0) {
        throw new OperationError('Contacto inválido.');
      }
      await this.transaction(async (db) => {
        await db.execute('DELETE FROM cuenta_contactos WHERE id=? AND cuenta_id=?', [contactId, accountId]);
        await db.execute(
          'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
          [user.id, 'CUENTA_CONTACTO_ELIMINAR', `Cuenta #${accountId} · contacto #${contactId}`, ip],
        );
      });
      return 'eliminado';
    }
    const name = typeof form.nombre === 'string' ? form.nombre.trim() : '';
    const phone = typeof form.telefono === 'string' ? form.telefono.trim() : '';
    const email = typeof form.correo === 'string' ? form.correo.trim().toLowerCase() : '';
    const role = typeof form.cargo === 'string' ? form.cargo.trim() : '';
    if (!name || name.length > 150 || phone.length > 50 || email.length > 254 || role.length > 80) {
      throw new OperationError('Revisa los datos del contacto.');
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new OperationError('Ingresa un correo válido para el contacto.');
    }
    await this.transaction(async (db) => {
      await db.execute(
        'INSERT INTO cuenta_contactos(cuenta_id,nombre,telefono,correo,cargo) VALUES(?,?,?,?,?)',
        [accountId, name, phone || null, email || null, role || null],
      );
      await db.execute(
        'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
        [user.id, 'CUENTA_CONTACTO_CREAR', `Cuenta #${accountId} · ${name}`.slice(0, 255), ip],
      );
    });
    return 'creado';
  }

  tickets(
    user: User,
    ticketId?: number,
    customerId?: number,
    filter?: { agente?: number; departamento?: number },
  ) {
    const scope = ticketScope(user);
    const extraWhere: string[] = [];
    const extraArgs: number[] = [];
    if (ticketId !== undefined) {
      extraWhere.push('t.id=?');
      extraArgs.push(ticketId);
    }
    if (customerId !== undefined) {
      extraWhere.push('t.usuario_id=?');
      extraArgs.push(customerId);
    }
    if (user.rol === 'ADMIN' && filter?.agente !== undefined) {
      extraWhere.push('t.soporte_id=?');
      extraArgs.push(filter.agente);
    }
    if (user.rol === 'ADMIN' && filter?.departamento !== undefined) {
      extraWhere.push('t.departamento_id=?');
      extraArgs.push(filter.departamento);
    }
    return this.query<Ticket>(
      `SELECT t.*,c.nombre cliente,c.agente_id asesor,c.cuenta_creada_por,c.asignada_por_equipo,c.nivel,a.nombre agente,d.nombre departamento
      FROM tickets t JOIN usuarios c ON c.id=t.usuario_id
      LEFT JOIN usuarios a ON a.id=t.soporte_id LEFT JOIN departamentos d ON d.id=t.departamento_id
      WHERE ${scope.where} ${extraWhere.length ? 'AND ' + extraWhere.join(' AND ') : ''}
      ORDER BY COALESCE(t.actualizado_en,t.creado_en) DESC,t.id DESC`,
      [...scope.args, ...extraArgs],
    );
  }

  async ticketDetail(user: User, id: number) {
    const staff = user.rol !== 'CLIENTE';
    const [posts, attachments, names, agents, departments, templates] = await Promise.all([
      this.query<RowDataPacket>(
        'SELECT s.id,s.creado_en,s.contenido,u.nombre,u.rol FROM ticket_seguimiento s JOIN usuarios u ON u.id=s.usuario_id WHERE ticket_id=? ORDER BY s.id',
        [id],
      ),
      this.query<RowDataPacket>(
        'SELECT a.* FROM ticket_seguimiento_adjuntos a JOIN ticket_seguimiento s ON s.id=a.seguimiento_id WHERE s.ticket_id=?',
        [id],
      ),
      this.query<RowDataPacket>('SELECT filename,original_name FROM ticket_archivos WHERE ticket_id=?', [id]),
      staff
        ? this.query<RowDataPacket>("SELECT id,nombre FROM usuarios WHERE rol='SOPORTE' ORDER BY nombre")
        : [],
      staff ? this.query<RowDataPacket>('SELECT id,nombre FROM departamentos ORDER BY nombre') : [],
      staff && canVisitModulePath(user, '/tickets/plantillas') ? this.templates(user) : [],
    ]);
    return { posts, attachments, names, agents, departments, templates };
  }
  templates(user: User) {
    return this.query<RowDataPacket>(
      'SELECT * FROM respuestas_rapidas WHERE user_id=? OR is_global=1 ORDER BY is_global DESC,nombre',
      [user.id],
    );
  }
  async saveTemplate(user: User, form: Record<string, unknown>) {
    const name = String(form.nombre ?? '').trim(),
      body = String(form.contenido ?? '').trim();
    const id = Number(form.id || 0),
      remove = form.action === 'eliminar';
    if (
      !Number.isSafeInteger(id) ||
      id < 0 ||
      (!id && remove) ||
      (!remove && (!name || !body || name.length > 120 || body.length > 8000))
    )
      return false;
    const global = user.rol === 'ADMIN' && form.global === 'on' ? 1 : 0;
    return this.transaction(async (db) => {
      if (id) {
        const [rows] = await db.execute<RowDataPacket[]>(
          'SELECT user_id FROM respuestas_rapidas WHERE id=? FOR UPDATE',
          [id],
        );
        if (!rows.length || (user.rol !== 'ADMIN' && rows[0].user_id !== user.id)) return false;
        if (remove) await db.execute('DELETE FROM respuestas_rapidas WHERE id=?', [id]);
        else
          await db.execute('UPDATE respuestas_rapidas SET nombre=?,contenido=?,is_global=? WHERE id=?', [
            name,
            body,
            global,
            id,
          ]);
      } else
        await db.execute(
          'INSERT INTO respuestas_rapidas(user_id,nombre,contenido,is_global) VALUES(?,?,?,?)',
          [user.id, name, body, global],
        );
      return true;
    });
  }

  async benefits(user: User) {
    const [level, individual] = await Promise.all([
      this.query<Benefit>(
        'SELECT b.id, b.nombre, b.descripcion FROM beneficios b JOIN beneficios_nivel n ON b.id = n.beneficio_id WHERE n.nivel = ? ORDER BY b.id',
        [user.nivel ?? 'PLATA'],
      ),
      this.query<Benefit>(
        'SELECT b.id, b.nombre, b.descripcion FROM beneficios b JOIN usuario_beneficios u ON b.id = u.beneficio_id WHERE u.usuario_id = ? ORDER BY b.id',
        [user.id],
      ),
    ]);
    return [...new Map([...level, ...individual].map((benefit) => [benefit.id, benefit])).values()];
  }

  pendingStoreOpportunities() {
    return this.query<RowDataPacket>(
      `SELECT o.id, o.razon_social, o.nit_cc, o.tienda, o.asesor_nombre, o.lineas_solucion, o.valor_estimado,
        DATE_FORMAT(${opportunityCreatedDay},'%d/%m/%Y') fecha_creacion
       FROM oportunidades o WHERE ${pendingStoreOpportunitySql} ORDER BY o.id DESC`,
    );
  }

  claimStoreOpportunity(user: User, id: number, ip: string) {
    return this.transaction(async (db) => {
      const [updated] = await db.execute<ResultSetHeader>(
        `UPDATE oportunidades o SET asesor_id=?,estado=CASE WHEN estado='NUEVA' THEN 'ES' ELSE estado END
         WHERE o.id=? AND ${pendingStoreOpportunitySql}`,
        [user.id, id],
      );
      if (!updated.affectedRows) return false;
      await db.execute('INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [user.id, 'OPORTUNIDAD_B2B_TOMAR', `Oportunidad #${id} · asignación B2B Store`, ip]);
      return true;
    });
  }

  moveOpportunity(user: User, id: number, origin: string, stage: OpportunityStage, ip: string, form: Record<string, unknown> = {}) {
    return this.transaction(async (db) => {
      const team = canViewCommercialTeam(user);
      const [[record]] = await db.execute<RowDataPacket[]>(
        "SELECT estado,orden_compra,orden_ensamble,DATE_FORMAT(fecha_facturacion,'%Y-%m-%d') fecha_facturacion,numero_factura,motivo_perdida FROM oportunidades o WHERE id=?" +
          ' AND ' + executiveOpportunitySql +
          (team ? '' : ' AND ' + commercialOpportunityOwnerSql(user) + '=?') + ' FOR UPDATE',
        team ? [id] : [id, user.id],
      );
      if (!record) return 'missing';
      if (record.estado !== origin && record.estado !== stage) return 'conflict';

      const reverted = form.revertido === '1' || form.revertido === true;
      const savedOrder = String(record.orden_compra ?? '').trim();
      const savedLoss = String(record.motivo_perdida ?? '').trim();
      let billing: { orden_compra?: string; orden_ensamble: string; fecha_facturacion: string; numero_factura: string } | undefined;
      let purchaseOrder: { orden_compra: string } | undefined;
      let lossReason: { motivo_perdida: string } | undefined;
      const fromOrderOrigin = forecastStageStates.ES.includes(origin) || origin === 'POC';
      const requiresPurchaseOrderForCo = fromOrderOrigin && stage === 'CO';
      const requiresPurchaseOrderForPf = stage === 'PF' && origin !== 'PF' && (!savedOrder || Object.hasOwn(form, 'orden_compra'));
      if (requiresPurchaseOrderForCo || (requiresPurchaseOrderForPf && !reverted)) {
        if (!Object.hasOwn(form, 'orden_compra')) {
          if (reverted && savedOrder) {
            purchaseOrder = { orden_compra: savedOrder };
          } else {
            return record.estado === origin
              ? { kind: 'purchase-order-required', purchaseOrder: { orden_compra: savedOrder } } as const
              : 'conflict';
          }
        } else {
          const submittedOrder = typeof form.orden_compra === 'string' ? form.orden_compra.trim() : '';
          if (!submittedOrder || submittedOrder.length > 80) {
            throw new OperationError('Ingresa el número de orden de compra con hasta 80 caracteres.');
          }
          if (record.estado === stage) {
            return submittedOrder === savedOrder
              ? { kind: 'purchase-order-saved', purchaseOrder: { orden_compra: savedOrder } } as const
              : 'conflict';
          }
          purchaseOrder = { orden_compra: submittedOrder };
        }
      }
      if (stage === 'F' && !forecastStageStates.F.includes(origin)) {
        const needsPurchaseOrder = !savedOrder;
        const fields = ['orden_ensamble', 'fecha_facturacion', 'numero_factura'] as const;
        const saved = {
          orden_compra: savedOrder,
          require_orden_compra: needsPurchaseOrder,
          orden_ensamble: String(record.orden_ensamble ?? '').trim(),
          fecha_facturacion: String(record.fecha_facturacion ?? ''),
          numero_factura: String(record.numero_factura ?? '').trim(),
        };
        if (!fields.some((key) => Object.hasOwn(form, key)) && !Object.hasOwn(form, 'orden_compra')) {
          if (reverted && savedOrder && saved.orden_ensamble && validOpportunityDate(saved.fecha_facturacion) && saved.numero_factura) {
            billing = {
              orden_compra: savedOrder,
              orden_ensamble: saved.orden_ensamble,
              fecha_facturacion: saved.fecha_facturacion,
              numero_factura: saved.numero_factura,
            };
          } else {
            return record.estado === origin ? { kind: 'billing-required', billing: saved } as const : 'conflict';
          }
        } else {
          const field = (key: string) => typeof form[key] === 'string' ? form[key].trim() : '';
          const submittedOrder = Object.hasOwn(form, 'orden_compra') ? field('orden_compra') : savedOrder;
          const submitted = {
            orden_ensamble: field('orden_ensamble'),
            fecha_facturacion: field('fecha_facturacion'),
            numero_factura: field('numero_factura'),
          };
          if (needsPurchaseOrder && (!submittedOrder || submittedOrder.length > 80)) {
            throw new OperationError('Ingresa el número de orden de compra con hasta 80 caracteres.');
          }
          if (Object.hasOwn(form, 'orden_compra') && submittedOrder.length > 80) {
            throw new OperationError('Ingresa el número de orden de compra con hasta 80 caracteres.');
          }
          if (!submitted.orden_ensamble || submitted.orden_ensamble.length > 80) {
            throw new OperationError('Ingresa el número de orden de ensamble con hasta 80 caracteres.');
          }
          if (!validOpportunityDate(submitted.fecha_facturacion)) {
            throw new OperationError('Ingresa una fecha de facturación válida.');
          }
          if (!submitted.numero_factura || submitted.numero_factura.length > 80) {
            throw new OperationError('Ingresa el número de factura con hasta 80 caracteres.');
          }
          const finalOrder = submittedOrder || savedOrder;
          if (record.estado === stage) {
            const sameOrder = !Object.hasOwn(form, 'orden_compra') || submittedOrder === savedOrder;
            return sameOrder && fields.every((key) => submitted[key] === saved[key])
              ? { kind: 'billed', billing: { ...(finalOrder ? { orden_compra: finalOrder } : {}), orden_ensamble: saved.orden_ensamble, fecha_facturacion: saved.fecha_facturacion, numero_factura: saved.numero_factura } } as const
              : 'conflict';
          }
          billing = {
            ...(finalOrder ? { orden_compra: finalOrder } : {}),
            ...submitted,
          };
        }
      }
      if (stage === 'PERDIDA' && !forecastStageStates.PERDIDA.includes(origin)) {
        if (!Object.hasOwn(form, 'motivo_perdida')) {
          if (reverted && savedLoss) {
            lossReason = { motivo_perdida: savedLoss };
          } else {
            return record.estado === origin
              ? { kind: 'loss-reason-required', loss: { motivo_perdida: savedLoss } } as const
              : 'conflict';
          }
        } else {
          const submittedLoss = typeof form.motivo_perdida === 'string' ? form.motivo_perdida.trim() : '';
          if (submittedLoss.length < 5 || submittedLoss.length > 1000) {
            throw new OperationError('Ingresa el motivo o comentario de la pérdida (entre 5 y 1000 caracteres).');
          }
          if (record.estado === stage) {
            return submittedLoss === savedLoss
              ? { kind: 'loss-saved', loss: { motivo_perdida: savedLoss } } as const
              : 'conflict';
          }
          lossReason = { motivo_perdida: submittedLoss };
        }
      }
      if (record.estado === stage) return 'saved';
      if (billing) {
        if (billing.orden_compra && billing.orden_compra !== savedOrder) {
          await db.execute('UPDATE oportunidades SET estado=?,orden_compra=?,orden_ensamble=?,fecha_facturacion=?,numero_factura=? WHERE id=?',
            [stage, billing.orden_compra, billing.orden_ensamble, billing.fecha_facturacion, billing.numero_factura, id]);
        } else {
          await db.execute('UPDATE oportunidades SET estado=?,orden_ensamble=?,fecha_facturacion=?,numero_factura=? WHERE id=?',
            [stage, billing.orden_ensamble, billing.fecha_facturacion, billing.numero_factura, id]);
        }
      } else if (purchaseOrder) {
        await db.execute('UPDATE oportunidades SET estado=?,orden_compra=? WHERE id=?',
          [stage, purchaseOrder.orden_compra, id]);
      } else if (lossReason) {
        await db.execute('UPDATE oportunidades SET estado=?,motivo_perdida=? WHERE id=?',
          [stage, lossReason.motivo_perdida, id]);
      } else {
        await db.execute('UPDATE oportunidades SET estado=? WHERE id=?', [stage, id]);
      }
      await db.execute(
        'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [
          user.id,
          reverted ? 'OPORTUNIDADES_ESTADO_REVERTIDO' : 'OPORTUNIDADES_ESTADO',
          `Oportunidad #${id} · ${record.estado} → ${stage}${reverted ? ' (revertido)' : ''}`,
          ip,
        ],
      );
      if (billing) return { kind: 'billed', billing } as const;
      if (purchaseOrder) return { kind: 'purchase-order-saved', purchaseOrder } as const;
      if (lossReason) return { kind: 'loss-saved', loss: lossReason } as const;
      return 'saved';
    });
  }

  async commercialSummary(
    user: User,
    filters: { desde?: string; hasta?: string; categoria?: string; ejecutivo?: number; periodo?: string } = {},
  ) {
    const restricted = !canViewCommercialTeam(user);
    const execId = restricted ? user.id : filters.ejecutivo;
    const includeTeamGoal = !restricted && !execId && canSeeOpportunities(user);
    const account = commercialOpportunityAccount(user);

    const opWhere = [executiveOpportunitySql];
    const opArgs: (number | string)[] = [];
    const effectivePeriodDay = `CASE WHEN o.estado IN ('F','GANADA') THEN ${opportunityBillingDay} ELSE ${opportunityCreatedDay} END`;
    if (execId) {
      opWhere.push(commercialOpportunityOwnerSql(user) + '=?');
      opArgs.push(execId);
    }
    if (filters.desde) {
      opWhere.push(effectivePeriodDay + ' >= ?');
      opArgs.push(filters.desde);
    }
    if (filters.hasta) {
      opWhere.push(effectivePeriodDay + ' <= ?');
      opArgs.push(filters.hasta);
    }
    if (filters.categoria) {
      opWhere.push('c.segmento_vertical=?');
      opArgs.push(filters.categoria);
    }
    const opClause = opWhere.length ? 'WHERE ' + opWhere.join(' AND ') : '';

    const acctWhere = ["rol='CLIENTE'"];
    const acctArgs: (number | string)[] = [];
    if (execId) {
      acctWhere.push(commercialAccountOwnerSql(user) + '=?');
      acctArgs.push(execId);
    }
    if (filters.categoria) {
      acctWhere.push('segmento_vertical=?');
      acctArgs.push(filters.categoria);
    }

    const [opportunities, accounts, executives] = await Promise.all([
      canSeeOpportunities(user) ? this.query<RowDataPacket>(
        `SELECT o.id,${isCommercialExecutive(user) ? 'c.id' : 'o.cliente_id'} cliente_id,o.asesor_id,o.creada_por,o.asignada_por_equipo,
          ${account.name} razon_social,${account.nit} nit,c.fuente_contacto fuente_cuenta,
          o.lineas_solucion,o.valor_estimado,o.probabilidad,o.orden_compra,o.orden_ensamble,o.numero_factura,o.motivo_perdida,
          DATE_FORMAT(o.fecha_facturacion,'%Y-%m-%d') fecha_facturacion,DATE_FORMAT(${opportunityBillingDay},'%Y-%m-%d') fecha_facturacion_efectiva,DATE_FORMAT(o.fecha_cierre,'%Y-%m-%d') fecha_cierre,o.estado,o.tienda,
          DATE_FORMAT(${opportunityCreatedDay},'%d/%m/%Y') fecha_creacion,
          ${opportunityAge} dias,
          COALESCE(c.segmento_vertical,'') categoria,
          COALESCE(u.nombre,o.asesor_nombre,'Asesor tienda') asesor,
          COALESCE(uc.nombre,u.nombre,o.asesor_nombre,'') creador
         FROM oportunidades o
         ${account.join}
         LEFT JOIN usuarios u ON u.id=o.asesor_id
         LEFT JOIN usuarios uc ON uc.id=o.creada_por
         ${opClause}
         ORDER BY o.valor_estimado DESC, o.id DESC`,
        opArgs,
      ) : [],
      canSeeAccounts(user) ? this.query<RowDataPacket>(
        `SELECT id,agente_id,cuenta_creada_por,asignada_por_equipo,segmento_vertical,tipo_cuenta,fuente_contacto FROM usuarios WHERE ${acctWhere.join(' AND ')}`,
        acctArgs,
      ) : [],
      this.query<RowDataPacket>(
        `SELECT u.id,u.nombre,u.rol,u.perfil_corporativo,m.monto meta,m.venta_total_erp${
          includeTeamGoal ? ',SUM(m.monto) OVER () meta_equipo,SUM(m.venta_total_erp) OVER () venta_erp_equipo' : ''
        }
         FROM usuarios u LEFT JOIN crm_metas_comerciales m
           ON m.destinatario_id=u.id AND m.destinatario_id>0 AND u.rol='SOPORTE' AND u.perfil_corporativo='EJECUTIVO_CORP'
         WHERE u.rol IN ('SOPORTE','ADMIN')` +
          (restricted ? ' AND u.id=?' : '') +
          ' ORDER BY u.nombre',
        restricted ? [user.id] : [],
      ),
    ]);
    return {
      filters,
      opportunities,
      accounts,
      executives,
      teamGoal: includeTeamGoal ? executives[0]?.meta_equipo ?? null : null,
      teamErpSales: includeTeamGoal ? executives[0]?.venta_erp_equipo ?? null : null,
    };
  }

  async summary(user: User) {
    const support = user.rol === 'SOPORTE';
    const client = user.rol === 'CLIENTE';
    const [levels, agents] = await Promise.all([
      client || !canSeeAccounts(user)
        ? []
        : this.query<RowDataPacket>(
            "SELECT nivel,COUNT(*) total FROM usuarios WHERE rol='CLIENTE'" +
              (support ? ' AND ' + commercialAccountOwnerSql(user) + '=?' : '') +
              ' GROUP BY nivel',
            support ? [user.id] : [],
          ),
      user.rol === 'ADMIN'
        ? this.query<RowDataPacket>("SELECT COUNT(*) total FROM usuarios WHERE rol='SOPORTE'")
        : [],
    ]);
    return { levels, agents: agents[0]?.total ?? 0 };
  }
  async saveTicket(
    user: User,
    route: string,
    fields: Record<string, unknown>,
    files: Parameters<typeof updateTicket>[4],
    ip: string,
  ) {
    const notices: { recipient: number; message: string }[] = [];
    const id = await this.transaction((db) => updateTicket(db, user, route, fields, files, ip, notices));
    if (id)
      for (const notice of notices)
        await this.mail(notice.recipient, 'Ticket #' + id + ' · ' + notice.message, '/tickets/' + id);
    return id;
  }

  async mail(recipient: number, message: string, path: string) {
    const host = crmEnv('SMTP_HOST');
    const from = crmEnv('MAIL_FROM');
    const url = crmEnv('PORTAL_URL');
    if (!host || !from || !url) return;
    try {
      const [account] = await this.query<RowDataPacket>('SELECT email FROM usuarios WHERE id=?', [recipient]);
      if (!account?.email) return;
      const port = Number(crmEnv('SMTP_PORT') ?? 587);
      const user = crmEnv('SMTP_USER');
      const smtp = createTransport({
        host,
        port,
        secure: port === 465,
        requireTLS: port !== 465,
        auth: user ? { user, pass: crmEnv('SMTP_PASSWORD') } : undefined,
        connectionTimeout: 5000,
        socketTimeout: 10000,
      });
      await smtp.sendMail({
        from,
        to: { name: '', address: account.email },
        subject: 'Compulago VIP · ' + message,
        text: message + '\n' + new URL(path, url).href,
      });
    } catch {
      this.logger.warn('Falló el envío de correo de soporte. La notificación está disponible en el portal.');
    }
  }
  async updateProfile(id: number, name: string, phone: string, taxId: string) {
    await this.pool!.execute('UPDATE usuarios SET nombre=?, telefono=?, tax_id=? WHERE id=?', [
      name,
      phone || null,
      taxId || null,
      id,
    ]);
  }
  async changePassword(id: number, current: string, next: string, ip: string) {
    if (!validPassword(next)) {
      throw new OperationError(
        'La nueva contraseña debe tener al menos 8 caracteres, letras y números (máximo 72 bytes).',
      );
    }
    const [row] = await this.query<RowDataPacket>('SELECT password FROM usuarios WHERE id=?', [id]);
    const currentHash = String(row?.password ?? '').replace(/^\$2y\$/, '$2b$');
    if (!currentHash || !(await compare(current, currentHash))) {
      throw new OperationError('La contraseña actual es incorrecta.');
    }
    const nextHash = await hash(next, 12);
    await this.transaction(async (db) => {
      const [result] = await db.execute<ResultSetHeader>('UPDATE usuarios SET password=? WHERE id=? AND BINARY password=?', [nextHash, id, row.password]);
      if (result.affectedRows !== 1) throw new OperationError('La contraseña cambió. Vuelve a iniciar sesión.');
      await db.execute(
        'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
        [id, 'PASSWORD_CHANGE', 'Usuario actualizó su contraseña desde el perfil.', ip],
      );
    });
    return credentialVersion(nextHash);
  }
  async createPasswordReset(email: string, ip: string) {
    if (!crmEnv('SMTP_HOST') || !crmEnv('MAIL_FROM') || !crmEnv('PORTAL_URL')) return;
    const user = await this.byEmail(email.toLowerCase());
    if (!user) return;
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    await this.transaction(async (db) => {
      await db.execute('UPDATE password_resets SET used_at=NOW() WHERE user_id=? AND used_at IS NULL', [
        user.id,
      ]);
      await db.execute(
        'INSERT INTO password_resets (user_id, token_hash, expires_at, ip_address) VALUES (?, ?, NOW() + INTERVAL 30 MINUTE, ?)',
        [user.id, tokenHash, ip],
      );
      await db.execute(
        'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
        [user.id, 'PASSWORD_RESET_REQUEST', 'Solicitud de restablecimiento de contraseña.', ip],
      );
    });
    await this.mail(user.id, 'Restablece tu contraseña (válido por 30 minutos)', '/restablecer-clave/' + rawToken);
  }
  async findValidReset(rawToken: string) {
    if (!/^[a-f0-9]{64}$/.test(rawToken)) return undefined;
    const [row] = await this.query<RowDataPacket>(
      'SELECT r.id, r.user_id, u.email, u.nombre FROM password_resets r JOIN usuarios u ON u.id=r.user_id WHERE r.token_hash=? AND r.used_at IS NULL AND r.expires_at > NOW() LIMIT 1',
      [hashToken(rawToken)],
    );
    return row;
  }
  async completePasswordReset(rawToken: string, next: string, ip: string) {
    if (!/^[a-f0-9]{64}$/.test(rawToken)) {
      throw new OperationError('El enlace de restablecimiento no es válido o ya expiró.');
    }
    if (!validPassword(next)) {
      throw new OperationError(
        'La nueva contraseña debe tener al menos 8 caracteres, letras y números (máximo 72 bytes).',
      );
    }
    const nextHash = await hash(next, 12);
    await this.transaction(async (db) => {
      const [rows] = await db.execute<RowDataPacket[]>(
        'SELECT id, user_id FROM password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE',
        [hashToken(rawToken)],
      );
      if (!rows.length) {
        throw new OperationError('El enlace de restablecimiento no es válido o ya expiró.');
      }
      const { id, user_id } = rows[0];
      await db.execute('UPDATE usuarios SET password=? WHERE id=?', [nextHash, user_id]);
      await db.execute('UPDATE password_resets SET used_at=NOW() WHERE id=?', [id]);
      await db.execute(
        'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
        [user_id, 'PASSWORD_RESET', 'Contraseña restablecida mediante enlace temporal.', ip],
      );
    });
  }
  async audit(id: number, event: 'LOGIN' | 'LOGOUT', ip: string) {
    try {
      await this.pool?.execute(
        'INSERT INTO audit_logs (user_id, event_type, description, ip_address) VALUES (?, ?, ?, ?)',
        [id, event, event === 'LOGIN' ? 'Usuario inició sesión correctamente.' : 'Usuario cerró sesión.', ip],
      );
    } catch {
      this.logger.warn(`No se pudo registrar el evento ${event}.`);
    }
  }

  async pipelineMoveHistory(kind: 'forecast' | 'accounts', limit = 100) {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    const events = kind === 'forecast'
      ? ['OPORTUNIDADES_ESTADO', 'OPORTUNIDADES_ESTADO_REVERTIDO']
      : ['CUENTA_ESTADO', 'CUENTA_ESTADO_REVERTIDO'];
    const logs = await this.query<RowDataPacket>(
      `SELECT a.id, UNIX_TIMESTAMP(a.created_at) ts, a.event_type, a.description,
        COALESCE(u.nombre, 'Sistema') usuario, u.rol, u.perfil_corporativo
       FROM audit_logs a LEFT JOIN usuarios u ON u.id=a.user_id
       WHERE a.event_type IN (?, ?)
       ORDER BY a.id DESC LIMIT ${safeLimit}`,
      events,
    );
    const pattern = kind === 'forecast'
      ? /^Oportunidad #(\d+)\s*·\s*(.+?)\s*→\s*([^\s(]+)(?:\s*\((revertido)\))?$/u
      : /^Cuenta #(\d+)\s*·\s*(.+?)\s*→\s*(.+?)(?:\s*\((revertido)\))?$/u;

    const parsed = logs.map((row) => {
      const desc = String(row.description ?? '');
      const match = pattern.exec(desc);
      const recordId = match ? Number(match[1]) : null;
      const fromStage = match ? match[2].trim() : '';
      const toStage = match ? match[3].trim() : '';
      const reverted = row.event_type === events[1] || Boolean(match?.[4]);
      return { row, desc, recordId, fromStage, toStage, reverted };
    });

    const ids = [...new Set(parsed.map((item) => item.recordId).filter((id): id is number => Boolean(id && id > 0)))];
    const recordsById = new Map<number, { name: string; nit: string; currentStage: string }>();
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      if (kind === 'forecast') {
        const rows = await this.query<RowDataPacket>(
          `SELECT id, razon_social, nit_cc, estado FROM oportunidades WHERE id IN (${placeholders})`,
          ids,
        );
        for (const r of rows) {
          recordsById.set(Number(r.id), {
            name: String(r.razon_social || 'Sin cuenta asociada'),
            nit: String(r.nit_cc || ''),
            currentStage: String(r.estado || ''),
          });
        }
      } else {
        const rows = await this.query<RowDataPacket>(
          `SELECT id, COALESCE(NULLIF(nombre_empresa,''), nombre) nombre, tax_id, tipo_cuenta estado FROM usuarios WHERE id IN (${placeholders})`,
          ids,
        );
        for (const r of rows) {
          recordsById.set(Number(r.id), {
            name: String(r.nombre || 'Cuenta sin nombre'),
            nit: String(r.tax_id || ''),
            currentStage: String(r.estado || ''),
          });
        }
      }
    }

    const forecastStageOf = (state: string): OpportunityStage | null => {
      if (isOpportunityWorkflowStage(state)) return state;
      for (const [stage, states] of Object.entries(forecastStageStates) as [OpportunityStage, string[]][]) {
        if (states.includes(state)) return stage;
      }
      return null;
    };
    const accountLabel = (value: string) =>
      accountStatuses.includes(value) ? value.charAt(0) + value.slice(1).toLocaleLowerCase('es-CO') : (value || 'Sin estado');
    const forecastLabel = (value: string) => {
      const stage = forecastStageOf(value);
      if (!stage) return value || '—';
      return stage === 'PERDIDA' ? opportunityWorkflow.PERDIDA : `${stage} · ${opportunityWorkflow[stage]}`;
    };
    const formatTs = (ts: unknown) => {
      const ms = Number(ts || 0) * 1000;
      if (!Number.isFinite(ms) || ms <= 0) return '';
      return new Intl.DateTimeFormat('es-CO', {
        timeZone: 'America/Bogota',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ms));
    };

    return parsed.map(({ row, desc, recordId, fromStage, toStage, reverted }) => {
      const record = recordId ? recordsById.get(recordId) : undefined;
      const currentStage = record?.currentStage ?? null;
      const revertTarget = kind === 'forecast'
        ? forecastStageOf(fromStage)
        : (accountStatuses.includes(fromStage) ? fromStage : null);
      const currentMatchesTo = Boolean(
        currentStage &&
        (kind === 'forecast'
          ? currentStage === toStage || forecastStageOf(currentStage) === forecastStageOf(toStage)
          : currentStage === toStage),
      );
      const canRevert = Boolean(
        recordId &&
        record &&
        currentMatchesTo &&
        revertTarget &&
        revertTarget !== (kind === 'forecast' ? forecastStageOf(currentStage!) : currentStage),
      );
      return {
        auditId: Number(row.id),
        recordId,
        recordCode: recordId ? (kind === 'forecast' ? `OPT-${recordId}` : `Cuenta #${recordId}`) : 'Registro',
        recordName: record?.name ?? (recordId ? (kind === 'forecast' ? `Oportunidad #${recordId}` : `Cuenta #${recordId}`) : desc),
        recordNit: record?.nit ?? '',
        fromStage,
        fromCode: kind === 'forecast' ? (forecastStageOf(fromStage) ?? fromStage) : fromStage,
        fromLabel: kind === 'forecast' ? forecastLabel(fromStage) : accountLabel(fromStage),
        toStage,
        toCode: kind === 'forecast' ? (forecastStageOf(toStage) ?? toStage) : toStage,
        toLabel: kind === 'forecast' ? forecastLabel(toStage) : accountLabel(toStage),
        currentStage,
        reverted,
        canRevert,
        revertTarget,
        userName: String(row.usuario || 'Sistema'),
        userProfile: row.rol ? staffProfileLabel(String(row.rol), row.perfil_corporativo ? String(row.perfil_corporativo) : null) : 'Sistema',
        formattedDate: formatTs(row.ts),
        description: desc,
      };
    });
  }

  async calendarData(
    user: User,
    options: {
      rangeStart?: string;
      rangeEnd?: string;
      responsable?: number;
      tipo?: string;
      estado?: string;
      prioridad?: string;
      includeMilestones?: boolean;
    } = {},
  ) {
    const team = canViewCommercialTeam(user);
    const where: string[] = [];
    const args: (number | string)[] = [];
    if (!team) {
      where.push('(a.responsable_id=? OR a.creado_por=?)');
      args.push(user.id, user.id);
    } else if (options.responsable) {
      where.push('a.responsable_id=?');
      args.push(options.responsable);
    }
    if (options.rangeStart) {
      where.push('a.fecha >= ?');
      args.push(options.rangeStart);
    }
    if (options.rangeEnd) {
      where.push('a.fecha <= ?');
      args.push(options.rangeEnd);
    }
    if (options.tipo) {
      where.push('a.tipo=?');
      args.push(options.tipo);
    }
    if (options.estado) {
      where.push('a.estado=?');
      args.push(options.estado);
    }
    if (options.prioridad) {
      where.push('a.prioridad=?');
      args.push(options.prioridad);
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const milestoneWhere = [
      executiveOpportunitySql,
      'o.fecha_cierre IS NOT NULL',
      "o.estado NOT IN ('F','GANADA','PERDIDA','ABANDONADA')",
    ];
    const milestoneArgs: (number | string)[] = [];
    if (!team) {
      milestoneWhere.push(commercialOpportunityOwnerSql(user) + '=?');
      milestoneArgs.push(user.id);
    } else if (options.responsable) {
      milestoneWhere.push('o.asesor_id=?');
      milestoneArgs.push(options.responsable);
    }
    if (options.rangeStart) {
      milestoneWhere.push('o.fecha_cierre >= ?');
      milestoneArgs.push(options.rangeStart);
    }
    if (options.rangeEnd) {
      milestoneWhere.push('o.fecha_cierre <= ?');
      milestoneArgs.push(options.rangeEnd);
    }
    const accountJoin = commercialOpportunityAccount(user);

    const [activities, milestones, choices] = await Promise.all([
      this.query<RowDataPacket>(
        `SELECT a.id, a.titulo, a.tipo, DATE_FORMAT(a.fecha,'%Y-%m-%d') fecha,
          TIME_FORMAT(a.hora_inicio,'%H:%i') hora_inicio, TIME_FORMAT(a.hora_fin,'%H:%i') hora_fin,
          a.estado, a.prioridad, a.cuenta_id, a.oportunidad_id, a.responsable_id, a.creado_por,
          a.ubicacion, a.notas, a.resultado,
          COALESCE(NULLIF(c.nombre_empresa,''), c.nombre) cuenta_nombre, c.tax_id cuenta_nit,
          o.lineas_solucion oportunidad_solucion, o.estado oportunidad_estado,
          r.nombre responsable_nombre, cr.nombre creador_nombre
         FROM crm_actividades a
         LEFT JOIN usuarios c ON c.id=a.cuenta_id
         LEFT JOIN oportunidades o ON o.id=a.oportunidad_id
         LEFT JOIN usuarios r ON r.id=a.responsable_id
         LEFT JOIN usuarios cr ON cr.id=a.creado_por
         ${whereSql}
         ORDER BY a.fecha ASC, COALESCE(a.hora_inicio, '23:59:59') ASC, a.id DESC`,
        args,
      ),
      options.includeMilestones && canSeeOpportunities(user)
        ? this.query<RowDataPacket>(
            `SELECT o.id, o.cliente_id, ${accountJoin.name} razon_social, ${accountJoin.nit} nit,
              o.estado, DATE_FORMAT(o.fecha_cierre,'%Y-%m-%d') fecha_cierre, o.valor_estimado,
              o.lineas_solucion, COALESCE(u.nombre, o.asesor_nombre, 'Sin asignar') asesor,
              o.asesor_id, o.creada_por, o.tienda, o.asignada_por_equipo
             FROM oportunidades o
             LEFT JOIN usuarios u ON u.id=o.asesor_id
             ${accountJoin.join}
             WHERE ${milestoneWhere.join(' AND ')}
             ORDER BY o.fecha_cierre ASC, o.valor_estimado DESC`,
            milestoneArgs,
          )
        : [],
      this.calendarModalChoices(user),
    ]);

    return {
      activities: activities as unknown as CalendarActivity[],
      milestones: milestones as unknown as ForecastMilestone[],
      accounts: choices.accounts,
      opportunities: choices.opportunities,
      advisors: choices.advisors,
    };
  }

  async calendarModalChoices(user: User) {
    const team = canViewCommercialTeam(user);
    const accountJoin = commercialOpportunityAccount(user);
    const [accounts, opportunities, advisors] = await Promise.all([
      canSeeAccounts(user)
        ? this.query<RowDataPacket>(
            "SELECT id, COALESCE(NULLIF(nombre_empresa,''), nombre) nombre, tax_id FROM usuarios WHERE rol='CLIENTE'" +
              (team ? '' : ' AND ' + commercialAccountOwnerSql(user) + '=?') + ' ORDER BY nombre, id',
            team ? [] : [user.id],
          )
        : [],
      canSeeOpportunities(user)
        ? this.query<RowDataPacket>(
            `SELECT o.id, o.cliente_id, ${accountJoin.name} razon_social, o.estado, o.lineas_solucion
             FROM oportunidades o ${accountJoin.join}
             WHERE ${executiveOpportunitySql}${team ? '' : ' AND ' + commercialOpportunityOwnerSql(user) + '=?'}
             ORDER BY o.id DESC LIMIT 250`,
            team ? [] : [user.id],
          )
        : [],
      team
        ? this.query<RowDataPacket>(
            "SELECT id, nombre, rol, perfil_corporativo FROM usuarios WHERE rol IN ('ADMIN','SOPORTE') ORDER BY nombre, id",
          )
        : [{ id: user.id, nombre: user.nombre, rol: user.rol, perfil_corporativo: user.perfil_corporativo ?? null } as unknown as RowDataPacket],
    ]);
    return { accounts, opportunities, advisors };
  }

  async activityById(user: User, id: number): Promise<CalendarActivity | null> {
    const team = canViewCommercialTeam(user);
    const [row] = await this.query<RowDataPacket>(
      `SELECT a.id, a.titulo, a.tipo, DATE_FORMAT(a.fecha,'%Y-%m-%d') fecha,
        TIME_FORMAT(a.hora_inicio,'%H:%i') hora_inicio, TIME_FORMAT(a.hora_fin,'%H:%i') hora_fin,
        a.estado, a.prioridad, a.cuenta_id, a.oportunidad_id, a.responsable_id, a.creado_por,
        a.ubicacion, a.notas, a.resultado,
        COALESCE(NULLIF(c.nombre_empresa,''), c.nombre) cuenta_nombre, c.tax_id cuenta_nit,
        o.lineas_solucion oportunidad_solucion, o.estado oportunidad_estado,
        r.nombre responsable_nombre, cr.nombre creador_nombre
       FROM crm_actividades a
       LEFT JOIN usuarios c ON c.id=a.cuenta_id
       LEFT JOIN oportunidades o ON o.id=a.oportunidad_id
       LEFT JOIN usuarios r ON r.id=a.responsable_id
       LEFT JOIN usuarios cr ON cr.id=a.creado_por
       WHERE a.id=?${team ? '' : ' AND (a.responsable_id=? OR a.creado_por=?)'}`,
      team ? [id] : [id, user.id, user.id],
    );
    return (row as unknown as CalendarActivity | undefined) ?? null;
  }

  async saveActivity(user: User, id: number, form: Record<string, unknown>, ip: string) {
    let parsed;
    try {
      parsed = parseActivityForm(form);
    } catch (error) {
      throw new OperationError(error instanceof Error ? error.message : 'Revisa los datos de la actividad.');
    }
    const team = canViewCommercialTeam(user);
    const ownerId = team && parsed.responsable_id ? parsed.responsable_id : user.id;

    return this.transaction(async (db) => {
      if (team && parsed.responsable_id) {
        const [[owner]] = await db.execute<RowDataPacket[]>(
          "SELECT id FROM usuarios WHERE id=? AND rol IN ('ADMIN','SOPORTE')",
          [ownerId],
        );
        if (!owner) throw new OperationError('Selecciona un responsable válido del equipo.');
      }
      if (parsed.cuenta_id) {
        const [[acct]] = await db.execute<RowDataPacket[]>(
          "SELECT id FROM usuarios WHERE id=? AND rol='CLIENTE'" +
            (team ? '' : ' AND ' + commercialAccountOwnerSql(user) + '=?'),
          team ? [parsed.cuenta_id] : [parsed.cuenta_id, user.id],
        );
        if (!acct) throw new OperationError('La cuenta seleccionada no está disponible.');
      }
      let linkedAccountId = parsed.cuenta_id;
      if (parsed.oportunidad_id) {
        const [[opp]] = await db.execute<RowDataPacket[]>(
          `SELECT id, cliente_id FROM oportunidades o WHERE id=? AND ${executiveOpportunitySql}` +
            (team ? '' : ' AND ' + commercialOpportunityOwnerSql(user) + '=?'),
          team ? [parsed.oportunidad_id] : [parsed.oportunidad_id, user.id],
        );
        if (!opp) throw new OperationError('La oportunidad seleccionada no está disponible.');
        if (!linkedAccountId && opp.cliente_id) linkedAccountId = Number(opp.cliente_id);
      }

      if (id > 0) {
        const [[existing]] = await db.execute<RowDataPacket[]>(
          `SELECT id, estado FROM crm_actividades WHERE id=?${team ? '' : ' AND (responsable_id=? OR creado_por=?)'} FOR UPDATE`,
          team ? [id] : [id, user.id, user.id],
        );
        if (!existing) throw new OperationError('La actividad ya no está disponible.');
        const completedSql = parsed.estado === 'COMPLETADA'
          ? (existing.estado === 'COMPLETADA' ? 'completada_en' : 'NOW()')
          : 'NULL';
        await db.execute(
          `UPDATE crm_actividades SET titulo=?, tipo=?, fecha=?, hora_inicio=?, hora_fin=?, estado=?, prioridad=?,
            cuenta_id=?, oportunidad_id=?, responsable_id=?, ubicacion=?, notas=?, resultado=?, completada_en=${completedSql}
           WHERE id=?`,
          [
            parsed.titulo, parsed.tipo, parsed.fecha, parsed.hora_inicio, parsed.hora_fin,
            parsed.estado, parsed.prioridad, linkedAccountId, parsed.oportunidad_id, ownerId,
            parsed.ubicacion, parsed.notas, parsed.resultado, id,
          ],
        );
        await db.execute(
          'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
          [user.id, 'ACTIVIDAD_ACTUALIZAR', `Actividad #${id} · ${parsed.titulo}`.slice(0, 255), ip],
        );
        return { id, created: false };
      }

      const [res] = await db.execute<ResultSetHeader>(
        `INSERT INTO crm_actividades(titulo, tipo, fecha, hora_inicio, hora_fin, estado, prioridad,
          cuenta_id, oportunidad_id, responsable_id, creado_por, ubicacion, notas, resultado, completada_en)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,${parsed.estado === 'COMPLETADA' ? 'NOW()' : 'NULL'})`,
        [
          parsed.titulo, parsed.tipo, parsed.fecha, parsed.hora_inicio, parsed.hora_fin,
          parsed.estado, parsed.prioridad, linkedAccountId, parsed.oportunidad_id, ownerId,
          user.id, parsed.ubicacion, parsed.notas, parsed.resultado,
        ],
      );
      const newId = res.insertId;
      await db.execute(
        'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [user.id, 'ACTIVIDAD_CREAR', `Actividad #${newId} · ${parsed.titulo}`.slice(0, 255), ip],
      );
      return { id: newId, created: true };
    });
  }

  async setActivityStatus(user: User, id: number, nextStatus: ActivityStatus, resultado: string | null, ip: string) {
    if (!isActivityStatus(nextStatus)) throw new OperationError('Estado de actividad no válido.');
    const team = canViewCommercialTeam(user);
    return this.transaction(async (db) => {
      const [[existing]] = await db.execute<RowDataPacket[]>(
        `SELECT id, titulo, estado FROM crm_actividades WHERE id=?${team ? '' : ' AND (responsable_id=? OR creado_por=?)'} FOR UPDATE`,
        team ? [id] : [id, user.id, user.id],
      );
      if (!existing) return 'missing' as const;
      const previous = String(existing.estado) as ActivityStatus;
      const completedSql = nextStatus === 'COMPLETADA' ? 'NOW()' : 'NULL';
      if (resultado !== null) {
        await db.execute(
          `UPDATE crm_actividades SET estado=?, resultado=?, completada_en=${completedSql} WHERE id=?`,
          [nextStatus, resultado.trim().slice(0, 4000) || null, id],
        );
      } else {
        await db.execute(
          `UPDATE crm_actividades SET estado=?, completada_en=${completedSql} WHERE id=?`,
          [nextStatus, id],
        );
      }
      await db.execute(
        'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [user.id, 'ACTIVIDAD_ESTADO', `Actividad #${id} · ${previous} → ${nextStatus} · ${existing.titulo}`.slice(0, 255), ip],
      );
      return { id, titulo: String(existing.titulo), previousStatus: previous, status: nextStatus };
    });
  }

  async deleteActivity(user: User, id: number, ip: string) {
    const team = canViewCommercialTeam(user);
    return this.transaction(async (db) => {
      const [[existing]] = await db.execute<RowDataPacket[]>(
        `SELECT id, titulo FROM crm_actividades WHERE id=?${team ? '' : ' AND (responsable_id=? OR creado_por=?)'} FOR UPDATE`,
        team ? [id] : [id, user.id, user.id],
      );
      if (!existing) return false;
      await db.execute('DELETE FROM crm_actividades WHERE id=?', [id]);
      await db.execute(
        'INSERT INTO audit_logs(user_id,event_type,description,ip_address) VALUES(?,?,?,?)',
        [user.id, 'ACTIVIDAD_ELIMINAR', `Actividad #${id} · ${existing.titulo}`.slice(0, 255), ip],
      );
      return true;
    });
  }

  async onApplicationShutdown() {
    await this.pool?.end();
  }
}
