import { commercialGoalForm, contactPage, corporateAssignmentOptions, forecastOpportunityDialog, modulePage, pipelineAccountDialogs, pipelineOpportunityDialog, profilePermissionForm, publicOpportunityPage, publicRegistration } from './forms';
import { activityIcs, calendarMonthGrid, calendarWeekRange, isActivityPriority, isActivityStatus, isActivityType } from './calendar';
import { calendarActivitiesPage, calendarAgendaPage } from './calendar-views';
import { accountDocument, duplicateAccountDocument, invalidAccountDocument, invalidAccountDocumentFields, isDuplicateAccountDocument } from './accounts';
import { dianVerificationDigit, lookupColombiaCompanyByNit } from './rues';
import { OperationError } from './operations';
import { isPlpHibernating, isPlpOperation, plpSections } from '../loyalty/plp-access';
import { isOpportunityGroup, isOpportunityWorkflowStage, opportunityAge, opportunityGroups, opportunityProbability, opportunityStateLabel, opportunityStates, opportunityToday, validOpportunityDate } from './opportunities';
import { readFileSync } from 'node:fs';
import {
  accountStatuses,
  companyTypes,
  opportunityListScope,
  visibleModuleGroups,
  SectionFilter,
  sections,
  verticalSegments,
  segmentLabels,
} from './sections';
import { tiers } from './operations';
import { ticketInput, evidence } from './ticket-actions';
import { templatePage, conversation, createForm } from './ticket-views';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Body, Controller, ForbiddenException, Get, HttpStatus, Module, Param, Post, Req, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { compare } from 'bcryptjs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { credentialVersion, PortalStore, User } from './portal.store';
import { crmEnv } from '../runtime-config';
import { canCreateCommercialAccount, canViewCommercialTeam, commercialAccountOwnerSql, commercialOpportunityOwnerSql, isB2BStoreExecutive, isCommercialExecutive, isManagedCorporateProfile, isSuperAdmin, managedCorporateProfiles, superAdminApproval } from './corporate-profiles';
import { canSeeAccounts, canSeeOpportunities, canVisitModulePath, profileModuleKeys } from './module-access';
import {
  authenticatedPage,
  accountPipeline,
  b2bStoreOpportunities,
  benefitList,
  comingSoonPage,
  commercialDashboard,
  forecastPipeline,
  dashboard,
  forgotPasswordPage,
  loginPage,
  plpHibernationPage,
  resetPasswordPage,
  ticketList,
  customerPage,
  escapeHtml,
  profile,
} from './portal.views';

function positiveInt(value: string | undefined) {
  if (value === undefined || value === '') return undefined;
  const id = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(id) && id >= 1 ? id : null;
}

function moduleScope(key: string, query: Record<string, string>, team: boolean) {
  const filter: SectionFilter = {};
  const parts: string[] = [];
  const allow: Record<string, (keyof SectionFilter)[]> = {
    oportunidades: [...(team ? ['agente' as const] : []), 'cliente', 'estado', 'etapa', 'grupo', 'desde', 'hasta', 'categoria'],
    aprobaciones: ['cliente', 'agente'],
    clientes: team
      ? ['agente', 'nivel', 'tipo_empresa', 'segmento', 'tipo_cuenta', 'cuenta']
      : ['nivel', 'tipo_empresa', 'segmento', 'tipo_cuenta', 'cuenta'],
    usuarios: ['departamento', 'rol'],
    agentes: ['departamento'],
    auditoria: ['usuario'],
  };
  for (const name of allow[key] ?? []) {
    const raw = query[name];
    if (raw === undefined || raw === '') continue;
    if (typeof raw !== 'string') return;
    if (name === 'cuenta') {
      const value = raw.trim();
      if (value.length > 180) return;
      if (!value) continue;
      filter.cuenta = value;
      parts.push('cuenta=' + encodeURIComponent(value));
    } else if (name === 'nivel') {
      if (isPlpHibernating()) continue;
      const value = raw.toUpperCase();
      if (!tiers.includes(value)) return;
      filter.nivel = value;
      parts.push('nivel=' + value);
    } else if (name === 'rol') {
      const value = raw.toUpperCase();
      if (!['ADMIN', 'SOPORTE'].includes(value)) return;
      filter.rol = value;
      parts.push('rol=' + value);
    } else if (name === 'estado') {
      const value = raw.toUpperCase();
      if (!opportunityStates.includes(value)) return;
      filter.estado = value;
      parts.push('estado=' + encodeURIComponent(value));
    } else if (name === 'etapa') {
      if (!isOpportunityWorkflowStage(raw)) return;
      filter.etapa = raw;
      parts.push('etapa=' + raw);
    } else if (name === 'grupo') {
      if (!isOpportunityGroup(raw)) return;
      filter.grupo = raw;
      parts.push('grupo=' + raw);
    } else if (name === 'desde' || name === 'hasta') {
      if (!/^\d{4}-\d\d-\d\d$/.test(raw)) return;
      filter[name] = raw;
      parts.push(name + '=' + raw);
    } else if (name === 'categoria') {
      if (!verticalSegments.includes(raw)) return;
      filter.categoria = raw;
      parts.push('categoria=' + encodeURIComponent(raw));
    } else if (name === 'tipo_empresa') {
      if (!companyTypes.includes(raw)) return;
      filter.tipo_empresa = raw;
      parts.push('tipo_empresa=' + encodeURIComponent(raw));
    } else if (name === 'segmento') {
      if (!verticalSegments.includes(raw)) return;
      filter.segmento = raw;
      parts.push('segmento=' + encodeURIComponent(raw));
    } else if (name === 'tipo_cuenta') {
      if (!accountStatuses.includes(raw)) return;
      filter.tipo_cuenta = raw;
      parts.push('tipo_cuenta=' + encodeURIComponent(raw));
    } else {
      const id = positiveInt(raw);
      if (id === null) return;
      if (id !== undefined) {
        filter[name] = id;
        parts.push(name + '=' + id);
      }
    }
  }
  return { filter, param: parts.join('&') };
}

declare module 'fastify' {
  interface Session {
    lastContact?: number;
    csrf?: string;
    userId?: number;
    credentialVersion?: string;
  }
}

const toastMessages: Record<string, { title: string; text: string; variant: 'default' | 'success' | 'error' | 'warning' }> = {
  creado: { title: 'Registro creado', text: 'El registro se guardó correctamente.', variant: 'success' },
  guardado: { title: 'Cambios guardados', text: 'Los cambios se guardaron correctamente.', variant: 'success' },
  cuenta_creada: { title: 'Cuenta creada', text: 'La cuenta corporativa quedó registrada.', variant: 'success' },
  permisos_perfil: { title: 'Permisos actualizados', text: 'Los permisos del perfil se guardaron correctamente.', variant: 'success' },
  meta_comercial: { title: 'Meta actualizada', text: 'La meta comercial se guardó correctamente.', variant: 'success' },
  b2b_pendiente: { title: 'Enviada a B2B Store', text: 'Oportunidad enviada a B2B Store para asignación.', variant: 'success' },
  b2b_tomada: { title: 'Oportunidad asignada', text: 'La oportunidad ya está en tu cartera ejecutiva.', variant: 'success' },
  b2b_no_disponible: { title: 'No disponible', text: 'La oportunidad ya no está disponible para asignación.', variant: 'warning' },
  eliminado: { title: 'Registro eliminado', text: 'El registro se eliminó correctamente.', variant: 'warning' },
  cuentas_borradas: { title: 'Cuentas eliminadas', text: 'Se borró la selección de cuentas.', variant: 'warning' },
  aprobado: { title: 'Solicitud aprobada', text: 'La solicitud fue aprobada correctamente.', variant: 'success' },
  rechazado: { title: 'Solicitud rechazada', text: 'La solicitud fue marcada como rechazada.', variant: 'warning' },
  enviado: { title: 'Solicitud enviada', text: 'Solicitud enviada para revisión.', variant: 'default' },
  leido: { title: 'Avisos leídos', text: 'Avisos marcados como leídos.', variant: 'default' },
  ayuda: { title: 'Aviso enviado', text: 'Tu asesor recibió el aviso en el portal.', variant: 'default' },
  actualizado: { title: 'Ticket actualizado', text: 'Ticket actualizado correctamente.', variant: 'success' },
  clave: { title: 'Contraseña actualizada', text: 'Tu nueva contraseña ya está activa.', variant: 'success' },
  actividad_creada: { title: 'Actividad agendada', text: 'La actividad quedó registrada en tu calendario.', variant: 'success' },
  actividad_actualizada: { title: 'Actividad actualizada', text: 'Los cambios de la actividad se guardaron.', variant: 'success' },
  actividad_eliminada: { title: 'Actividad eliminada', text: 'La actividad fue eliminada del calendario.', variant: 'warning' },
};

function csvCell(value: unknown) {
  const raw = String(value ?? '');
  const safe = /^(?:[\t\r\n]|\s*[=+\-@])/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function actionToast(action: unknown, id: unknown) {
  const act = String(action ?? '');
  if (act === 'eliminar') return 'eliminado';
  if (act === 'APROBADO' || act === superAdminApproval) return 'aprobado';
  if (act === 'RECHAZADO') return 'rechazado';
  if (act === 'solicitar' || (act === 'guardar' && !Number(id))) return 'creado';
  return 'guardado';
}
const missingUserHash = '$2b$10$qF1cLdKV0nDCamw1CfFtYuwvSq90SLeTwuUBfcTBwD/M6k0sqDVr.';
const roles = new Set(['CLIENTE', 'SOPORTE', 'ADMIN']);

function token(request: FastifyRequest) {
  return (request.session.csrf ??= randomBytes(32).toString('hex'));
}

function checkToken(request: FastifyRequest, candidate: unknown) {
  const expected = request.session.csrf;
  if (typeof candidate !== 'string' || !expected || !/^[a-f0-9]{64}$/.test(candidate)) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(candidate));
}

const portalContentPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

function sendHtml(reply: FastifyReply, content: string, status = 200) {
  return reply
    .code(status)
    .header('Cache-Control', 'no-store')
    .header('Content-Security-Policy', portalContentPolicy)
    .header('Referrer-Policy', 'no-referrer')
    .header('X-Content-Type-Options', 'nosniff')
    .type('text/html; charset=utf-8')
    .send(content);
}

@Controller()
class PortalController {
  constructor(private readonly store: PortalStore) {}

  private async currentUser(request: FastifyRequest) {
    const { userId, credentialVersion: version } = request.session;
    if (!userId) return undefined;
    if (version) {
      const user = await this.store.bySession(userId, version);
      if (user && roles.has(user.rol)) {
        if (user.rol === 'SOPORTE' && isManagedCorporateProfile(user.perfil_corporativo)) {
          user.secciones_ocultas = await this.store.profileVisibility(user.perfil_corporativo);
        }
        if (!canVisitModulePath(user, request.url)) throw new ForbiddenException('Tu perfil no tiene acceso a esta sección.');
        return user;
      }
    }
    await request.session.destroy();
    return undefined;
  }

  private render(reply: FastifyReply, request: FastifyRequest, user: User, title: string, content: string) {
    const query = (request.query ?? {}) as Record<string, string>;
    const toastKey =
      query.toast ||
      (query.guardado !== undefined ? 'guardado' : query.ayuda !== undefined ? 'ayuda' : '');
    const toast = toastMessages[toastKey];
    return sendHtml(
      reply,
      authenticatedPage(title, user, token(request), content, request.url.split('?')[0], toast),
    );
  }

  private lockedPlpAccess(reply: FastifyReply, user: User) {
    reply.header('Cache-Control', 'no-store');
    return user.rol === 'ADMIN'
      ? reply.redirect('/plp', HttpStatus.FOUND)
      : reply.code(HttpStatus.NOT_FOUND).send();
  }

  private async commercialData(user: User, query: Record<string, string>, corporateAdvisorsOnly = false) {
    const dateRe = /^\d{4}-\d\d-\d\d$/;
    const desde = dateRe.test(query.desde ?? '') ? query.desde : undefined;
    const hasta = dateRe.test(query.hasta ?? '') ? query.hasta : undefined;
    const periodo = !desde && !hasta && query.periodo === 'todo' ? 'todo' : undefined;
    const categoria = verticalSegments.includes(query.categoria ?? '') ? query.categoria : undefined;
    let ejecutivo = canViewCommercialTeam(user) ? positiveInt(query.ejecutivo) || undefined : undefined;
    if (corporateAdvisorsOnly && ejecutivo) {
      const [advisor] = await this.store.query(
        "SELECT id FROM usuarios WHERE id=? AND rol='SOPORTE' AND perfil_corporativo='EJECUTIVO_CORP'",
        [ejecutivo],
      );
      if (!advisor) ejecutivo = undefined;
    }
    return this.store.commercialSummary(user, { desde, hasta, categoria, ejecutivo, periodo });
  }

  @Get('/favicon.ico')
  favicon(@Res() reply: FastifyReply) {
    return reply.redirect('/public/favicon-crm.png', HttpStatus.FOUND);
  }

  @Get(['/', '/login', '/views/login.php'])
  loginForm(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    if (request.session.userId) return reply.redirect('/inicio', HttpStatus.FOUND);
    const query = (request.query ?? {}) as Record<string, string>;
    const notice = query.restablecida ? 'Tu contraseña se actualizó. Ya puedes ingresar.' : '';
    return sendHtml(reply, loginPage(token(request), '', notice));
  }

  @Get('/olvide-clave')
  forgotForm(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    if (request.session.userId) return reply.redirect('/inicio', HttpStatus.FOUND);
    return sendHtml(reply, forgotPasswordPage(token(request), request.url.endsWith('?enviado')));
  }

  @Post('/olvide-clave')
  @RouteConfig({ rateLimit: { max: 5, timeWindow: '15 minutes' } })
  async sendReset(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (!form || !checkToken(request, form.csrf)) {
      return sendHtml(
        reply,
        forgotPasswordPage(token(request), false, 'La sesión expiró. Intenta nuevamente.'),
        403,
      );
    }
    const email = typeof form.email === 'string' ? form.email.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendHtml(
        reply,
        forgotPasswordPage(token(request), false, 'Ingresa un correo electrónico válido.'),
        400,
      );
    }
    await this.store.createPasswordReset(email, request.ip);
    return reply.redirect('/olvide-clave?enviado', 303);
  }

  @Get('/restablecer-clave/:token')
  async resetForm(@Param('token') resetToken: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const valid = await this.store.findValidReset(resetToken);
    return sendHtml(
      reply,
      resetPasswordPage(token(request), resetToken, Boolean(valid), '', valid?.email ?? ''),
      valid ? 200 : 400,
    );
  }

  @Post('/restablecer-clave/:token')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '15 minutes' } })
  async saveReset(
    @Param('token') resetToken: string,
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (!form || !checkToken(request, form.csrf)) return reply.code(403).send();
    const valid = await this.store.findValidReset(resetToken);
    if (!valid) {
      return sendHtml(reply, resetPasswordPage(token(request), resetToken, false), 400);
    }
    const next = typeof form.nueva === 'string' ? form.nueva : '';
    const confirm = typeof form.confirmar === 'string' ? form.confirmar : '';
    if (next !== confirm) {
      return sendHtml(
        reply,
        resetPasswordPage(
          token(request),
          resetToken,
          true,
          'Las contraseñas no coinciden.',
          valid.email,
        ),
        400,
      );
    }
    try {
      await this.store.completePasswordReset(resetToken, next, request.ip);
      return reply.redirect('/login?restablecida=1', 303);
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      return sendHtml(
        reply,
        resetPasswordPage(token(request), resetToken, true, error.message, valid.email),
        400,
      );
    }
  }

  @Post('/login')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async login(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (!checkToken(request, form?.csrf)) {
      return sendHtml(
        reply,
        loginPage(token(request), 'La sesión expiró. Intenta nuevamente.'),
        HttpStatus.FORBIDDEN,
      );
    }
    const email = typeof form?.email === 'string' ? form.email.trim() : '';
    const password = typeof form?.password === 'string' ? form.password.trim() : '';
    if (!email || !password || email.length > 254 || password.length > 256) {
      return sendHtml(
        reply,
        loginPage(token(request), 'Revisa el correo y la contraseña.'),
        HttpStatus.BAD_REQUEST,
      );
    }

    let user: Awaited<ReturnType<PortalStore['byEmail']>>;
    try {
      user = await this.store.byEmail(email);
    } catch {
      return sendHtml(
        reply,
        loginPage(token(request), 'La base de pruebas no está disponible.'),
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const hash = user?.password?.replace(/^\$2y\$/, '$2b$') ?? missingUserHash;
    const valid = await compare(password, hash);
    if (!valid || !user || !roles.has(user.rol)) {
      return sendHtml(reply, loginPage(token(request), 'Credenciales incorrectas.'), HttpStatus.UNAUTHORIZED);
    }

    await request.session.regenerate();
    request.session.userId = user.id;
    request.session.credentialVersion = credentialVersion(user.password);
    token(request);
    await this.store.audit(user.id, 'LOGIN', request.ip);
    return reply.redirect('/inicio', HttpStatus.SEE_OTHER);
  }

  @Post('/logout')
  async logout(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (!checkToken(request, form?.csrf)) return reply.code(HttpStatus.FORBIDDEN).send();
    const id = request.session.userId;
    await request.session.destroy();
    if (id) await this.store.audit(id, 'LOGOUT', request.ip);
    return reply.redirect('/login', HttpStatus.SEE_OTHER);
  }

  @Get('/inicio')
  async home(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (user.rol === 'CLIENTE') return reply.redirect('/dashboard', HttpStatus.FOUND);
    const module = visibleModuleGroups(user).find((group) => group.key !== 'configuracion');
    const target = module?.href ?? ['/tickets', '/tickets/plantillas', '/portal/registros', '/perfil']
      .find((path) => canVisitModulePath(user, path));
    if (target) return reply.redirect(target, HttpStatus.FOUND);
    return this.render(reply, request, user, 'Inicio', '<article class="card"><h1>Sin módulos asignados</h1><p>Tu perfil aún no tiene módulos habilitados.</p></article>');
  }

  @Get('/metas-comerciales')
  async commercialGoals(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    const goals = await this.store.commercialGoals(user);
    return this.render(reply, request, user, 'Metas comerciales', commercialGoalForm(token(request), goals));
  }

  @Post('/metas-comerciales')
  async updateCommercialGoal(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user || !form || !checkToken(request, form.csrf)) return reply.code(403).send();
    const id = typeof form.id === 'string' ? positiveInt(form.id) : undefined;
    if (id == null || typeof form.monto !== 'string') return reply.code(400).send();
    const erpValue = form.venta_total_erp;
    if (erpValue !== undefined && typeof erpValue !== 'string') return reply.code(400).send();
    try {
      await this.store.saveCommercialGoal(user, id, form.monto, request.ip, erpValue);
      return reply.redirect('/metas-comerciales?toast=meta_comercial#meta-' + id, HttpStatus.SEE_OTHER);
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      const csrf = token(request);
      const goals = await this.store.commercialGoals(user);
      const content = commercialGoalForm(csrf, goals, { id, value: form.monto, erpValue, message: error.message });
      return sendHtml(reply, authenticatedPage('Metas comerciales', user, csrf, content, '/metas-comerciales'), 400);
    }
  }

  @Get('/permisos-perfil')
  async profilePermissions(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    const { perfil } = (request.query ?? {}) as Record<string, unknown>;
    if (perfil !== undefined && !isManagedCorporateProfile(perfil)) return reply.code(400).send();
    const selected = perfil ?? managedCorporateProfiles[0];
    const hidden = await this.store.profileVisibility(selected);
    return this.render(reply, request, user, 'Permisos por perfil', profilePermissionForm(token(request), selected, hidden));
  }

  @Post('/permisos-perfil')
  async updateProfilePermissions(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user || !isSuperAdmin(user) || !form || !checkToken(request, form.csrf)) return reply.code(403).send();
    const { perfil, visible } = form;
    if (!isManagedCorporateProfile(perfil)) return reply.code(400).send();
    const selected = visible === undefined ? [] : Array.isArray(visible) ? visible : [visible];
    if (selected.some((key) => typeof key !== 'string' || !profileModuleKeys.includes(key))) return reply.code(400).send();
    await this.store.saveProfileVisibility(user, perfil, profileModuleKeys.filter((key) => !selected.includes(key)), request.ip);
    return reply.redirect('/permisos-perfil?perfil=' + perfil + '&toast=permisos_perfil', HttpStatus.SEE_OTHER);
  }

  @Get(['/app/:group', '/app/:group/:sub'])
  async upcoming(
    @Param('group') groupKey: string,
    @Param('sub') subKey: string | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (isPlpHibernating() && groupKey === 'plp') return this.lockedPlpAccess(reply, user);
    const group = visibleModuleGroups(user).find((g) => g.key === groupKey);
    if (!group) return reply.code(404).send();
    const item = group.items?.find((i) => i.slug === (subKey ?? ''));
    if (!item) return reply.code(404).send();
    return this.render(reply, request, user, item.label, comingSoonPage(group, item, user));
  }

  @Get('/app/calendario')
  async calendarAgenda(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (user.rol === 'CLIENTE') return reply.code(403).send();
    const query = (request.query ?? {}) as Record<string, string>;
    const today = opportunityToday();
    const view = query.vista === 'semana' ? 'semana' : 'mes';
    const monthKey = /^\d{4}-\d{2}$/.test(query.mes ?? '')
      ? query.mes
      : (validOpportunityDate(query.fecha ?? '') ? query.fecha.slice(0, 7) : today.slice(0, 7));
    const anchorDate = validOpportunityDate(query.fecha ?? '') ? query.fecha : (monthKey === today.slice(0, 7) ? today : `${monthKey}-01`);
    const range = view === 'semana' ? calendarWeekRange(anchorDate, today) : calendarMonthGrid(monthKey, today);
    const selectedDate = validOpportunityDate(query.fecha ?? '')
      ? query.fecha
      : (today >= range.rangeStart && today <= range.rangeEnd ? today : (view === 'semana' ? range.rangeStart : `${monthKey}-01`));
    const tipo = isActivityType(query.tipo) ? query.tipo : undefined;
    const estado = isActivityStatus(query.estado) ? query.estado : undefined;
    const responsable = canViewCommercialTeam(user) ? positiveInt(query.responsable) || undefined : undefined;

    const data = await this.store.calendarData(user, {
      rangeStart: range.rangeStart,
      rangeEnd: range.rangeEnd,
      tipo,
      estado,
      responsable,
      includeMilestones: true,
    });
    const autoOpen = query.nueva === '1'
      ? {
          fecha: validOpportunityDate(query.fecha ?? '') ? query.fecha : today,
          cuenta: positiveInt(query.cuenta) || undefined,
          oportunidad: positiveInt(query.oportunidad) || undefined,
        }
      : undefined;

    return this.render(
      reply,
      request,
      user,
      'Agenda comercial',
      calendarAgendaPage(user, token(request), {
        view,
        monthKey,
        anchorDate,
        selectedDate,
        filters: { tipo, estado, responsable },
        ...data,
        autoOpen,
      }),
    );
  }

  @Get('/app/calendario/actividades')
  async calendarActivities(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (user.rol === 'CLIENTE') return reply.code(403).send();
    const query = (request.query ?? {}) as Record<string, string>;
    const validTabs = ['vencidas', 'hoy', 'semana', 'completadas', 'todas'] as const;
    const tab = (validTabs as readonly string[]).includes(query.tab ?? '')
      ? (query.tab as (typeof validTabs)[number])
      : 'hoy';
    const tipo = isActivityType(query.tipo) ? query.tipo : undefined;
    const prioridad = isActivityPriority(query.prioridad) ? query.prioridad : undefined;
    const responsable = canViewCommercialTeam(user) ? positiveInt(query.responsable) || undefined : undefined;

    const data = await this.store.calendarData(user, {
      tipo,
      prioridad,
      responsable,
      includeMilestones: false,
    });
    const today = opportunityToday();
    const autoOpen = query.nueva === '1'
      ? {
          fecha: validOpportunityDate(query.fecha ?? '') ? query.fecha : today,
          cuenta: positiveInt(query.cuenta) || undefined,
          oportunidad: positiveInt(query.oportunidad) || undefined,
        }
      : undefined;

    return this.render(
      reply,
      request,
      user,
      'Actividades',
      calendarActivitiesPage(user, token(request), {
        tab,
        filters: { tipo, prioridad, responsable },
        activities: data.activities,
        accounts: data.accounts,
        opportunities: data.opportunities,
        advisors: data.advisors,
        autoOpen,
      }),
    );
  }

  @Get('/app/calendario/actividades/:id.ics')
  async downloadActivityIcs(@Param('id') value: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user || user.rol === 'CLIENTE') return reply.code(403).send();
    const id = positiveInt(value);
    if (!id) return reply.code(400).send();
    const activity = await this.store.activityById(user, id);
    if (!activity) return reply.code(404).send();
    return reply
      .type('text/calendar; charset=utf-8')
      .header('Cache-Control', 'private, no-store')
      .header('Content-Disposition', `attachment; filename="actividad-${id}.ics"`)
      .send(activityIcs(activity));
  }

  @Post('/app/calendario/actividades/guardar')
  @RouteConfig({ rateLimit: { max: 40, timeWindow: '1 minute' } })
  async saveCalendarActivity(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || user.rol === 'CLIENTE' || !form || !checkToken(request, form.csrf)) {
      return reply.code(403).send({ message: 'Se requiere una sesión autorizada para guardar la actividad.' });
    }
    const id = typeof form.id === 'string' && /^\d+$/.test(form.id) ? Number(form.id) : 0;
    try {
      const saved = await this.store.saveActivity(user, id, form, request.ip);
      if (!request.headers.accept?.includes('application/json')) {
        return reply.redirect(
          `/app/calendario?toast=${saved.created ? 'actividad_creada' : 'actividad_actualizada'}`,
          HttpStatus.SEE_OTHER,
        );
      }
      return reply.code(saved.created ? 201 : 200).send(saved);
    } catch (error) {
      if (error instanceof OperationError) return reply.code(422).send({ message: error.message });
      throw error;
    }
  }

  @Post('/app/calendario/actividades/estado')
  async updateCalendarActivityStatus(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || user.rol === 'CLIENTE' || !form || !checkToken(request, form.csrf)) {
      return reply.code(403).send({ message: 'No tienes permiso para actualizar esta actividad.' });
    }
    const id = typeof form.id === 'string' ? positiveInt(form.id) : undefined;
    const estado = form.estado;
    if (!id || !isActivityStatus(estado)) {
      return reply.code(400).send({ message: 'Revisa la actividad y el estado indicado.' });
    }
    const resultado = typeof form.resultado === 'string' ? form.resultado : null;
    try {
      const result = await this.store.setActivityStatus(user, id, estado, resultado, request.ip);
      if (result === 'missing') return reply.code(404).send({ message: 'La actividad ya no está disponible.' });
      return reply.code(200).send(result);
    } catch (error) {
      if (error instanceof OperationError) return reply.code(422).send({ message: error.message });
      throw error;
    }
  }

  @Post('/app/calendario/actividades/eliminar')
  async removeCalendarActivity(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || user.rol === 'CLIENTE' || !form || !checkToken(request, form.csrf)) {
      return reply.code(403).send({ message: 'No tienes permiso para eliminar esta actividad.' });
    }
    const id = typeof form.id === 'string' ? positiveInt(form.id) : undefined;
    if (!id) return reply.code(400).send({ message: 'Actividad no válida.' });
    const deleted = await this.store.deleteActivity(user, id, request.ip);
    if (!deleted) return reply.code(404).send({ message: 'La actividad ya no está disponible.' });
    if (!request.headers.accept?.includes('application/json')) {
      const back = typeof request.headers.referer === 'string' && request.headers.referer.includes('/app/calendario/actividades')
        ? '/app/calendario/actividades?toast=actividad_eliminada'
        : '/app/calendario?toast=actividad_eliminada';
      return reply.redirect(back, HttpStatus.SEE_OTHER);
    }
    return reply.code(200).send({ id, deleted: true });
  }

  @Get('/app/cuentas/estado')
  async accountStatusPipeline(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (user.rol === 'CLIENTE') return reply.code(403).send();
    const admin = user.rol === 'ADMIN';
    const csrf = token(request);
    const [rows, dialogs, opportunityAdvisors] = await Promise.all([
      this.store.accountPipeline(user),
      pipelineAccountDialogs(this.store, csrf, user),
      canSeeOpportunities(user) ? corporateAssignmentOptions(this.store, user) : undefined,
    ]);
    const opportunityDialog = canSeeOpportunities(user) ? pipelineOpportunityDialog(csrf, opportunityAdvisors) : '';
    return this.render(reply, request, user, 'Estado (Pipeline)', accountPipeline(rows, admin, csrf, user) + dialogs + opportunityDialog);
  }

  @Post('/app/cuentas/estado/oportunidades')
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async createPipelineOpportunity(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || !['ADMIN', 'SOPORTE'].includes(user.rol) || !form || !checkToken(request, form.csrf)) {
      return reply.code(403).send({ message: 'Se requiere una sesión autorizada para crear la oportunidad.' });
    }
    try {
      const id = await this.store.change(user, 'oportunidades', { ...form, id: '0', action: 'guardar' }, request.ip);
      if (isB2BStoreExecutive(user)) {
        return reply.code(201).send({
          id, pendingAssignment: true,
          path: canVisitModulePath(user, '/app/oportunidades/b2b-store') ? '/app/oportunidades/b2b-store' : undefined,
        });
      }
      return reply.code(201).send({ id });
    } catch (error) {
      if (error instanceof OperationError) return reply.code(422).send({ message: error.message });
      throw error;
    }
  }

  @Get('/app/cuentas/estado/editar/:id')
  async pipelineAccountData(@Param('id') value: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (user?.rol !== 'ADMIN') return reply.code(403).send({ message: 'Se requiere una sesión de administración para editar la cuenta.' });
    const id = positiveInt(value);
    if (!id) return reply.code(400).send({ message: 'La cuenta no es válida.' });
    const account = await this.store.customer(user, id);
    if (!account) return reply.code(404).send({ message: 'La cuenta ya no está disponible.' });
    const [contact] = await this.store.accountContacts(id);
    const document = accountDocument(account.tax_id);
    return reply.send({
      id, tax_id: document?.key ?? account.tax_id, tax_id_dv: document?.verificationDigit ?? '', nombre_empresa: account.nombre_empresa || account.nombre,
      tipo_cuenta: account.tipo_cuenta, origen: account.tipo_cuenta, tipo_empresa: account.tipo_empresa,
      segmento_vertical: account.segmento_vertical, asignado: account.agente_id, ownerLabel: account.agente,
      contacto_id: contact?.id ?? null, contacto_nombre: contact?.nombre ?? null,
      contacto_telefono: contact?.telefono ?? null, contacto_correo: contact?.correo ?? null,
    });
  }

  @Post('/app/cuentas/estado/editar')
  async pipelineAccountUpdate(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (user?.rol !== 'ADMIN' || !form || !checkToken(request, form.csrf)) {
      return reply.code(403).send({ message: 'Se requiere una sesión de administración para editar la cuenta.' });
    }
    const id = typeof form.id === 'string' ? positiveInt(form.id) : undefined;
    if (!id) return reply.code(400).send({ message: 'La cuenta no es válida.' });
    try {
      const result = await this.store.updatePipelineAccount(id, user, request.ip, form);
      if (result.kind === 'missing') return reply.code(404).send({ message: 'La cuenta ya no está disponible.' });
      if (result.kind === 'conflict') return reply.code(409).send({ message: 'El estado o el contacto principal cambió. Vuelve a abrir la cuenta.' });
      if (result.kind === 'contact-role-required') {
        return reply.code(422).send({
          code: 'APERTURA_CARGO_REQUERIDO',
          message: `Selecciona el cargo del contacto para pasar la cuenta a ${result.stageLabel}.`,
        });
      }
      return reply.send(result.account);
    } catch (error) {
      if (isDuplicateAccountDocument(error)) return reply.code(409).send({ message: duplicateAccountDocument });
      if (error instanceof OperationError) return reply.code(422).send({ message: error.message });
      throw error;
    }
  }

  @Post('/app/cuentas/estado/mover')
  async moveAccountStatus(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user || !canCreateCommercialAccount(user) || !checkToken(request, form?.csrf)) {
      return reply.code(403).send({ message: 'No tienes permiso para mover esta cuenta.' });
    }
    const id = typeof form?.id === 'string' ? positiveInt(form.id) : undefined;
    const from = form?.origen;
    const status = form?.estado;
    if (!id || typeof from !== 'string' || from.length > 40 || typeof status !== 'string' || !accountStatuses.includes(status)) {
      return reply.code(400).send({ message: 'Revisa la cuenta y el estado de destino.' });
    }
    if (status === 'FORECAST' && !canSeeOpportunities(user)) {
      return reply.code(403).send({ message: 'Tu perfil necesita acceso a Oportunidades para mover cuentas a Forecast.' });
    }

    let result;
    try {
      result = await this.store.moveAccountStatus(user, id, from, status, request.ip, form ?? {});
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      return reply.code(422).send({ message: error.message });
    }
    if (typeof result === 'object' && 'contact' in result) {
      const stageLabel = status === 'REACTIVACIÓN' ? 'Reactivación' : 'Apertura';
      return reply.code(422).send({
        code: 'APERTURA_CONTACTO_REQUERIDO',
        message: `Completa el contacto antes de mover la cuenta a ${stageLabel}.`,
        contact: result.contact,
      });
    }
    if (result === 'missing') return reply.code(404).send({ message: 'La cuenta ya no está disponible.' });
    if (result === 'conflict') {
      return reply.code(409).send({ message: 'El estado de la cuenta cambió. Actualiza el tablero para continuar.' });
    }
    if (!request.headers.accept?.includes('application/json')) {
      return reply.redirect('/app/cuentas/estado?toast=guardado', HttpStatus.SEE_OTHER);
    }
    const reverted = form?.revertido === '1';
    if (typeof result === 'object') {
      if (isB2BStoreExecutive(user)) {
        return reply.code(HttpStatus.OK).send({
          status, previous: from, reverted, id: result.opportunityId, pendingAssignment: true,
          path: canVisitModulePath(user, '/app/oportunidades/b2b-store') ? '/app/oportunidades/b2b-store' : undefined,
        });
      }
      const path = canVisitModulePath(user, '/portal/oportunidades')
        ? '/portal/oportunidades?editar=' + result.opportunityId : '/app/oportunidades/forecast';
      return reply.code(HttpStatus.OK).send({ status, previous: from, reverted, id: result.opportunityId, path });
    }
    return reply.code(HttpStatus.OK).send({ status, previous: from, reverted });
  }

  @Get('/app/cuentas/estado/historial')
  async accountPipelineHistory(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || !isSuperAdmin(user)) {
      return reply.code(403).send({ message: 'Solo el perfil SuperAdmin puede consultar el historial de cambios.' });
    }
    const items = await this.store.pipelineMoveHistory('accounts');
    return reply.send({ kind: 'accounts', items });
  }

  @Get('/app/oportunidades/b2b-store')
  async storeOpportunityQueue(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    const rows = await this.store.pendingStoreOpportunities();
    return this.render(reply, request, user, 'B2B Store', b2bStoreOpportunities(rows, user, token(request)));
  }

  @Post('/app/oportunidades/b2b-store/tomar')
  async claimStoreOpportunity(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user || !checkToken(request, form?.csrf)) return reply.code(403).send();
    const id = typeof form?.id === 'string' ? positiveInt(form.id) : undefined;
    if (!id) return reply.code(400).send();
    const queue = '/app/oportunidades/b2b-store';
    if (!await this.store.claimStoreOpportunity(user, id, request.ip)) {
      return reply.redirect(queue + '?toast=b2b_no_disponible', HttpStatus.SEE_OTHER);
    }
    const path = canVisitModulePath(user, '/portal/oportunidades') ? '/portal/oportunidades'
      : canVisitModulePath(user, '/app/oportunidades/forecast') ? '/app/oportunidades/forecast' : queue;
    return reply.redirect(path + '?toast=b2b_tomada', HttpStatus.SEE_OTHER);
  }

  @Get(['/app/oportunidades', '/app/oportunidades/forecast'])
  async opportunityForecast(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (user.rol === 'CLIENTE') return reply.code(403).send();
    const [path, queryString] = request.url.split('?');
    if (path === '/app/oportunidades') {
      return reply.redirect('/app/oportunidades/forecast' + (queryString ? '?' + queryString : ''), HttpStatus.FOUND);
    }
    const query = (request.query ?? {}) as Record<string, string>;
    const csrf = token(request);
    const [data, createDialog] = await Promise.all([
      this.commercialData(user, query),
      forecastOpportunityDialog(this.store, csrf, user),
    ]);
    return this.render(reply, request, user, 'Forecast (Pipeline)', forecastPipeline(user, data, csrf) + createDialog);
  }

  @Post('/app/oportunidades/forecast/crear')
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async createForecastOpportunity(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || !['ADMIN', 'SOPORTE'].includes(user.rol) || !canSeeAccounts(user) || !form || !checkToken(request, form.csrf)) {
      return reply.code(403).send({ message: 'Se requiere una sesión autorizada para crear la oportunidad.' });
    }
    try {
      const id = await this.store.change(user, 'oportunidades', { ...form, id: '0', action: 'guardar' }, request.ip);
      if (isB2BStoreExecutive(user)) {
        return reply.code(201).send({
          id, pendingAssignment: true,
          path: canVisitModulePath(user, '/app/oportunidades/b2b-store') ? '/app/oportunidades/b2b-store' : undefined,
        });
      }
      return reply.code(201).send({ id });
    } catch (error) {
      if (error instanceof OperationError) return reply.code(422).send({ message: error.message });
      throw error;
    }
  }

  @Post('/app/oportunidades/forecast/mover')
  async moveForecastOpportunity(
    @Body() body: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user || !['ADMIN', 'SOPORTE'].includes(user.rol) || !checkToken(request, body?.csrf)) {
      return reply.code(403).send({ message: 'No tienes permiso para mover esta oportunidad.' });
    }
    const id = typeof body?.id === 'string' ? positiveInt(body.id) : undefined;
    const origin = body?.origen;
    const stage = body?.estado;
    if (!id || typeof origin !== 'string' || origin.length > 30 || typeof stage !== 'string' || !isOpportunityWorkflowStage(stage)) {
      return reply.code(400).send({ message: 'Revisa la oportunidad y la etapa de destino.' });
    }
    let result;
    try {
      result = await this.store.moveOpportunity(user, id, origin, stage, request.ip, body);
    } catch (error) {
      if (error instanceof OperationError) return reply.code(422).send({ message: error.message });
      throw error;
    }
    if (result === 'missing') return reply.code(404).send({ message: 'La oportunidad ya no está disponible.' });
    if (result === 'conflict') return reply.code(409).send({ message: 'La etapa cambió. Recarga el embudo antes de mover esta oportunidad.' });
    if (typeof result === 'object' && result.kind === 'purchase-order-required') {
      return reply.code(422).send({ code: 'ORDEN_COMPRA_REQUERIDA', purchaseOrder: result.purchaseOrder });
    }
    if (typeof result === 'object' && result.kind === 'billing-required') {
      return reply.code(422).send({ code: 'FACTURACION_REQUERIDA', billing: result.billing });
    }
    if (typeof result === 'object' && result.kind === 'loss-reason-required') {
      return reply.code(422).send({ code: 'MOTIVO_PERDIDA_REQUERIDO', loss: result.loss });
    }
    if (!request.headers.accept?.includes('application/json')) {
      return reply.redirect('/app/oportunidades/forecast?toast=guardado', HttpStatus.SEE_OTHER);
    }
    const reverted = body?.revertido === '1';
    return reply.code(HttpStatus.OK).send({
      status: stage,
      previous: origin,
      reverted,
      ...(typeof result === 'object' && 'billing' in result ? { billing: result.billing } : {}),
      ...(typeof result === 'object' && 'purchaseOrder' in result ? { purchaseOrder: result.purchaseOrder } : {}),
      ...(typeof result === 'object' && 'loss' in result ? { loss: result.loss } : {}),
    });
  }

  @Get('/app/oportunidades/forecast/historial')
  async forecastPipelineHistory(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || !isSuperAdmin(user)) {
      return reply.code(403).send({ message: 'Solo el perfil SuperAdmin puede consultar el historial de cambios.' });
    }
    const items = await this.store.pipelineMoveHistory('forecast');
    return reply.send({ kind: 'forecast', items });
  }

  @Get('/dashboard')
  async dashboard(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    const query = (request.query ?? {}) as Record<string, string>;
    if (user.rol !== 'CLIENTE') {
      const data = await this.commercialData(user, query, true);
      return this.render(reply, request, user, 'Tablero comercial', commercialDashboard(user, data));
    }
    if (isPlpHibernating()) return reply.redirect('/perfil', HttpStatus.FOUND);
    const [tickets, data] = await Promise.all([
      this.store.tickets(user),
      this.store.summary(user),
    ]);
    return this.render(reply, request, user, 'Mi dashboard', dashboard(user, tickets, data));
  }

  @Get('/plp')
  async plpDashboard(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (isPlpHibernating()) {
      if (user.rol !== 'ADMIN') return reply.header('Cache-Control', 'no-store').code(HttpStatus.NOT_FOUND).send();
      return this.render(reply, request, user, 'PLP en hibernación', plpHibernationPage());
    }
    const [tickets, data] = await Promise.all([
      canVisitModulePath(user, '/tickets') ? this.store.tickets(user) : [],
      this.store.summary(user),
    ]);
    const assigned = user.rol === 'SOPORTE' ? tickets.filter((t) => t.soporte_id === user.id) : tickets;
    return this.render(reply, request, user, 'Resumen PLP', dashboard(user, assigned, data));
  }

  @Get('/clientes/:id')
  async customer(@Param('id') id: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    const customer = await this.store.customer(user, Number(id), true);
    if (!customer) return reply.code(404).send();
    const team = canViewCommercialTeam(user);
    const [benefits, tickets, contacts, opportunities] = await Promise.all([
      isPlpHibernating() || !canVisitModulePath(user, '/plp') ? [] : this.store.benefits(customer),
      canVisitModulePath(user, '/tickets') ? this.store.tickets(user, undefined, customer.id) : [],
      this.store.accountContacts(customer.id),
      user.rol !== 'CLIENTE' && canSeeOpportunities(user)
        ? this.store.query(
            'SELECT o.id,o.fecha_cierre,o.lineas_solucion,o.estado,u.nombre asesor FROM oportunidades o JOIN usuarios u ON u.id=o.asesor_id WHERE o.cliente_id=?' +
              (team ? '' : ' AND ' + commercialOpportunityOwnerSql(user) + '=?') + ' ORDER BY o.id DESC LIMIT 5',
            team ? [customer.id] : [customer.id, user.id],
          )
        : [],
    ]);
    return this.render(
      reply,
      request,
      user,
      'Cuenta · ' + customer.nombre,
      customerPage(user, customer, benefits, tickets, contacts, opportunities, token(request)),
    );
  }

  @Post('/clientes/:id/contactos')
  async saveContact(
    @Param('id') id: string,
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    if (!form || !checkToken(request, form.csrf)) return reply.code(403).send();
    const accountId = Number(id);
    if (!Number.isSafeInteger(accountId) || accountId <= 0) return reply.code(404).send();
    try {
      const toast = await this.store.saveAccountContact(user, accountId, form, request.ip);
      return reply.redirect(`/clientes/${accountId}?toast=${toast}#contactos`, 303);
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      return sendHtml(
        reply,
        authenticatedPage(
          'Revisar contacto',
          user,
          token(request),
          '<article class="card fields"><p role="alert">' +
            escapeHtml(error.message) +
            `</p><a href="/clientes/${accountId}">Volver a la cuenta</a></article>`,
          '/clientes/' + accountId,
        ),
        400,
      );
    }
  }

  @Post('/portal/clientes/consultar-documento')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  async checkAccountDocument(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user || !canCreateCommercialAccount(user) || !checkToken(request, form?.csrf)) return reply.code(403).send();
    reply.header('Cache-Control', 'private, no-store');
    const document = accountDocument(form?.tax_id, form?.tax_id_dv);
    if (!document) return reply.code(400).send({ message: invalidAccountDocumentFields });
    const calculatedDv = dianVerificationDigit(document.key);
    const result = await this.store.lookupAccountDocument(user, document.key);
    if (result.kind === 'restricted') return reply.code(409).send({ kind: 'restricted', message: duplicateAccountDocument });
    if (result.kind === 'account') {
      const editingId = /^\d+$/.test(String(form?.id ?? '')) ? Number(form?.id) : 0;
      if (!editingId || editingId !== Number(result.id)) {
        return reply.send({ ...result, calculatedDv });
      }
    }

    const rues = await lookupColombiaCompanyByNit(document.key);
    if (rues.company) {
      const internalData = result.kind === 'opportunity' || result.kind === 'lead'
        ? (result.data as Record<string, unknown>)
        : undefined;
      return reply.send({
        kind: 'rues',
        document: {
          key: rues.company.nit,
          verificationDigit: rues.company.dv,
          formatted: rues.company.dv ? `${rues.company.nit}-${rues.company.dv}` : rues.company.nit,
        },
        calculatedDv,
        company: rues.company,
        data: {
          nombre: rues.company.razonSocial,
          contacto: String(internalData?.contacto ?? '').trim() || rues.company.representanteLegal,
          telefono: String(internalData?.telefono ?? '').trim(),
          correo: String(internalData?.correo ?? '').trim(),
        },
        internalKind: result.kind === 'opportunity' || result.kind === 'lead' ? result.kind : undefined,
      });
    }

    if (result.kind === 'opportunity' || result.kind === 'lead') {
      return reply.send({ ...result, calculatedDv });
    }
    if (result.kind === 'account') {
      return reply.send({ ...result, calculatedDv, externalUnavailable: rues.unavailable });
    }
    return reply.send({
      kind: 'none',
      calculatedDv,
      externalUnavailable: rues.unavailable,
      message: rues.unavailable
        ? 'No se pudo consultar el registro RUES en este momento. Puedes ingresar los datos manualmente.'
        : 'No se encontró registro mercantil en RUES para este documento. Puedes completar la cuenta manualmente.',
    });
  }

  @Post('/portal/clientes/alta-rapida')
  @RouteConfig({ rateLimit: { max: 20, timeWindow: '1 minute' } })
  async quickCreateAccount(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    reply.header('Cache-Control', 'private, no-store');
    if (!user || !canCreateCommercialAccount(user) || !form || !checkToken(request, form.csrf)) {
      return reply.code(403).send({ message: 'Se requiere una sesión autorizada para crear la cuenta.' });
    }
    const { tax_id, tax_id_dv, nombre_empresa, contacto_nombre, contacto_telefono, contacto_correo,
      tipo_cuenta, tipo_empresa, segmento_vertical, asignado } = form;
    const document = accountDocument(tax_id, tax_id_dv);
    if (!document) return reply.code(400).send({ message: invalidAccountDocumentFields });
    try {
      const id = await this.store.change(user, 'clientes', {
        id: '0', action: 'guardar', tax_id, tax_id_dv, nombre_empresa, contacto_nombre, contacto_telefono, contacto_correo,
        tipo_cuenta, tipo_empresa, segmento_vertical, asignado,
      }, request.ip);
      return reply.code(201).send({ id, name: String(nombre_empresa).trim(), nit: document.formatted });
    } catch (error) {
      if (isDuplicateAccountDocument(error)) {
        const existing = await this.store.lookupAccountDocument(user, document.key);
        return reply.code(409).send({
          message: duplicateAccountDocument,
          ...(existing.kind === 'account' ? { account: existing } : {}),
        });
      }
      if (error instanceof OperationError) return reply.code(400).send({ message: error.message });
      throw error;
    }
  }

  @Get('/portal/clientes/exportar')
  async exportClients(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    if (user.rol !== 'ADMIN') return reply.code(403).send();
    const scope = moduleScope('clientes', request.query as Record<string, string>, true);
    if (!scope) return reply.code(404).send();
    const where = ["u.rol='CLIENTE'"];
    const params: (number | string)[] = [];
    if (scope.filter.agente) {
      where.push('u.agente_id=?');
      params.push(scope.filter.agente);
    }
    if (scope.filter.nivel) {
      where.push('u.nivel=?');
      params.push(scope.filter.nivel);
    }
    if (scope.filter.tipo_empresa) {
      where.push('u.tipo_empresa=?');
      params.push(scope.filter.tipo_empresa);
    }
    if (scope.filter.segmento) {
      where.push('u.segmento_vertical=?');
      params.push(scope.filter.segmento);
    }
    if (scope.filter.tipo_cuenta) {
      where.push('u.tipo_cuenta=?');
      params.push(scope.filter.tipo_cuenta);
    }
    if (scope.filter.cuenta) {
      where.push('(LOCATE(?,u.tax_id)>0 OR LOCATE(?,u.nombre)>0 OR LOCATE(?,u.nombre_empresa)>0)');
      params.push(scope.filter.cuenta, scope.filter.cuenta, scope.filter.cuenta);
    }
    const plpActive = !isPlpHibernating();
    const rows = await this.store.query(
      `SELECT u.id,u.nombre,u.nombre_empresa,COALESCE((SELECT ct.correo FROM cuenta_contactos ct WHERE ct.cuenta_id=u.id AND ct.correo IS NOT NULL ORDER BY ct.id LIMIT 1),u.email) email,u.telefono,u.tax_id,u.tipo_empresa,u.segmento_vertical,u.tipo_cuenta,u.fuente_contacto,u.etiquetas,a.nombre agente,
        ${plpActive ? 'u.nivel,u.nivel_proyectado,' : ''}
        (SELECT COUNT(*) FROM tickets t WHERE t.usuario_id=u.id AND t.estado NOT IN ('CERRADO','FINALIZADO')) tickets_activos
       FROM usuarios u LEFT JOIN usuarios a ON a.id=u.agente_id
       WHERE ${where.join(' AND ')} ORDER BY u.nombre`,
      params,
    );
    const header = [
      'ID',
      'Cuenta',
      'Nombre empresa',
      'NIT / Documento',
      'Tipo de empresa',
      'Segmento (vertical)',
      'Estado de cuenta',
      'Fuente de contacto',
      'Etiquetas',
      'Correo',
      'Teléfono',
      'Propietario',
      ...(plpActive ? ['Nivel VIP', 'Proyección'] : []),
      'Tickets activos',
    ];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.nombre,
          r.nombre_empresa ?? '',
          r.tax_id ?? '',
          r.tipo_empresa ?? '',
          segmentLabels[r.segmento_vertical] ?? r.segmento_vertical ?? '',
          r.tipo_cuenta ?? '',
          r.fuente_contacto ?? '',
          r.etiquetas ?? '',
          r.email,
          r.telefono ?? '',
          r.agente ?? '',
          ...(plpActive ? [r.nivel ?? '', r.nivel_proyectado ?? ''] : []),
          r.tickets_activos ?? 0,
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    return reply
      .type('text/csv; charset=utf-8')
      .header('Cache-Control', 'private, no-store')
      .header('Content-Disposition', `attachment; filename="clientes-compulago${plpActive ? '-vip' : ''}.csv"`)
      .send('\uFEFF' + lines.join('\r\n'));
  }

  @Get('/portal/oportunidades/exportar')
  async exportOpportunities(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    if (user.rol !== 'ADMIN') return reply.code(403).send();
    const scope = moduleScope('oportunidades', request.query as Record<string, string>, true);
    if (!scope) return reply.code(404).send();
    const { where, params } = opportunityListScope(user, scope.filter);
    const rows = await this.store.query(
      `SELECT o.id,o.creado_en,COALESCE(u.nombre,o.asesor_nombre,'Asesor tienda') asesor,o.tienda,
       COALESCE(c.tax_id,o.nit_cc) nit_cc,COALESCE(NULLIF(c.nombre_empresa,''),c.nombre,o.razon_social) razon_social,
       o.contacto,o.telefono,o.correo,o.perfil,o.lineas_solucion,o.descripcion,o.fecha_cierre,o.estado,
       o.valor_estimado,${opportunityAge} dias,o.orden_compra,o.orden_ensamble,o.fecha_facturacion,o.numero_factura
       FROM oportunidades o LEFT JOIN usuarios u ON u.id=o.asesor_id LEFT JOIN usuarios c ON c.id=o.cliente_id
       ${where} ORDER BY o.id DESC`,
      params,
    );
    const header = [
      'ID',
      'Fecha reporte',
      'Asesor',
      'Tienda / Sede',
      'NIT/CC',
      'Razón social / Nombre',
      'Contacto',
      'Teléfono',
      'Correo',
      'Perfil',
      'Línea de solución',
      'Descripción',
      'Fecha estimada cierre',
      'Estado',
      'Valor',
      'Probabilidad',
      'Número de orden de compra',
      'Número de orden de ensamble',
      'Fecha de facturación',
      'Número de factura',
    ];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.creado_en,
          r.asesor,
          r.tienda ?? '',
          r.nit_cc,
          r.razon_social,
          r.contacto,
          r.telefono,
          r.correo,
          r.perfil ?? '',
          r.lineas_solucion,
          r.descripcion,
          r.fecha_cierre,
          r.estado,
          r.valor_estimado,
          opportunityProbability(r.dias)?.label,
          r.orden_compra,
          r.orden_ensamble,
          r.fecha_facturacion,
          r.numero_factura,
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    return reply
      .type('text/csv; charset=utf-8')
      .header('Cache-Control', 'private, no-store')
      .header('Content-Disposition', 'attachment; filename="reporte-oportunidades.csv"')
      .send('\uFEFF' + lines.join('\r\n'));
  }

  @Get('/portal/:key')
  async list(@Param('key') key: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    const admin = user.rol === 'ADMIN';
    const query = request.query as Record<string, string>;
    const plpActive = !isPlpHibernating();
    if (!plpActive && (plpSections.includes(key) || (key === 'clientes' && query.ajuste !== undefined))) {
      return this.lockedPlpAccess(reply, user);
    }
    const scope = moduleScope(key, query, canViewCommercialTeam(user));
    if (!scope) return reply.code(404).send();
    const menu = sections(user, scope.filter);
    if (!Object.hasOwn(menu, key)) return reply.code(403).send();
    const section = menu[key];
    let context = '';
    const { cliente, agente, departamento, usuario, nivel, rol, estado, tipo_empresa, segmento, tipo_cuenta } =
      scope.filter;
    const { etapa, grupo, desde, hasta, categoria } = scope.filter;
    if (
      cliente ||
      agente ||
      departamento ||
      usuario ||
      nivel ||
      rol ||
      estado ||
      etapa || grupo || desde || hasta || categoria ||
      (key !== 'clientes' && (tipo_empresa || segmento || tipo_cuenta))
    ) {
      const links: string[] = [];
      if (cliente) {
        const record = await this.store.customer(user, cliente, key === 'oportunidades');
        if (!record) return reply.code(404).send();
        links.push(`<a href="/clientes/${cliente}">← ${escapeHtml(record.nombre)}</a>`);
        links.push(`<a href="/tickets?cliente=${cliente}">Tickets</a>`);
        if (admin) {
          if (plpActive && key !== 'aprobaciones')
            links.push(`<a href="/portal/aprobaciones?cliente=${cliente}">Aprobaciones</a>`);
          links.push(`<a href="/portal/auditoria?usuario=${cliente}">Auditoría</a>`);
        }
      } else if (agente) {
        const [record] = await this.store.query("SELECT nombre FROM usuarios WHERE id=? AND rol IN ('ADMIN','SOPORTE')", [
          agente,
        ]);
        if (!record) return reply.code(404).send();
        links.push(`<a href="/portal/usuarios">← ${escapeHtml(record.nombre)}</a>`);
        if (key !== 'clientes') links.push(`<a href="/portal/clientes?agente=${agente}">Cuentas</a>`);
        if (key !== 'oportunidades')
          links.push(`<a href="/portal/oportunidades?agente=${agente}">Oportunidades</a>`);
        links.push(`<a href="/tickets?agente=${agente}">Tickets</a>`);
        if (plpActive && key !== 'aprobaciones')
          links.push(`<a href="/portal/aprobaciones?agente=${agente}">Aprobaciones</a>`);
        links.push(`<a href="/portal/auditoria?usuario=${agente}">Auditoría</a>`);
      } else if (departamento) {
        const [record] = await this.store.query('SELECT nombre FROM departamentos WHERE id=?', [departamento]);
        if (!record) return reply.code(404).send();
        links.push(`<a href="/portal/departamentos">← ${escapeHtml(record.nombre)}</a>`);
        if (key !== 'agentes') links.push(`<a href="/portal/agentes?departamento=${departamento}">Agentes</a>`);
        links.push(`<a href="/tickets?departamento=${departamento}">Tickets</a>`);
      } else if (usuario) {
        const [record] = await this.store.query('SELECT id,nombre,rol FROM usuarios WHERE id=?', [usuario]);
        if (!record) return reply.code(404).send();
        const back =
          record.rol === 'CLIENTE'
            ? '/clientes/' + usuario
            : record.rol === 'SOPORTE'
              ? '/portal/clientes?agente=' + usuario
              : '/portal/auditoria';
        links.push(`<a href="${back}">← ${escapeHtml(record.nombre)}</a>`);
      }
      if (nivel) {
        links.push(`<span>Nivel VIP: <b>${escapeHtml(nivel)}</b></span>`);
        if (admin) links.push('<a href="/portal/catalogo">Beneficios VIP</a>');
      }
      if (rol) {
        links.push(`<span>Rol: <b>${rol === 'ADMIN' ? 'Administrador' : 'Agente'}</b></span>`);
      }
      if (estado) {
        links.push(`<span>Estado: <b>${escapeHtml(estado)}</b></span>`);
      }
      if (etapa) links.push(`<span>Etapa: <b>${escapeHtml(opportunityStateLabel(etapa))}</b></span>`);
      if (grupo) links.push(`<span>Estado: <b>${opportunityGroups[grupo].label}</b></span>`);
      if (desde) links.push(`<span>Desde: <b>${escapeHtml(desde)}</b></span>`);
      if (hasta) links.push(`<span>Hasta: <b>${escapeHtml(hasta)}</b></span>`);
      if (categoria) links.push(`<span>Categoría: <b>${escapeHtml(segmentLabels[categoria] ?? categoria)}</b></span>`);
      if (tipo_empresa) {
        links.push(`<span>Tipo empresa: <b>${escapeHtml(tipo_empresa)}</b></span>`);
      }
      if (segmento) {
        links.push(`<span>Segmento: <b>${escapeHtml(segmento)}</b></span>`);
      }
      if (tipo_cuenta) {
        links.push(`<span>Tipo cuenta: <b>${escapeHtml(tipo_cuenta)}</b></span>`);
      }
      links.push(`<a href="/portal/${key}">Quitar filtro</a>`);
      context = `<div class="row relation">${links.join('')}</div>`;
    }
    const rows = await this.store.query(section.sql, section.params);
    const content =
      context +
      (await modulePage(this.store, user, key, section.title, rows, token(request), query, scope.param));
    return this.render(reply, request, user, section.title, content);
  }

  @Get(['/reporte-de-cuenta', '/reporte-de-oportunidad'])
  publicOpportunity(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    return sendHtml(reply, publicOpportunityPage(token(request), request.url.endsWith('?enviado')));
  }

  @Post(['/reporte-de-cuenta', '/reporte-de-oportunidad'])
  @RouteConfig({ rateLimit: { max: 15, timeWindow: '1 minute' } })
  async submitPublicOpportunity(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (!form || !checkToken(request, form.csrf)) {
      return sendHtml(
        reply,
        publicOpportunityPage(token(request), false, 'La sesión expiró. Intenta nuevamente.'),
        403,
      );
    }
    try {
      await this.store.change(
        { id: 0, rol: 'PUBLICO', nombre: '' },
        'oportunidades',
        { ...form, action: 'reportar' },
        request.ip,
      );
      return reply.redirect('/reporte-de-cuenta?enviado', 303);
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      return sendHtml(reply, publicOpportunityPage(token(request), false, error.message), 400);
    }
  }

  @Get('/contacto')
  contact(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    return sendHtml(reply, contactPage(token(request), request.url.endsWith('?enviado')));
  }

  @Post('/contacto')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async sendContact(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (!form || !checkToken(request, form.csrf)) return reply.code(403).send();
    if (Date.now() - (request.session.lastContact ?? 0) < 30000)
      return sendHtml(
        reply,
        contactPage(token(request), false, 'Espera 30 segundos antes de enviar otro mensaje.'),
        429,
      );
    try {
      await this.store.change(
        { id: 0, rol: 'PUBLICO', nombre: '' },
        'leads',
        { ...form, action: 'contactar', agent: request.headers['user-agent']?.slice(0, 255) },
        request.ip,
      );
      request.session.lastContact = Date.now();
      return reply.redirect('/contacto?enviado', 303);
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      return sendHtml(reply, contactPage(token(request), false, error.message), 400);
    }
  }

  @Get('/registro')
  register(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    return sendHtml(reply, publicRegistration(token(request), request.url.endsWith('?enviado')));
  }

  @Post(['/registro', '/portal/:key'])
  @RouteConfig({ rateLimit: { max: 40, timeWindow: '1 minute' } })
  async updateModule(
    @Param('key') key: string | undefined,
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (!form || !checkToken(request, form.csrf)) return reply.code(403).send();
    const user = key ? await this.currentUser(request) : undefined;
    if (user && key && isPlpHibernating() && isPlpOperation(key, form)) {
      return reply.header('Cache-Control', 'no-store')
        .code(user.rol === 'ADMIN' ? HttpStatus.LOCKED : HttpStatus.NOT_FOUND).send();
    }
    if (key && (!user || !Object.hasOwn(sections(user), key))) return reply.code(403).send();
    if (user && key === 'oportunidades' && form.action === 'guardar' && !canSeeAccounts(user)) {
      return reply.code(403).send({ message: 'Para guardar oportunidades, tu perfil necesita acceso a Cuentas.' });
    }
    const scope = moduleScope(key ?? '', request.query as Record<string, string>, Boolean(user && canViewCommercialTeam(user)));
    if (
      !scope ||
      (scope.filter.cliente && form.cliente !== undefined && Number(form.cliente) !== scope.filter.cliente)
    )
      return reply.code(400).send();
    if (!key && form.action !== 'solicitar') return reply.code(403).send();
    try {
      if (key === 'clientes' && form.action === 'borrar_seleccion') {
        if (user?.rol !== 'ADMIN') return reply.code(403).send();
        const values = Array.isArray(form.cuentas) ? form.cuentas : [form.cuentas];
        const ids = values.map((value) => typeof value === 'string' ? positiveInt(value) : undefined);
        if (!ids.every((id): id is number => typeof id === 'number') || !ids.length) {
          throw new OperationError('Selecciona las cuentas que deseas borrar.');
        }
        await this.store.deleteAccounts(user, [...new Set(ids)].sort((a, b) => a - b), request.ip);
        return reply.redirect('/portal/clientes?toast=cuentas_borradas' + (scope.param ? '&' + scope.param : ''), 303);
      }
      await this.store.change(
        user ?? { id: 0, rol: 'PUBLICO', nombre: '' },
        key ?? 'registros',
        form,
        request.ip,
      );
      if (key === 'oportunidades' && user && isB2BStoreExecutive(user) && form.action === 'guardar' && !Number(form.id)) {
        const path = canVisitModulePath(user, '/app/oportunidades/b2b-store') ? '/app/oportunidades/b2b-store' : '/portal/oportunidades';
        return reply.redirect(path + '?toast=b2b_pendiente', HttpStatus.SEE_OTHER);
      }
      const toast = actionToast(form.action, form.id);
      return reply.redirect(
        key
          ? '/portal/' + key + '?toast=' + toast + (scope.param ? '&' + scope.param : '')
          : '/registro?enviado',
        303,
      );
    } catch (error) {
      const documentConflict = isDuplicateAccountDocument(error);
      const message =
        error instanceof OperationError
          ? error.message
          : documentConflict
            ? duplicateAccountDocument
            : (error as { code?: string }).code === 'ER_DUP_ENTRY'
              ? 'Ya existe un registro con estos datos.'
              : 'No se pudo guardar el cambio. Revisa los datos e intenta de nuevo.';
      if (!(error instanceof OperationError) && !documentConflict)
        console.error('Error al guardar', key, (error as { code?: string }).code);
      if (!key) return sendHtml(reply, publicRegistration(token(request), false, message), 400);
      if (key === 'clientes' && user && canCreateCommercialAccount(user) && form.action === 'guardar' && Number(form.id || 0) === 0) {
        const csrf = token(request);
        const query = { ...Object.fromEntries(new URLSearchParams(scope.param)), nuevo: '1' };
        const content = await modulePage(this.store, user, key, 'Cuentas', [], csrf, query, scope.param, {
          data: form,
          message,
        });
        return sendHtml(reply, authenticatedPage('Crear cuenta', user, csrf, content, '/portal/clientes'), 400);
      }
      if (key === 'oportunidades' && user && form.action === 'guardar') {
        const id = typeof form.id === 'string' ? positiveInt(form.id) : undefined;
        const csrf = token(request);
        const section = sections(user, scope.filter).oportunidades;
        const rows = id ? await this.store.query(section.sql, section.params) : [];
        const query = Object.fromEntries(new URLSearchParams(scope.param));
        if (id) query.editar = String(id);
        else if (id !== null || form.id === '0') query.nuevo = '1';
        const content = await modulePage(this.store, user, key, section.title, rows, csrf, query, scope.param, {
          data: form,
          message,
        });
        return sendHtml(reply, authenticatedPage(section.title, user, csrf, content, '/portal/oportunidades'), 400);
      }
      return sendHtml(
        reply,
        authenticatedPage(
          'Revisar datos',
          user!,
          token(request),
          '<article class="card fields"><p role="alert">' +
            escapeHtml(message) +
            '</p><a href="/portal/' +
            key +
            (scope.param ? '?' + scope.param : '') +
            '">Volver al listado</a></article>',
          '/portal/' + key,
        ),
        400,
      );
    }
  }

  @Get('/perfil')
  async profile(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    return this.render(reply, request, user, 'Mi perfil', profile(user, token(request)));
  }

  @Get('/tickets/nuevo')
  async create(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    if (user.rol === 'CLIENTE' && !user.agente_id) return reply.code(403).send();
    const query = request.query as Record<string, string>;
    const executive = isCommercialExecutive(user);
    const clients =
      user.rol === 'CLIENTE'
        ? []
        : await this.store.query(
            "SELECT id,nombre,email FROM usuarios WHERE rol='CLIENTE'" +
              (user.rol === 'ADMIN' ? '' : ' AND agente_id=?') +
              (executive ? ' AND ' + commercialAccountOwnerSql(user) + '=?' : '') +
              ' ORDER BY nombre',
            user.rol === 'ADMIN' ? [] : executive ? [user.id, user.id] : [user.id],
          );
    return this.render(
      reply,
      request,
      user,
      'Crear ticket',
      createForm(token(request), request.url.endsWith('?ayuda'), clients, Number(query.cliente || 0)),
    );
  }

  @Post('/perfil')
  async saveProfile(
    @Body() form: Record<string, unknown> | undefined,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    if (!checkToken(request, form?.csrf)) return reply.code(403).send();
    if (form?.action === 'password') {
      const current = typeof form.actual === 'string' ? form.actual : '';
      const next = typeof form.nueva === 'string' ? form.nueva : '';
      const confirm = typeof form.confirmar === 'string' ? form.confirmar : '';
      if (!current || !next) {
        return sendHtml(
          reply,
          authenticatedPage(
            'Mi perfil',
            user,
            token(request),
            profile(user, token(request), 'Completa todos los campos de contraseña.'),
            '/perfil',
          ),
          400,
        );
      }
      if (next !== confirm) {
        return sendHtml(
          reply,
          authenticatedPage(
            'Mi perfil',
            user,
            token(request),
            profile(user, token(request), 'La nueva contraseña y su confirmación no coinciden.'),
            '/perfil',
          ),
          400,
        );
      }
      try {
        const version = await this.store.changePassword(user.id, current, next, request.ip);
        await request.session.regenerate();
        request.session.userId = user.id;
        request.session.credentialVersion = version;
        token(request);
        return reply.redirect('/perfil?toast=clave', 303);
      } catch (error) {
        if (!(error instanceof OperationError)) throw error;
        return sendHtml(
          reply,
          authenticatedPage(
            'Mi perfil',
            user,
            token(request),
            profile(user, token(request), error.message),
            '/perfil',
          ),
          400,
        );
      }
    }
    const name = typeof form?.nombre === 'string' ? form.nombre.trim() : '';
    const phone = typeof form?.telefono === 'string' ? form.telefono.trim() : '';
    const taxId = typeof form?.tax_id === 'string' ? form.tax_id.trim() : '';
    if (!name || name.length > (user.rol === 'CLIENTE' ? 180 : 100) || phone.length > 50 || taxId.length > 50) {
      return reply.code(400).send();
    }
    try {
      if (user.rol === 'CLIENTE' && taxId && taxId !== user.tax_id && !accountDocument(taxId)) {
        throw new OperationError(invalidAccountDocument);
      }
      await this.store.updateProfile(user.id, name, phone, taxId);
    } catch (error) {
      if (!(error instanceof OperationError) && !isDuplicateAccountDocument(error)) throw error;
      return sendHtml(
        reply,
        authenticatedPage(
          'Mi perfil',
          user,
          token(request),
          profile(user, token(request), error instanceof OperationError ? error.message : duplicateAccountDocument),
          '/perfil',
        ),
        400,
      );
    }
    return reply.redirect('/perfil?toast=guardado', 303);
  }

  @Post('/tickets/:id')
  async saveTicket(@Param('id') route: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    try {
      const { fields, files } = await ticketInput(request);
      if (!checkToken(request, fields.csrf)) return reply.code(403).send();
      if (route === 'serial') {
        if (user.rol !== 'CLIENTE' || !user.agente_id) return reply.code(403).send();
        const message = 'Ayuda con el Service Tag solicitada por ' + user.nombre + ' (' + user.email + ')';
        await this.store.transaction((db) =>
          db.execute('INSERT INTO notificaciones(usuario_id,mensaje) VALUES(?,?)', [user.agente_id, message]),
        );
        await this.store.mail(user.agente_id, message, '/tickets#avisos');
        return reply.redirect('/tickets/nuevo?toast=ayuda', 303);
      }
      if (route === 'avisos') {
        await this.store.transaction((db) =>
          db.execute('UPDATE notificaciones SET leido=1 WHERE usuario_id=?', [user.id]),
        );
        return reply.redirect('/tickets?toast=leido', 303);
      }
      if (route === 'plantillas') {
        if (user.rol === 'CLIENTE' || !(await this.store.saveTemplate(user, fields)))
          return reply.code(403).send();
        const t = fields.action === 'eliminar' ? 'eliminado' : Number(fields.id) ? 'guardado' : 'creado';
        return reply.redirect('/tickets/plantillas?toast=' + t, 303);
      }
      const id = await this.store.saveTicket(user, route, fields, files, request.ip);
      const visible = id && (await this.store.tickets(user, id)).length;
      const t =
        fields.action === 'eliminar' ? 'eliminado' : route === 'nuevo' ? 'creado' : 'actualizado';
      return reply.redirect((visible ? '/tickets/' + id : '/tickets') + '?toast=' + t, 303);
    } catch (error) {
      const oversized = (error as { statusCode?: number }).statusCode === 413;
      if (!oversized && !(error instanceof OperationError)) throw error;
      const message = error instanceof OperationError ? error.message : 'Máximo 5 archivos de 5 MB cada uno.';
      return sendHtml(
        reply,
        authenticatedPage(
          'Revisar ticket',
          user,
          token(request),
          '<article class="card fields"><p role="alert">' +
            escapeHtml(message) +
            '</p><a href="/tickets">Volver a tickets</a></article>',
          '/tickets',
        ),
        oversized ? 413 : 400,
      );
    }
  }

  @Get('/tickets/plantillas')
  async templates(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    if (user.rol === 'CLIENTE') return reply.code(403).send();
    return this.render(
      reply,
      request,
      user,
      'Respuestas rápidas',
      templatePage(user, token(request), await this.store.templates(user)),
    );
  }

  @Get('/tickets/:id/archivos/:file')
  async download(
    @Param('id') id: string,
    @Param('file') file: string,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', 302);
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || !/^[-\w.]+\.[a-z0-9]+$/i.test(file))
      return reply.code(404).send();
    const [ticket] = await this.store.tickets(user, Number(id));
    if (!ticket) return reply.code(404).send();
    const [stored] = await this.store.query(
      'SELECT original_name,contenido FROM ticket_archivos WHERE ticket_id=? AND filename=?',
      [ticket.id, file],
    );
    let data = stored?.contenido,
      name = stored?.original_name;
    if (!stored) {
      const [post] = await this.store.query(
        'SELECT a.original_name FROM ticket_seguimiento_adjuntos a JOIN ticket_seguimiento s ON s.id=a.seguimiento_id WHERE s.ticket_id=? AND a.filename=?',
        [ticket.id, file],
      );
      if (!post && !evidence(ticket).includes(file)) return reply.code(404).send();
      data = await readFile(resolve(crmEnv('UPLOAD_ROOT') ?? 'uploads', post ? 'seguimiento' : '', file)).catch(() => null);
      name = post?.original_name || file;
    }
    if (!data) return reply.code(404).send();
    return reply
      .type('application/octet-stream')
      .header('Cache-Control', 'private, no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .header(
        'Content-Disposition',
        "attachment; filename*=UTF-8''" + encodeURIComponent(name).replace(/'/g, '%27'),
      )
      .send(data);
  }

  @Get('/assets/chart.js')
  chart(@Res() reply: FastifyReply) {
    return reply
      .type('application/javascript')
      .send(readFileSync(require.resolve('chart.js').replace('chart.cjs', 'chart.umd.js')));
  }
  @Get('/assets/dm.woff2')
  font(@Res() reply: FastifyReply) {
    return reply
      .type('font/woff2')
      .send(
        readFileSync(require.resolve('@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2')),
      );
  }

  @Get('/tickets')
  async tickets(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    const admin = user.rol === 'ADMIN';
    const query = request.query as Record<string, string>;
    const customerId = positiveInt(query.cliente);
    const agentId = admin ? positiveInt(query.agente) : undefined;
    const deptId = admin ? positiveInt(query.departamento) : undefined;
    if (customerId === null || agentId === null || deptId === null) return reply.code(404).send();
    const customer = customerId !== undefined ? await this.store.customer(user, customerId) : undefined;
    if (customerId !== undefined && !customer) return reply.code(404).send();
    const agent =
      agentId !== undefined
        ? (await this.store.query("SELECT id,nombre FROM usuarios WHERE id=? AND rol='SOPORTE'", [agentId]))[0]
        : undefined;
    if (agentId !== undefined && !agent) return reply.code(404).send();
    const department =
      deptId !== undefined
        ? (await this.store.query('SELECT id,nombre FROM departamentos WHERE id=?', [deptId]))[0]
        : undefined;
    if (deptId !== undefined && !department) return reply.code(404).send();
    const tickets = await this.store.tickets(user, undefined, customer?.id, {
      agente: agent?.id,
      departamento: department?.id,
    });
    const contextLinks: string[] = [];
    if (customer) {
      contextLinks.push(`<a href="/clientes/${customer.id}">← ${escapeHtml(customer.nombre)}</a>`);
    }
    if (agent) {
      contextLinks.push(`<a href="/portal/agentes">← ${escapeHtml(agent.nombre)}</a>`);
      contextLinks.push(`<a href="/portal/clientes?agente=${agent.id}">Clientes</a>`);
    }
    if (department) {
      contextLinks.push(`<a href="/portal/departamentos">← ${escapeHtml(department.nombre)}</a>`);
      contextLinks.push(`<a href="/portal/agentes?departamento=${department.id}">Agentes</a>`);
    }
    const context = contextLinks.length
      ? `<div class="row relation">${contextLinks.join('')}<a href="/tickets">Quitar filtro</a></div>`
      : '';
    return this.render(
      reply,
      request,
      user,
      'Tickets',
      context +
        ticketList(
          tickets,
          user,
          query,
          token(request),
          await this.store.query(
            'SELECT mensaje FROM notificaciones WHERE usuario_id=? AND leido=0 ORDER BY id DESC',
            [user.id],
          ),
        ),
    );
  }

  @Get('/tickets/:id')
  async ticket(@Param('id') id: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    const ticketId = Number(id);
    if (!Number.isSafeInteger(ticketId) || !/^\d+$/.test(id)) return reply.code(HttpStatus.NOT_FOUND).send();
    const [ticket] = await this.store.tickets(user, ticketId);
    if (!ticket) return reply.code(HttpStatus.NOT_FOUND).send();
    const detail = await this.store.ticketDetail(user, ticketId);
    return this.render(
      reply,
      request,
      user,
      'Detalle del ticket',
      conversation(ticket, user, token(request), detail),
    );
  }

  @Get('/beneficios')
  async benefits(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const user = await this.currentUser(request);
    if (!user) return reply.redirect('/login', HttpStatus.FOUND);
    if (isPlpHibernating()) return this.lockedPlpAccess(reply, user);
    if (user.rol !== 'CLIENTE') return reply.code(HttpStatus.FORBIDDEN).send();
    const benefits = await this.store.benefits(user);
    return this.render(
      reply,
      request,
      user,
      'Mis beneficios',
      `<h1>Mis beneficios</h1>${benefitList(benefits)}`,
    );
  }
}

@Module({ controllers: [PortalController], providers: [PortalStore], exports: [PortalStore] })
export class PortalModule {}
