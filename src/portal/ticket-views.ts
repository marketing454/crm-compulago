import type { RowDataPacket } from 'mysql2/promise';
import { isPlpHibernating } from '../loyalty/plp-access';
import type { PortalStore, User, Ticket } from './portal.store';
import { customerLink, escapeHtml as e, labeledCheckbox } from './portal.views';
import { categories, states, isClosed } from './sections';
import { targets, evidence } from './ticket-actions';
import { canEditCommercialRecord } from './corporate-profiles';
import { canSeeAccounts, canVisitModulePath } from './module-access';

const back = '<a href="/tickets">← Volver a tickets</a>';
const csrf = (token: string) => `<input type="hidden" name="csrf" value="${e(token)}">`;
const upload = `<label>Adjuntos<input name="adjuntos" type="file" multiple accept=".jpg,.jpeg,.webp,.png,.pdf,.doc,.docx,.xls,.xlsx,.txt"><small>Hasta 5 archivos de 5 MB cada uno · Imágenes, PDF, Word, Excel o TXT</small></label>`;
function fields(ticket?: Ticket) {
  return `<label>Asunto<input name="asunto" required maxlength="150" value="${e(ticket?.asunto)}"></label>
 <label>Categoría<select name="categoria">${categories.map((c) => `<option ${ticket?.categoria === c ? 'selected' : ''}>${e(c)}</option>`).join('')}</select></label>
 ${ticket ? '' : '<label>Serial o Service Tag<input name="serial" maxlength="100" placeholder="Si aplica al equipo"></label>'}
 <label>Descripción<textarea name="descripcion" required maxlength="8000">${e(ticket?.descripcion)}</textarea></label>`;
}
export function createForm(
  token: string,
  sent: boolean,
  clients: RowDataPacket[] = [],
  selectedClient = 0,
) {
  const clientField = clients.length
    ? `<label>Cliente<select name="cliente" required><option value="">Seleccionar cliente</option>${clients.map((c) => `<option value="${c.id}" ${c.id === selectedClient ? 'selected' : ''}>${e(c.nombre)} · ${e(c.email)}</option>`).join('')}</select></label>`
    : '';
  return (
    back +
    `<form method="post" enctype="multipart/form-data" class="card fields"><h1>Crear ticket</h1>${csrf(token)}${clientField}${fields()}${upload}<button>Enviar ticket</button></form>` +
    (clients.length
      ? ''
      : `<details class="card"><summary>¿Necesitas ayuda para ubicar el serial?</summary><form action="/tickets/serial" method="post">${csrf(token)}<button>Solicitar ayuda a mi asesor</button></form></details>`) +
    (sent ? '<p class="notice">Tu asesor recibió el aviso en el portal.</p>' : '')
  );
}
export function templatePage(user: User, token: string, list: RowDataPacket[]) {
  function editor(item?: RowDataPacket) {
    return `<form method="post" class="fields">${csrf(token)}<input type="hidden" name="id" value="${item?.id ?? 0}">
 <label>Nombre<input name="nombre" required maxlength="120" value="${e(item?.nombre)}"></label>
 <label>Respuesta<textarea name="contenido" required maxlength="8000">${e(item?.contenido)}</textarea></label>
 ${user.rol === 'ADMIN' ? labeledCheckbox('Compartir con el equipo', 'name="global"', Boolean(item?.is_global)) : ''}
 <div class="row"><button>Guardar respuesta</button>${item ? '<button class="danger" name="action" value="eliminar" formnovalidate data-confirm="¿Seguro que deseas eliminar esta respuesta rápida?" data-confirm-title="Eliminar respuesta">Eliminar</button>' : ''}</div></form>`;
  }
  return (
    back +
    `<h1 class="heading">Respuestas rápidas</h1><details class="card" ${list.length ? '' : 'open'}><summary>Nueva respuesta</summary>${editor()}</details>` +
    list
      .map(
        (item) =>
          `<details class="card"><summary>${e(item.nombre)} · ${item.is_global ? 'Equipo' : 'Personal'}</summary>${user.rol === 'ADMIN' || item.user_id === user.id ? editor(item) : `<p class="body">${e(item.contenido)}</p>`}</details>`,
      )
      .join('')
  );
}
export function conversation(
  ticket: Ticket,
  user: User,
  token: string,
  detail: Awaited<ReturnType<PortalStore['ticketDetail']>>,
) {
  const { agents, departments, posts, templates, names, attachments } = detail;
  const staff = user.rol !== 'CLIENTE';
  const download = (filename: string, label: string) =>
    `<a class="download" href="/tickets/${ticket.id}/archivos/${encodeURIComponent(filename)}" download>↓ ${e(label || filename)}</a>`;
  const options = (items: RowDataPacket[]) =>
    items.map((item) => `<option value="${item.id}">${e(item.nombre)}</option>`).join('');
  const task = (action: string, label: string, body = '', confirm = '') =>
    `<form method="post" class="fields">${csrf(token)}${body}<button name="action" value="${action}" class="${action === 'eliminar' ? 'danger' : ''}" ${confirm}>${label}</button></form>`;
  const manage = staff
    ? `${user.rol === 'SOPORTE' && !ticket.soporte_id ? task('tomar', 'Tomar ticket') : ''}
 <details><summary>Reasignar agente</summary>${task('agente', 'Asignar agente', `<label>Agente<select name="agente" required><option value="">Selecciona un agente</option>${options(agents)}</select></label>${labeledCheckbox('Trasladar también al cliente', 'name="transferir"')}`)}</details>
 <details><summary>Enviar a departamento</summary>${task('departamento', 'Mover a la cola', `<label>Departamento<select required name="departamento"><option value="">Selecciona un departamento</option>${options(departments)}</select></label><small>El ticket quedará sin agente.</small>`)}</details>
 <details><summary>Editar ticket</summary>${task('editar', 'Guardar cambios', fields(ticket))}</details>
 ${user.rol === 'ADMIN' ? task('eliminar', 'Eliminar ticket', '', `data-confirm="Se eliminará el ticket #${ticket.id} y todo su historial." data-confirm-title="Eliminar ticket"`) : ''}`
    : '';
  const status = staff
    ? `<label>Estado<select name="estado"><option value="">Conservar estado</option>${states.map((s) => `<option>${s}</option>`).join('')}</select></label>
 <label hidden>Escalar a<select name="destino">${targets.map((t) => `<option>${t}</option>`).join('')}</select></label>`
    : '';
  const quick = staff
    && canVisitModulePath(user, '/tickets/plantillas')
    ? `<div class="row">${templates.length ? `<select id="quick" aria-label="Insertar respuesta"><option value="">Insertar respuesta rápida</option>${templates.map((t) => `<option value="${e(t.contenido)}">${e(t.nombre)}</option>`).join('')}</select>` : ''}<a href="/tickets/plantillas">Gestionar respuestas</a></div>`
    : '';
  const reply =
    staff || !isClosed(ticket.estado)
      ? `<form method="post" enctype="multipart/form-data" class="card fields" id="reply">${csrf(token)}<h2>Actualizar ticket</h2>${quick}<label>Seguimiento<textarea name="contenido" maxlength="8000" ${staff ? '' : 'required'}></textarea></label>${upload}${status}<button>Actualizar ticket</button></form>`
      : '<p class="notice">Ticket finalizado. El historial sigue disponible.</p>';
  const canViewCommercial = user.rol === 'CLIENTE' ? ticket.usuario_id === user.id
    : canEditCommercialRecord(user, ticket.asesor, ticket.cuenta_creada_por, ticket.asignada_por_equipo);
  const relationLinks = canViewCommercial && canSeeAccounts(user)
    ? `<div class="row relation"><a href="/clientes/${Number(ticket.usuario_id)}">${isPlpHibernating() ? 'Ficha de cuenta' : 'Ficha VIP'}</a><a href="/tickets?cliente=${Number(ticket.usuario_id)}">Sus tickets</a></div>`
    : '';
  return (
    back +
    `<div class="case"><div><article class="card"><small>Ticket #${ticket.id} · ${e(ticket.creado_en)}</small><h1>${e(ticket.asunto)}</h1><p class="body">${e(ticket.descripcion)}</p>${evidence(
      ticket,
    )
      .map((file) => download(file, names.find((n) => n.filename === file)?.original_name))
      .join('')}</article>
 <section class="card timeline"><h2>Historial de seguimiento</h2>${
   posts.length
     ? posts
         .map(
           (post) =>
             `<article><b>${e(post.nombre)}</b><small>${e(post.rol)} · ${e(post.creado_en)}</small><p class="body">${e(post.contenido)}</p>${attachments
               .filter((a) => a.seguimiento_id === post.id)
               .map((a) => download(a.filename, a.original_name))
               .join('')}</article>`,
         )
         .join('')
     : '<p class="empty">Aún no hay seguimientos.</p>'
 }</section>${reply}</div>
 <section class="card case-info"><h2>Detalles del ticket</h2><dl>${[
   ['Estado', ticket.estado],
   ['Categoría', ticket.categoria],
   ['Cliente', ticket.cliente],
   ...(!isPlpHibernating() ? [['Nivel VIP', ticket.nivel]] : []),
   ['Agente', ticket.agente],
   ['Departamento', ticket.departamento],
 ]
   .map(([k, v]) => {
     let cell = e(v || 'Sin asignar');
     if (k === 'Cliente') cell = customerLink(user, ticket);
     else if (k === 'Nivel VIP' && user.rol === 'ADMIN' && v)
       cell = `<a href="/portal/clientes?nivel=${e(v)}">${e(v)}</a>`;
     else if (k === 'Agente' && user.rol === 'ADMIN' && ticket.soporte_id)
       cell = `<a href="/portal/clientes?agente=${Number(ticket.soporte_id)}">${e(v)}</a>`;
     else if (k === 'Departamento' && user.rol === 'ADMIN' && ticket.departamento_id)
       cell = `<a href="/portal/agentes?departamento=${Number(ticket.departamento_id)}">${e(v)}</a>`;
     return `<dt>${k}</dt><dd>${cell}</dd>`;
   })
   .join('')}</dl>${relationLinks}${manage}</section></div>`
  );
}
