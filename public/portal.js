const menu = document.querySelector('#toggle');
const sidebar = document.querySelector('#menu');
const desktop = matchMedia('(min-width:981px)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');

if (sidebar) {
  const fold = document.querySelector('#fold');
  const unfold = document.querySelector('#unfold');
  const workspace = document.querySelector('.workspace');
  const finder = document.querySelector('#finder');
  const term = finder.querySelector('input');
  const launch = document.querySelector('#launch');
  const results = finder.querySelector('.results');
  const choices = [...results.querySelectorAll('a')];
  const normalize = (text) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  function filterLinks() {
    const value = normalize(term.value.trim());
    choices.forEach((link) => (link.hidden = !normalize(link.textContent).includes(value)));
    finder.querySelector('p').hidden = choices.some((link) => !link.hidden);
    results.scrollTop = 0;
  }
  function searchModules() {
    term.value = '';
    finder.showModal();
    filterLinks();
    term.focus();
  }
  launch.addEventListener('click', searchModules);
  term.addEventListener('input', filterLinks);
  finder.querySelector('button').addEventListener('click', () => finder.close());
  finder.addEventListener('click', (event) => {
    if (event.target === finder) finder.close();
  });
  finder.addEventListener('keydown', (event) => {
    const visible = choices.filter((link) => !link.hidden);
    if (!visible.length) return;
    if (event.key === 'Enter' && event.target === term) visible[0].click();
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const index = visible.indexOf(document.activeElement);
    if (index === 0 && event.key === 'ArrowUp') term.focus();
    else if (index < 0 && event.key === 'ArrowUp') visible.at(-1).focus();
    else visible[(index + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length].focus();
  });
  const hint = document.createElement('span');
  hint.className = 'rail-hint';
  hint.setAttribute('aria-hidden', 'true');
  document.body.append(hint);
  function clearHint() {
    hint.hidden = true;
  }
  clearHint();
  for (const item of sidebar.querySelectorAll('[data-tip]')) {
    function showHint() {
      if (!document.body.classList.contains('compact')) return;
      const rect = item.getBoundingClientRect();
      hint.textContent = item.dataset.tip || item.getAttribute('aria-label');
      hint.style.top = rect.top + rect.height / 2 - 17 + 'px';
      hint.hidden = false;
    }
    item.addEventListener('pointerenter', showHint);
    item.addEventListener('focus', showHint);
    item.addEventListener('pointerleave', clearHint);
    item.addEventListener('blur', clearHint);
  }
  sidebar.addEventListener('scroll', clearHint);
  for (const toggle of sidebar.querySelectorAll('.crm-nav-toggle')) {
    const sublist = document.getElementById(toggle.getAttribute('aria-controls'));
    toggle.addEventListener('click', () => {
      sublist.hidden = !sublist.hidden;
      toggle.setAttribute('aria-expanded', String(!sublist.hidden));
    });
  }
  function setCompact(value) {
    clearHint();
    document.body.classList.toggle('compact', desktop.matches && value);
  }
  function setOpen(value, returnFocus = true) {
    document.body.classList.toggle('open', value);
    menu.setAttribute('aria-expanded', String(value));
    workspace.inert = value;
    sidebar.inert = !desktop.matches && !value;
    if (value) {
      requestAnimationFrame(() => {
        if (document.body.classList.contains('open')) {
          (sidebar.querySelector('[aria-current]') ?? sidebar.querySelector('.crm-nav-link'))?.focus();
        }
      });
    } else if (returnFocus) {
      menu.focus();
    }
  }
  function syncLayout() {
    setOpen(false, false);
    setCompact(localStorage.getItem('plp-compact') === '1');
    fold?.setAttribute('aria-label', desktop.matches ? 'Contraer menú lateral' : 'Cerrar menú lateral');
  }
  desktop.addEventListener('change', syncLayout);
  syncLayout();
  function togglePanel(event) {
    const start = workspace.getBoundingClientRect().left;
    const value = !document.body.classList.contains('compact');
    localStorage.setItem('plp-compact', value ? '1' : '0');
    setCompact(value);
    (value ? unfold : fold)?.focus();
    if (!reduced.matches && event.detail) {
      const dx = start - workspace.getBoundingClientRect().left;
      workspace.animate([{ transform: 'translateX(' + dx + 'px)' }, { transform: 'translateX(0)' }], {
        duration: 200,
        easing: 'cubic-bezier(0.23,1,0.32,1)',
      });
    }
  }
  fold?.addEventListener('click', (event) => {
    if (desktop.matches) togglePanel(event);
    else setOpen(false);
  });
  unfold?.addEventListener('click', togglePanel);
  menu.addEventListener('click', () => setOpen(true));
  document.querySelector('.shade').addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('open')) setOpen(false);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (event.repeat) return;
      if (document.body.classList.contains('open')) setOpen(false);
      if (finder.open) finder.close();
      else searchModules();
    }
  });
  window.addEventListener('pageshow', () => {
    if (finder.open) finder.close();
    syncLayout();
  });
}
const pipelineScroll = document.querySelector('[data-account-pipeline]');
if (pipelineScroll) {
  const controls = pipelineScroll.closest('.account-pipeline-page').querySelector('.pipeline-scroll-controls');
  const arrows = controls.querySelectorAll('[data-pipeline-scroll]');
  let pan;

  function updateScrollability() {
    const max = pipelineScroll.scrollWidth - pipelineScroll.clientWidth;
    const scrollable = max > 1;
    pipelineScroll.classList.toggle('is-scrollable', scrollable);
    controls.hidden = !scrollable;
    arrows[0].disabled = pipelineScroll.scrollLeft <= 1;
    arrows[1].disabled = pipelineScroll.scrollLeft >= max - 1;
  }
  const resize = new ResizeObserver(updateScrollability);
  resize.observe(pipelineScroll);
  for (const stage of pipelineScroll.querySelectorAll('[data-account-stage]')) resize.observe(stage);
  pipelineScroll.addEventListener('scroll', updateScrollability, { passive: true });
  for (const button of arrows) button.addEventListener('click', () => {
    const stage = pipelineScroll.querySelector('[data-account-stage]:not([hidden])');
    const gap = parseFloat(getComputedStyle(pipelineScroll).columnGap) || 0;
    const step = stage ? stage.getBoundingClientRect().width + gap : pipelineScroll.clientWidth;
    pipelineScroll.scrollBy({ left: step * Number(button.dataset.pipelineScroll), behavior: reduced.matches ? 'auto' : 'smooth' });
  });
  updateScrollability();

  pipelineScroll.addEventListener('pointerdown', (event) => {
    if (pan || event.pointerType !== 'mouse' || !event.isPrimary || event.button !== 0) return;
    if (!pipelineScroll.classList.contains('is-scrollable') ||
        event.target.closest('[data-account-card],a,button,input,select,textarea,label,summary,.px-panel')) return;
    const bounds = pipelineScroll.getBoundingClientRect();
    if (event.clientY >= bounds.top + pipelineScroll.clientTop + pipelineScroll.clientHeight) return;

    pan = { pointer: event.pointerId, x: event.clientX, left: pipelineScroll.scrollLeft };
    pipelineScroll.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  pipelineScroll.addEventListener('pointermove', (event) => {
    if (pan?.pointer !== event.pointerId) return;
    const distance = event.clientX - pan.x;
    if (Math.abs(distance) < 5 && !pipelineScroll.classList.contains('is-panning')) return;
    pipelineScroll.classList.add('is-panning');
    pipelineScroll.scrollLeft = pan.left - distance;
  });

  function endPipelinePan(event) {
    if (!pan || (event?.pointerId !== undefined && pan.pointer !== event.pointerId)) return;
    const { pointer } = pan;
    pan = undefined;
    pipelineScroll.classList.remove('is-panning');
    if (pipelineScroll.hasPointerCapture(pointer)) pipelineScroll.releasePointerCapture(pointer);
  }

  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    pipelineScroll.addEventListener(event, endPipelinePan);
  }
  window.addEventListener('blur', endPipelinePan);
}

function connectPipelineFilters(board) {
  const page = board.closest('.account-pipeline-page');
  const search = page.querySelector('[data-pipeline-search]');
  const stageFilter = page.querySelector('[data-pipeline-stage]');
  const forecast = board.hasAttribute('data-forecast-pipeline');
  const type = page.querySelector('[data-pipeline-type]');
  const segment = page.querySelector('[data-pipeline-segment]');
  const probability = page.querySelector('[data-pipeline-probability]');
  const extraFilters = [type, segment, probability].filter(Boolean);
  const summary = page.querySelector('[data-pipeline-summary]');
  const filters = page.querySelector('.pipeline-filters');
  const list = page.querySelector('a.pipeline-list-link');
  const listBase = list ? new URL(list.href) : null;
  const stages = [...board.querySelectorAll('[data-account-stage]')];
  const popovers = [...page.querySelectorAll('[data-pipeline-popover]')];
  const currency = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  const normalize = (text) => text.toLocaleLowerCase('es-CO').normalize('NFD').replace(/\p{M}/gu, '');

  function refresh() {
    const query = search.value.trim();
    const name = normalize(query);
    const nit = /^[\d.\s-]+$/.test(query) ? query.replace(/\D/g, '') : '';
    let count = 0;
    for (const stage of stages) {
      const cards = [...stage.querySelector('[data-stage-cards]').children];
      const key = stage.dataset.accountStage || '__sin_estado';
      let visible = 0;
      let amount = 0;
      for (const card of cards) {
        const matchesSearch = normalize(card.dataset.boardName).includes(name) ||
          (nit && card.dataset.boardNit.replace(/\D/g, '').includes(nit));
        card.hidden = !(matchesSearch &&
          (!stageFilter.value || stageFilter.value === key) &&
          (!type?.value || type.value === card.dataset.boardType) &&
          (!segment?.value || segment.value === card.dataset.boardSegment) &&
          (!probability?.value || probability.value === card.dataset.boardProbability));
        if (!card.hidden) {
          visible++;
          if (forecast) amount += Number(card.dataset.amount);
        }
      }
      count += visible;
      stage.querySelector('[data-stage-count]').textContent = visible;
      if (forecast) stage.querySelector('[data-stage-amount]').textContent = '$' + currency.format(amount);
      stage.querySelector('[data-stage-empty]').hidden = visible > 0;
      if (!stage.dataset.accountStage) stage.hidden = cards.length === 0;
    }
    const totalStages = stages.filter((stage) => !stage.hidden).length;
    const entity = forecast ? (count === 1 ? ' oportunidad' : ' oportunidades') : (count === 1 ? ' cuenta' : ' cuentas');
    summary.textContent = count + entity + ' en ' + totalStages + ' etapas';
    filters.classList.toggle('has-filters', Boolean(filters.hasAttribute('data-server-filtered') ||
      stageFilter.value || extraFilters.some((select) => select.value)));

    if (!listBase) return;
    const listURL = new URL(listBase);
    if (forecast) {
      if (stageFilter.value) listURL.searchParams.set('etapa', stageFilter.value);
    } else {
      if (query) listURL.searchParams.set('cuenta', nit || query);
      if (stageFilter.value && stageFilter.value !== '__sin_estado') listURL.searchParams.set('tipo_cuenta', stageFilter.value);
      if (type.value) listURL.searchParams.set('tipo_empresa', type.value);
      if (segment.value) listURL.searchParams.set('segmento', segment.value);
    }
    list.href = listURL.pathname + listURL.search;
  }

  function selectStage() {
    refresh();
    if (!stageFilter.value) return;
    const stage = stages.find((column) => (column.dataset.accountStage || '__sin_estado') === stageFilter.value);
    if (!stage || stage.hidden) return;
    const viewport = board.getBoundingClientRect();
    const bounds = stage.getBoundingClientRect();
    const left = bounds.left < viewport.left ? bounds.left - viewport.left : Math.max(0, bounds.right - viewport.right);
    if (left) board.scrollBy({ left, behavior: reduced.matches ? 'auto' : 'smooth' });
  }

  search.addEventListener('input', refresh);
  stageFilter.addEventListener('change', selectStage);
  for (const select of extraFilters) select.addEventListener('change', refresh);
  page.querySelector('[data-clear-pipeline-filters]')?.addEventListener('click', () => {
    for (const select of [stageFilter, ...extraFilters]) {
      select.value = '';
      select.dispatchEvent(new Event('px-select:sync'));
    }
    refresh();
  });
  for (const button of board.querySelectorAll('[data-filter-stage]')) {
    button.addEventListener('click', () => {
      stageFilter.value = button.dataset.filterStage;
      stageFilter.dispatchEvent(new Event('px-select:sync'));
      button.closest('details').open = false;
      filters.querySelector('summary').focus();
      selectStage();
    });
  }
  for (const popover of popovers) {
    popover.addEventListener('toggle', () => {
      if (!popover.open) return;
      for (const other of popovers) if (other !== popover) other.open = false;
    });
  }
  document.addEventListener('click', (event) => {
    for (const popover of popovers) {
      if (popover.open && !popover.contains(event.target)) popover.open = false;
    }
  });
  page.addEventListener('keydown', (event) => {
    const popover = event.target.closest('details[open][data-pipeline-popover]');
    if (event.key !== 'Escape' || !popover) return;
    popover.open = false;
    popover.querySelector('summary').focus();
  });
  refresh();
  return refresh;
}

const refreshPipeline = pipelineScroll ? connectPipelineFilters(pipelineScroll) : null;
const opportunityDialog = document.querySelector('#quick-opportunity');
const openPipelineOpportunity = pipelineScroll && opportunityDialog
  ? connectPipelineOpportunity(pipelineScroll, opportunityDialog) : undefined;
const editableBoard = document.querySelector('[data-pipeline-editable]');
if (editableBoard) {
  const forecast = editableBoard.hasAttribute('data-forecast-pipeline');
  const workspaceHeader = editableBoard.closest('.workspace').querySelector('header');
  const feedback = document.querySelector('[data-pipeline-feedback]');
  const undoBtn = editableBoard.closest('.account-pipeline-page')?.querySelector('[data-pipeline-undo]');
  const stages = [...editableBoard.querySelectorAll('[data-account-stage]')];
  const transitionDialogs = forecast
    ? [
        {
          dialog: document.querySelector('#opportunity-order-dialog'),
          fields: ['orden_compra'],
          code: 'ORDEN_COMPRA_REQUERIDA',
          payloadKey: 'purchaseOrder',
          matches: (source, destination) =>
            ((source === 'ES' || source === 'POC') && destination === 'CO') ||
            (source !== 'PF' && destination === 'PF'),
        },
        {
          dialog: document.querySelector('#opportunity-billing-dialog'),
          fields: ['orden_compra', 'orden_ensamble', 'fecha_facturacion', 'numero_factura'],
          code: 'FACTURACION_REQUERIDA',
          payloadKey: 'billing',
          matches: (source, destination) => source !== 'F' && destination === 'F',
        },
      ]
    : [
        {
          dialog: document.querySelector('#account-opening'),
          fields: ['contacto_nombre', 'contacto_telefono', 'contacto_correo', 'contacto_cargo'],
          code: 'APERTURA_CONTACTO_REQUERIDO',
          payloadKey: 'contact',
          matches: (source, destination) => source === 'NUEVO' && destination === 'APERTURA',
        },
      ];
  const undoStack = [];
  let drag;
  let pendingMove;
  let savingDetails = false;

  function announce(message, error = false) {
    feedback.textContent = message;
    feedback.classList.toggle('is-error', error);
  }

  function stageTitle(stageEl) {
    return stageEl?.querySelector('h2')?.textContent?.trim() || stageEl?.dataset.accountStage || '';
  }

  function stageSubtitleOrTitle(stageEl) {
    if (stageEl?.dataset.accountStage === 'PERDIDA') return stageTitle(stageEl);
    return stageEl?.querySelector('.account-stage-subtitle')?.textContent?.trim() || stageTitle(stageEl);
  }

  function cardSummary(card) {
    const name = card.querySelector('[data-pipeline-card-name]')?.textContent?.trim() || '';
    if (!forecast) return name || 'Cuenta';
    const optId = card.querySelector('[data-card-field="id"]')?.textContent?.trim() ||
      (card.dataset.recordId ? 'OPT-' + card.dataset.recordId : 'Oportunidad');
    return name ? `${optId} · ${name}` : optId;
  }

  function syncUndoButton() {
    if (!undoBtn) return;
    if (!undoStack.length) {
      undoBtn.hidden = true;
      undoBtn.removeAttribute('title');
      undoBtn.removeAttribute('aria-label');
      return;
    }
    const last = undoStack[undoStack.length - 1];
    const tip = `Deshacer: ${last.recordLabel} (${last.toLabel} → ${last.fromLabel})`;
    undoBtn.hidden = false;
    undoBtn.title = tip;
    undoBtn.setAttribute('aria-label', tip);
  }

  async function revertEntry(entry) {
    const idx = undoStack.indexOf(entry);
    if (idx !== -1) undoStack.splice(idx, 1);
    syncUndoButton();
    if (!entry.card?.isConnected || entry.card.closest('[data-account-stage]') !== entry.target) {
      window.CrmToast?.show({
        title: 'No se puede deshacer',
        message: `${entry.recordLabel} ya cambió de etapa.`,
        variant: 'warning',
        duration: 4500,
      });
      return;
    }
    await moveCard(entry.card, entry.source, undefined, { revert: true });
  }

  undoBtn?.addEventListener('click', () => {
    const last = undoStack[undoStack.length - 1];
    if (last) void revertEntry(last);
  });

  function transitionFor(source, destination) {
    return transitionDialogs.find((config) => config.dialog && config.matches(source, destination));
  }

  function needsMoveDetails(source, destination) {
    return Boolean(transitionFor(source, destination));
  }

  function syncDetailsForm(config) {
    const form = config?.dialog?.querySelector('form');
    if (!form) return;
    const saveBtn = form.querySelector('[data-move-save]');
    const cancelBtns = [...form.querySelectorAll('[data-move-cancel]')];
    saveBtn.disabled = savingDetails || !form.matches(':valid');
    for (const button of cancelBtns) button.disabled = savingDetails;
  }

  function openMoveDialog(config, card, source, target, fields, trigger) {
    const dialog = config?.dialog;
    if (!dialog || dialog.open) return;
    const form = dialog.querySelector('form');
    const errorEl = form.querySelector('[data-move-error]');
    pendingMove = { config, card, target, trigger };
    form.reset();
    const billingOrderWrap = form.querySelector('[data-billing-order-field]');
    if (billingOrderWrap) {
      const needOrder = Boolean(fields?.require_orden_compra);
      const orderInput = billingOrderWrap.querySelector('input[name="orden_compra"]');
      billingOrderWrap.hidden = !needOrder;
      orderInput.disabled = !needOrder;
      orderInput.required = needOrder;
    }
    for (const field of config.fields) {
      const control = form.elements.namedItem(field);
      if (!control || control.disabled) continue;
      control.value = fields?.[forecast ? field : field.slice('contacto_'.length)] ?? '';
      control.dispatchEvent(new Event('change'));
    }
    dialog.querySelector('[data-move-title]').textContent = card.querySelector('[data-pipeline-card-name]').textContent;
    const originLabel = dialog.querySelector('[data-move-origin-label]');
    if (originLabel) originLabel.textContent = stageSubtitleOrTitle(source);
    const destLabel = stageSubtitleOrTitle(target);
    for (const el of dialog.querySelectorAll('[data-move-dest-label], [data-move-dest-text]')) {
      el.textContent = destLabel;
    }
    const nit = dialog.querySelector('[data-move-nit]');
    nit.textContent = card.dataset.boardNit;
    nit.hidden = !card.dataset.boardNit;
    errorEl.hidden = true;
    dialog.showModal();
    if (billingOrderWrap && !billingOrderWrap.hidden) {
      billingOrderWrap.querySelector('input[name="orden_compra"]')?.focus();
    }
    syncDetailsForm(config);
  }

  for (const config of transitionDialogs) {
    const dialog = config.dialog;
    if (!dialog) continue;
    const form = dialog.querySelector('form');
    const errorEl = form.querySelector('[data-move-error]');
    const cancelBtns = [...form.querySelectorAll('[data-move-cancel]')];
    form.addEventListener('input', () => syncDetailsForm(config));
    form.addEventListener('change', () => syncDetailsForm(config));
    for (const button of cancelBtns) button.addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', (event) => {
      if (savingDetails) event.preventDefault();
    });
    dialog.addEventListener('close', () => {
      if (pendingMove?.config === config) {
        (pendingMove.card.hidden ? editableBoard : pendingMove.trigger).focus();
        pendingMove = undefined;
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!pendingMove || pendingMove.config !== config || savingDetails) return;
      const data = new FormData(form);
      savingDetails = true;
      errorEl.hidden = true;
      form.inert = true;
      syncDetailsForm(config);
      try {
        if (await moveCard(pendingMove.card, pendingMove.target, data, { errorEl })) dialog.close();
      } finally {
        savingDetails = false;
        form.inert = false;
        syncDetailsForm(config);
      }
    });
  }

  async function moveCard(card, target, detailsData, options = {}) {
    const source = card.closest('[data-account-stage]');
    const form = card.querySelector('[data-account-move]');
    if (!form || source === target || card.getAttribute('aria-busy') === 'true') return;
    const isRevert = Boolean(options.revert);
    const controls = form.closest('details');
    const restoreFocus = form.contains(document.activeElement);
    const sourceList = card.parentElement;
    const next = card.nextElementSibling;
    const data = new URLSearchParams(new FormData(form));
    const status = target.dataset.accountStage;
    const sourceStageCode = source.dataset.accountStage || '';
    const fromLabel = stageTitle(source);
    const toLabel = stageTitle(target);
    const recordLabel = cardSummary(card);
    const transition = !isRevert ? transitionFor(sourceStageCode, status) : undefined;
    const requiresCheck = Boolean(transition);
    controls.open = false;
    const trigger = controls.querySelector('summary');
    const placeCard = () => {
      target.querySelector('[data-stage-cards]').prepend(card);
      refreshPipeline();
      if (restoreFocus) (card.hidden ? editableBoard : trigger).focus();
    };
    const updateMoveForm = () => {
      form.elements.origen.value = status;
      form.elements.estado.value = '';
      form.elements.estado.dispatchEvent(new Event('px-select:sync'));
    };
    if (!forecast && !isRevert && status === 'FORECAST') {
      openPipelineOpportunity?.(card, trigger, form.elements.id.value, {
        action: form.action,
        origin: form.elements.origen.value,
        onCreated() {
          placeCard();
          updateMoveForm();
        },
      });
      return;
    }

    data.set('estado', status);
    if (isRevert) data.set('revertido', '1');
    if (detailsData) for (const [key, value] of detailsData) data.set(key, value);
    card.setAttribute('aria-busy', 'true');
    if (!requiresCheck) placeCard();

    let failure = 'No se pudo confirmar el cambio. Recarga el tablero para comprobarlo.';
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: data,
      });
      const result = await response.json();
      if (transition && result.code === transition.code && !detailsData) {
        openMoveDialog(transition, card, source, target, result[transition.payloadKey], trigger);
        return false;
      }
      if (!response.ok) {
        failure = result.message ?? failure;
        throw new Error(failure);
      }
      if (requiresCheck) placeCard();
      if (result.purchaseOrder?.orden_compra) {
        const field = card.querySelector('[data-card-field="order"]');
        if (field) {
          field.textContent = field.title = result.purchaseOrder.orden_compra;
          field.parentElement.hidden = false;
        }
      }
      if (result.billing) {
        const billingValues = {
          ...(result.billing.orden_compra ? { order: result.billing.orden_compra } : {}),
          'assembly-order': result.billing.orden_ensamble,
          invoice: result.billing.numero_factura,
          'invoice-date': result.billing.fecha_facturacion.split('-').reverse().join('/'),
        };
        for (const [key, value] of Object.entries(billingValues)) {
          const field = card.querySelector('[data-card-field="' + key + '"]');
          if (!field) continue;
          field.textContent = field.title = value;
          field.parentElement.hidden = false;
        }
      }
      updateMoveForm();
      if (isRevert) {
        announce((forecast ? 'Oportunidad' : 'Cuenta') + ' revertida a ' + toLabel + '.');
        window.CrmToast?.show({
          title: 'Movimiento revertido',
          message: `${recordLabel} volvió a ${toLabel}.`,
          variant: 'default',
          highlightTitle: true,
          duration: 4500,
        });
      } else {
        announce((forecast ? 'Oportunidad' : 'Cuenta') + ' movida a ' + toLabel + '.');
        let actions;
        if (sourceStageCode) {
          const moveEntry = { card, source, target, fromStage: sourceStageCode, toStage: status, fromLabel, toLabel, recordLabel };
          undoStack.push(moveEntry);
          if (undoStack.length > 15) undoStack.shift();
          syncUndoButton();
          actions = {
            label: 'Deshacer',
            variant: 'outline',
            onClick: () => void revertEntry(moveEntry),
          };
        }
        window.CrmToast?.show({
          title: forecast ? 'Oportunidad movida' : 'Cuenta movida',
          message: sourceStageCode
            ? `${recordLabel} pasó de ${fromLabel} a ${toLabel}.`
            : `${recordLabel} pasó a ${toLabel}.`,
          variant: 'success',
          duration: actions ? 7500 : 4500,
          actions,
        });
      }
      return true;
    } catch {
      if (!requiresCheck) {
        sourceList.insertBefore(card, next?.parentElement === sourceList ? next : null);
        refreshPipeline();
      }
      if (restoreFocus) trigger.focus();
      if (detailsData && options.errorEl) {
        options.errorEl.textContent = failure;
        options.errorEl.hidden = false;
      } else {
        announce(failure, true);
        window.CrmToast?.show({
          title: isRevert ? 'No se pudo revertir' : 'No se pudo mover',
          message: failure,
          variant: 'error',
          duration: 5500,
        });
      }
      return false;
    } finally {
      card.removeAttribute('aria-busy');
    }
  }

  editableBoard.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-account-move]');
    if (!form) return;
    event.preventDefault();
    const target = stages.find((stage) => stage.dataset.accountStage === form.elements.estado.value);
    if (target) void moveCard(form.closest('[data-account-card]'), target);
  });

  function updateDropTarget() {
    const hit = document.elementFromPoint(drag.x, drag.y)?.closest('[data-account-stage]');
    const allowed = hit?.dataset.accountStage && (hit.dataset.accountStage !== 'FORECAST' || openPipelineOpportunity);
    const target = allowed && hit !== drag.source && editableBoard.contains(hit) ? hit : undefined;
    if (target !== drag.target) {
      drag.target?.classList.remove('is-drop-target');
      target?.classList.add('is-drop-target');
      drag.target = target;
    }
  }

  function paintDrag() {
    if (!drag?.preview) return;
    const bounds = editableBoard.getBoundingClientRect();
    const left = Math.max(0, bounds.left);
    const right = Math.min(innerWidth, bounds.right);
    const edge = Math.min(72, (right - left) / 4);
    if (drag.x >= left && drag.x <= right) {
      if (drag.y >= bounds.top && drag.y <= bounds.bottom) {
        if (drag.x < left + edge) editableBoard.scrollLeft -= (left + edge - drag.x) / 4;
        if (drag.x > right - edge) editableBoard.scrollLeft += (drag.x - right + edge) / 4;
      }
      const header = workspaceHeader.getBoundingClientRect();
      const top = header.bottom < innerHeight ? Math.max(0, header.bottom) : 0;
      if (drag.y < top + 44) window.scrollBy(0, -Math.min(44, top + 44 - drag.y) / 4);
      if (drag.y > innerHeight - 44) window.scrollBy(0, (drag.y - innerHeight + 44) / 4);
    }
    updateDropTarget();
    drag.angle += (drag.tilt - drag.angle) * 0.35;
    drag.tilt *= 0.85;
    const rotation = reduced.matches ? 0 : drag.angle;
    drag.preview.style.transform = 'translate3d(' + (drag.x - drag.offsetX) + 'px,' +
      (drag.y - drag.offsetY) + 'px,0) rotate(' + rotation + 'deg)';
    drag.frame = requestAnimationFrame(paintDrag);
  }

  editableBoard.addEventListener('pointerdown', (event) => {
    const card = event.target.closest('[data-account-card]');
    const grip = event.target.closest('[data-account-grip]');
    if (drag || !event.isPrimary || event.button !== 0 || !card || card.hasAttribute('aria-busy') || card.hasAttribute('data-pipeline-readonly')) return;
    if (!grip && (event.pointerType !== 'mouse' || event.target.closest('a,button,summary,select,label,input,textarea,[contenteditable]'))) return;
    drag = {
      card, source: card.closest('[data-account-stage]'), pointer: event.pointerId,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      tilt: 0, angle: 0,
    };
    card.setPointerCapture(event.pointerId);
    if (event.pointerType === 'mouse') event.preventDefault();
  });

  editableBoard.addEventListener('pointermove', (event) => {
    if (drag?.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (dx) drag.tilt = Math.max(-9, Math.min(9, dx * 0.9));
    if (drag.preview) return;
    if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 5) return;

    const bounds = drag.card.getBoundingClientRect();
    drag.offsetX = drag.startX - bounds.left;
    drag.offsetY = drag.startY - bounds.top;
    drag.preview = drag.card.cloneNode(true);
    drag.preview.classList.add('pipeline-drag-preview');
    drag.preview.inert = true;
    drag.preview.setAttribute('aria-hidden', 'true');
    drag.preview.style.width = bounds.width + 'px';
    drag.preview.style.setProperty('--stage-accent', getComputedStyle(drag.source).getPropertyValue('--stage-accent'));
    drag.preview.style.setProperty('--stage-tint', getComputedStyle(drag.source).getPropertyValue('--stage-tint'));
    document.body.append(drag.preview);
    document.body.classList.add('pipeline-dragging');
    drag.card.classList.add('is-drag-origin');
    paintDrag();
  });

  async function finishDrag(drop) {
    if (!drag) return;
    const { card, pointer, preview, frame, source, target } = drag;
    drag = undefined;
    if (card.hasPointerCapture(pointer)) card.releasePointerCapture(pointer);
    if (!preview) return;
    cancelAnimationFrame(frame);
    target?.classList.remove('is-drop-target');
    document.body.classList.remove('pipeline-dragging');
    if (drop && target) {
      const move = moveCard(card, target);
      if (needsMoveDetails(source.dataset.accountStage, target.dataset.accountStage)) await move;
    }

    const clearPreview = () => {
      preview.remove();
      card.classList.remove('is-drag-origin');
    };
    if (reduced.matches || card.hidden) {
      clearPreview();
      return;
    }
    const bounds = card.getBoundingClientRect();
    preview.animate([
      { transform: preview.style.transform },
      { transform: 'translate3d(' + bounds.left + 'px,' + bounds.top + 'px,0) rotate(0deg)' },
    ], {
      duration: 160, easing: getComputedStyle(editableBoard).getPropertyValue('--ease-out').trim(),
      fill: 'forwards',
    }).finished.then(clearPreview, clearPreview);
  }

  editableBoard.addEventListener('pointerup', (event) => {
    if (drag?.pointer !== event.pointerId) return;
    if (drag.preview) {
      drag.x = event.clientX;
      drag.y = event.clientY;
      updateDropTarget();
    }
    finishDrag(true);
  });
  function cancelDrag(event) {
    if (drag?.pointer === event.pointerId) finishDrag(false);
  }
  editableBoard.addEventListener('pointercancel', cancelDrag);
  editableBoard.addEventListener('lostpointercapture', cancelDrag);
  window.addEventListener('blur', () => finishDrag(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag) finishDrag(false);
  });
}
function splitAccountDocumentInput(taxId, digit) {
  const pasted = /^([\d. ]+)[-‐‑‒–—](\d)$/.exec(taxId.value.trim());
  if (!pasted) return;
  taxId.value = pasted[1].replace(/[. ]/g, '');
  digit.value = pasted[2];
}

for (const taxId of document.querySelectorAll('.account-document-row-edit input[name="tax_id"]')) {
  const digit = taxId.form.elements.tax_id_dv;
  taxId.addEventListener('input', () => splitAccountDocumentInput(taxId, digit));
}

function connectAccountDocument(documentLookup, selectExistingAccount) {
  const form = documentLookup.closest('form');
  const taxId = form.elements.namedItem('tax_id');
  const digit = form.elements.namedItem('tax_id_dv');
  const button = documentLookup.querySelector('[data-document-check]');
  const result = documentLookup.querySelector('[role="status"]');
  const lastAutofill = new Map();
  let request;
  for (const input of [taxId, digit]) input.setAttribute('aria-describedby', result.id);

  function resetLookup() {
    request?.abort();
    request = undefined;
    button.disabled = false;
    taxId.setCustomValidity('');
    result.replaceChildren();
  }

  taxId.addEventListener('input', () => {
    resetLookup();
    for (const [field, value] of lastAutofill) {
      if (field.value === value) field.value = '';
    }
    lastAutofill.clear();
    splitAccountDocumentInput(taxId, digit);
  });
  digit.addEventListener('input', () => {
    resetLookup();
    lastAutofill.delete(digit);
  });

  button.addEventListener('click', async () => {
    if (!taxId.reportValidity() || !digit.reportValidity()) return;
    const current = new AbortController();
    request = current;
    button.disabled = true;
    result.textContent = 'Consultando el ID / NIT…';
    try {
      const response = await fetch('/portal/clientes/consultar-documento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tax_id: taxId.value, tax_id_dv: digit.value, csrf: form.elements.namedItem('csrf').value }),
        signal: current.signal,
      });
      if (request !== current) return;
      if (!response.ok && ![400, 409].includes(response.status)) throw new Error('No se pudo consultar el documento.');
      const found = await response.json();
      if (request !== current) return;
      if (!digit.value && /^\d$/.test(found.document?.verificationDigit ?? '')) {
        digit.value = found.document.verificationDigit;
        lastAutofill.set(digit, digit.value);
      }

      if (found.kind === 'restricted') {
        taxId.setCustomValidity(found.message);
        result.textContent = found.message;
      } else if (found.kind === 'account' && Number(found.id) === Number(form.elements.namedItem('id')?.value)) {
        result.textContent = 'Este ID / NIT pertenece a esta cuenta.';
      } else if (found.kind === 'account') {
        taxId.setCustomValidity('Ya existe una cuenta con este ID o NIT.');
        const existing = document.createElement(selectExistingAccount ? 'button' : 'a');
        if (selectExistingAccount) {
          existing.type = 'button';
          existing.className = 'btn secondary';
          existing.textContent = 'Usar esta cuenta';
          existing.addEventListener('click', () => selectExistingAccount(found));
        } else {
          existing.href = '/clientes/' + Number(found.id);
          existing.textContent = 'Abrir cuenta';
        }
        result.replaceChildren('Ya existe una cuenta con este ID / NIT: ' + found.name + '.', existing);
      } else if (found.kind === 'opportunity' || found.kind === 'lead') {
        const fields = {
          nombre_empresa: found.data.nombre,
          contacto_nombre: found.data.contacto,
          contacto_telefono: found.data.telefono,
          contacto_correo: found.data.correo,
        };
        for (const [name, value] of Object.entries(fields)) {
          const field = form.elements.namedItem(name);
          if (!field.value.trim() && value) {
            field.value = value;
            lastAutofill.set(field, field.value);
          }
        }
        result.textContent = 'Datos encontrados en ' +
          (found.kind === 'opportunity' ? 'una oportunidad' : 'un registro de contacto comercial') + '. Revísalos antes de guardar.';
      } else {
        result.textContent = found.message ?? 'No hay datos previos para este documento. Completa la cuenta.';
      }
    } catch {
      if (request === current) result.textContent = 'No se pudo consultar el documento. Intenta de nuevo.';
    } finally {
      if (request === current) button.disabled = false;
    }
  });
}

function connectPipelineEditor(board, dialog) {
  const form = dialog.querySelector('form');
  const body = form.querySelector('.quick-account-body');
  const status = form.querySelector('[data-quick-edit-status]');
  const error = form.querySelector('[data-quick-account-error]');
  const save = form.querySelector('button[type="submit"]');
  const taxId = form.elements.tax_id;
  const role = form.querySelector('[data-edit-contact-role]');
  const roleSelect = form.elements.contacto_cargo;
  const dismiss = [...form.querySelectorAll('[data-close-quick-account]')];
  let load;
  let trigger;
  let card;
  let saving = false;

  connectAccountDocument(form.querySelector('[data-account-document]'));
  function toggleRole(show) {
    role.hidden = !show;
    roleSelect.disabled = !show;
    roleSelect.required = show;
    if (!show) roleSelect.value = '';
    roleSelect.dispatchEvent(new Event('px-select:sync'));
  }

  form.elements.tipo_cuenta.addEventListener('change', () => {
    if (form.elements.tipo_cuenta.value !== 'APERTURA') toggleRole(false);
  });
  for (const button of dismiss) button.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    load?.abort();
    load = undefined;
    taxId.dispatchEvent(new Event('input'));
    (card?.hidden ? board : trigger)?.focus({ preventScroll: true });
  });

  board.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-edit-account]');
    if (!button || dialog.open) return;
    const item = button.closest('[data-account-card]');
    if (item.getAttribute('aria-busy') === 'true') return;
    card = item;
    trigger = button;
    body.hidden = true;
    status.hidden = false;
    status.textContent = 'Cargando datos de la cuenta…';
    save.disabled = true;
    error.hidden = true;
    for (const option of form.querySelectorAll('[data-edit-existing]')) option.remove();
    form.reset();
    for (const name of ['id', 'origen', 'contacto_id']) form.elements[name].value = '';
    toggleRole(false);
    taxId.dispatchEvent(new Event('input'));
    dialog.showModal();
    const request = new AbortController();
    load = request;
    try {
      const response = await fetch(form.action + '/' + button.dataset.editAccount, { signal: request.signal });
      const account = await response.json().catch(() => ({}));
      if (load !== request || !dialog.open) return;
      if (!response.ok || String(account.id) !== button.dataset.editAccount) {
        throw new Error(account.message || 'No se pudo cargar la cuenta.');
      }
      for (const [key, value] of Object.entries(account)) {
        const field = form.elements.namedItem(key);
        if (!field) continue;
        if (field instanceof HTMLSelectElement && value && ![...field.options].some((option) => option.value === String(value))) {
          const option = new Option(key === 'asignado' ? account.ownerLabel || String(value) : String(value), String(value));
          option.dataset.editExisting = '';
          field.add(option);
        }
        field.value = value ?? '';
        if (field instanceof HTMLSelectElement) field.dispatchEvent(new Event('px-select:sync'));
      }
      body.hidden = false;
      status.hidden = true;
      save.disabled = false;
      taxId.focus();
    } catch (failure) {
      if (load === request && dialog.open) status.textContent = failure.message || 'No se pudo cargar la cuenta.';
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving || save.disabled) return;
    saving = true;
    save.disabled = true;
    body.inert = true;
    for (const button of dismiss) button.disabled = true;
    error.hidden = true;
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)),
      });
      const account = await response.json().catch(() => ({}));
      if (!response.ok || typeof account.name !== 'string') {
        if (account.code === 'APERTURA_CARGO_REQUERIDO') toggleRole(true);
        throw new Error(account.message || 'No se pudo confirmar el guardado. Vuelve a abrir la cuenta para verificarlo.');
      }
      const title = card.querySelector('.pipeline-card-title a');
      title.textContent = title.title = account.name;
      card.querySelector('.pipeline-avatar').textContent = account.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
      card.querySelector('.pipeline-card-actions').setAttribute('aria-label', 'Acciones rápidas de ' + account.name);
      Object.assign(card.dataset, {
        boardName: account.name + ' ' + account.company, boardNit: account.nit || '',
        boardType: account.type, boardSegment: account.segment,
      });
      const owner = form.elements.asignado.selectedOptions[0]?.textContent || 'Sin asignar';
      for (const [key, text] of Object.entries({ company: account.company, nit: account.nit, segment: account.segmentLabel, type: account.type, owner })) {
        const field = card.querySelector('[data-card-field="' + key + '"]');
        field.textContent = field.title = text || '—';
      }
      const stage = [...board.querySelectorAll('[data-account-stage]')].find((column) => column.dataset.accountStage === account.status);
      if (stage && !stage.contains(card)) stage.querySelector('[data-stage-cards]').prepend(card);
      card.querySelector('[data-account-move]').elements.origen.value = account.status;
      refreshPipeline();
      dialog.close();
      const feedback = document.querySelector('[data-pipeline-feedback]');
      feedback.classList.remove('is-error');
      feedback.textContent = 'Cuenta actualizada.';
      window.CrmToast?.show({
        title: 'Cuenta actualizada',
        message: `Los datos de ${account.name} se guardaron correctamente.`,
        variant: 'success',
        duration: 4500,
      });
    } catch (failure) {
      error.textContent = failure.message || 'No se pudo actualizar la cuenta.';
      error.hidden = false;
    } finally {
      saving = false;
      save.disabled = false;
      body.inert = false;
      for (const button of dismiss) button.disabled = false;
      if (!error.hidden) error.focus();
    }
  });
}

const pipelineEditor = document.querySelector('#quick-account-edit');
if (editableBoard && pipelineEditor) connectPipelineEditor(editableBoard, pipelineEditor);

function connectPipelineOpportunity(board, dialog) {
  const form = dialog.querySelector('form');
  const title = form.querySelector('h2');
  const body = form.querySelector('.quick-account-body');
  const error = form.querySelector('[data-quick-opportunity-error]');
  const save = form.querySelector('button[type="submit"]');
  const dismiss = [...form.querySelectorAll('[data-close-quick-opportunity]')];
  const feedback = document.querySelector('[data-pipeline-feedback]');
  let context;
  let saving = false;

  function open(card, trigger, accountId, move) {
    if (dialog.open) return;
    context = { card, trigger, move };
    const company = card.querySelector('[data-card-field="company"]').textContent;
    const nit = card.dataset.boardNit;
    form.reset();
    form.elements.valor_estimado.setCustomValidity('');
    form.elements.cliente_id.value = accountId;
    form.elements.account_display.value = nit ? company + ' · ' + nit : company;
    form.querySelector('.opportunity-billing').open = false;
    title.textContent = move ? 'Crear oportunidad para pasar a Forecast' : 'Crear oportunidad';
    save.textContent = move ? 'Crear y mover a Forecast' : 'Crear oportunidad';
    error.hidden = true;
    dialog.showModal();
    body.scrollTop = 0;
    form.elements.solucion_0.focus({ preventScroll: true });
  }

  board.addEventListener('click', (event) => {
    const action = event.target.closest('[data-create-opportunity]');
    if (!action || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(action.closest('[data-account-card]'), action, action.dataset.createOpportunity);
  });

  for (const button of dismiss) button.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    if (context) (context.card.hidden ? board : context.trigger).focus({ preventScroll: true });
    context = undefined;
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving || !context) return;
    const { move } = context;
    const data = new URLSearchParams(new FormData(form));
    if (move) {
      data.set('id', data.get('cliente_id'));
      data.set('origen', move.origin);
      data.set('estado_oportunidad', data.get('estado'));
      data.set('estado', 'FORECAST');
    }
    saving = true;
    save.disabled = true;
    error.hidden = true;
    body.inert = true;
    for (const button of dismiss) button.disabled = true;
    const fallback = move ? 'No se pudo confirmar el guardado. Recarga el embudo para comprobar la etapa de la cuenta.'
      : 'No se pudo confirmar el guardado. Revisa las oportunidades de la cuenta antes de volver a intentar.';
    try {
      const response = await fetch(move?.action ?? form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: data,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Number.isSafeInteger(result.id) || result.id <= 0) {
        error.textContent = result.message || fallback;
        error.hidden = false;
        return;
      }
      const path = result.path ?? (result.pendingAssignment ? undefined : '/portal/oportunidades?editar=' + result.id);
      const message = result.pendingAssignment
        ? (move ? 'Cuenta movida a Forecast y oportunidad enviada a B2B Store.' : 'Oportunidad enviada a B2B Store para asignación.')
        : (move ? 'Oportunidad creada y cuenta movida a Forecast.' : 'Oportunidad creada.');
      move?.onCreated();
      feedback.classList.remove('is-error');
      feedback.textContent = message;
      dialog.close();
      window.CrmToast?.show({
        title: move ? 'Cuenta movida a Forecast' : 'Oportunidad creada',
        message,
        variant: 'success',
        duration: 6000,
        actions: path
          ? {
              label: result.pendingAssignment ? 'Ver B2B Store'
                : path === '/app/oportunidades/forecast' ? 'Ver embudo' : 'Ver oportunidad',
              variant: 'outline',
              onClick: () => location.assign(path),
            }
          : undefined,
      });
    } catch {
      error.textContent = fallback;
      error.hidden = false;
    } finally {
      saving = false;
      save.disabled = false;
      body.inert = false;
      for (const button of dismiss) button.disabled = false;
      if (!error.hidden) error.focus();
    }
  });
  return open;
}

if (pipelineScroll) {
  const tooltip = document.createElement('span');
  tooltip.className = 'pipeline-tooltip';
  tooltip.setAttribute('aria-hidden', 'true');
  tooltip.hidden = true;
  document.body.append(tooltip);
  const hide = () => { tooltip.hidden = true; };

  const tipScope = pipelineScroll.closest('.account-pipeline-page') || pipelineScroll;
  for (const action of tipScope.querySelectorAll('[data-pipeline-tip]')) {
    const show = () => {
      const rect = action.getBoundingClientRect();
      tooltip.textContent = action.dataset.pipelineTip;
      tooltip.hidden = false;
      const margin = 6;
      const left = rect.left + (rect.width - tooltip.offsetWidth) / 2;
      tooltip.style.left = Math.max(margin, Math.min(left, document.documentElement.clientWidth - tooltip.offsetWidth - margin)) + 'px';
      tooltip.style.top = (rect.top > tooltip.offsetHeight + margin ? rect.top - tooltip.offsetHeight - margin : rect.bottom + margin) + 'px';
    };
    action.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') show(); });
    action.addEventListener('pointerleave', hide);
    action.addEventListener('focus', () => { if (action.matches(':focus-visible')) show(); });
    action.addEventListener('blur', hide);
    action.addEventListener('click', hide);
    action.addEventListener('keydown', (event) => { if (event.key === 'Escape') hide(); });
  }
  document.addEventListener('scroll', hide, { capture: true, passive: true });
  window.addEventListener('resize', hide);
}

function connectOpportunityAccount(picker) {
  const select = picker.querySelector('select[name="cliente_id"]');
  const ui = picker.querySelector('[data-account-picker-ui]');
  const search = ui.querySelector('[role="combobox"]');
  const menu = ui.querySelector('.account-picker-menu');
  const list = ui.querySelector('[role="listbox"]');
  const empty = ui.querySelector('[data-account-picker-empty]');
  const status = ui.querySelector('[data-account-picker-status]');
  const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-CO');
  const nitDigits = (value) => value.replace(/\D/g, '');
  const isNit = (value) => /^[\d\s.-]+$/.test(value) && /\d/.test(value);
  let candidates = [];
  let active = -1;

  function closeMenu() {
    menu.hidden = true;
    search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function activate(index) {
    active = index;
    for (const item of list.children) {
      const selected = Number(item.dataset.index) === active;
      item.setAttribute('aria-selected', String(selected));
      if (selected) {
        search.setAttribute('aria-activedescendant', item.id);
        item.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function selectAccount(account) {
    const id = Number(account.id);
    if (!Number.isSafeInteger(id) || id < 1) return;
    const label = account.name + (account.nit ? ' · ' + account.nit : '');
    let option = Array.from(select.options).find((choice) => Number(choice.value) === id);
    if (!option) {
      option = new Option(label, String(id));
      option.dataset.name = account.name;
      option.dataset.nit = account.nit || '';
      select.add(option);
    }
    select.value = String(id);
    search.value = label;
    search.setCustomValidity('');
    status.textContent = 'Cuenta asociada: ' + label;
    closeMenu();
  }

  function showResults() {
    const query = select.value ? '' : search.value.trim();
    const digits = isNit(query) ? nitDigits(query) : '';
    const name = normalize(query);
    const options = Array.from(select.options).filter((item) => item.value);
    const match = (option) => {
      if (!digits) return normalize(option.dataset.name || '').includes(name) ? 0 : -1;
      const nit = option.dataset.nit || '';
      const full = nitDigits(nit);
      const base = nitDigits(nit.split('-')[0]);
      if (full === digits || base === digits) return 0;
      if (full.startsWith(digits)) return 1;
      return full.includes(digits) ? 2 : -1;
    };
    candidates = options.map((option) => ({ option, rank: match(option) }))
      .filter((item) => item.rank >= 0)
      .sort((first, second) => first.rank - second.rank)
      .slice(0, 8)
      .map(({ option }) => ({ id: option.value, name: option.dataset.name, nit: option.dataset.nit }));

    list.replaceChildren(...candidates.map((account, index) => {
      const item = document.createElement('li');
      item.id = 'opportunity-account-option-' + index;
      item.dataset.index = index;
      item.className = 'px-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      item.toggleAttribute('data-px-current', select.value === account.id);
      const text = document.createElement('span');
      text.className = 'px-option-text';
      const title = document.createElement('strong');
      title.textContent = account.name;
      const nit = document.createElement('small');
      nit.className = 'px-option-description';
      nit.textContent = account.nit ? 'NIT ' + account.nit : 'Sin NIT registrado';
      const check = document.createElement('span');
      check.className = 'px-check';
      check.setAttribute('aria-hidden', 'true');
      text.append(title, nit);
      item.append(text, check);
      return item;
    }));
    list.hidden = !candidates.length;
    empty.hidden = Boolean(candidates.length);
    status.textContent = candidates.length === 8 ? 'Se muestran hasta 8 cuentas. Escribe el NIT para precisar la búsqueda.'
      : candidates.length ? candidates.length + (candidates.length === 1 ? ' cuenta encontrada.' : ' cuentas encontradas.')
        : empty.textContent;
    list.scrollTop = 0;
    active = -1;
    search.removeAttribute('aria-activedescendant');
    menu.hidden = false;
    search.setAttribute('aria-expanded', 'true');
  }

  if (select.value) search.value = select.selectedOptions[0].textContent;
  select.required = false;
  picker.querySelector('[data-account-select-label]').hidden = true;
  search.disabled = false;
  search.required = true;
  ui.hidden = false;

  search.addEventListener('focus', () => {
    if (!select.value) showResults();
    else search.select();
  });
  search.addEventListener('click', showResults);
  search.addEventListener('input', () => {
    select.value = '';
    search.setCustomValidity(search.value.trim() ? 'Selecciona una cuenta de los resultados.' : '');
    showResults();
  });
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (!menu.hidden && event.key === 'Escape') event.preventDefault();
      closeMenu();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (menu.hidden) showResults();
      if (!candidates.length) return;
      const next = event.key === 'ArrowDown' ? (active + 1) % candidates.length
        : (active < 0 ? candidates.length - 1 : (active + candidates.length - 1) % candidates.length);
      activate(next);
    } else if (event.key === 'Enter' && !menu.hidden) {
      event.preventDefault();
      const choice = candidates[active < 0 ? 0 : active];
      if (choice) selectAccount(choice);
    }
  });
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const item = event.target.closest('[role="option"]');
    if (item) selectAccount(candidates[Number(item.dataset.index)]);
  });
  picker.addEventListener('focusout', (event) => {
    if (!picker.contains(event.relatedTarget)) closeMenu();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!picker.contains(event.target)) closeMenu();
  });

  const dialog = document.querySelector('#quick-account');
  const open = picker.querySelector('[data-open-quick-account]');
  if (!dialog || !open) return;
  function associate(account) {
    selectAccount(account);
    search.focus();
  }
  connectQuickAccount(dialog, open, {
    prepare(taxId) {
      closeMenu();
      const query = search.value.trim();
      if (!select.value && isNit(query)) taxId.value = query.slice(0, taxId.maxLength);
    },
    onCreated: associate,
    onSelectExisting: associate,
  });
}

function connectQuickAccount(dialog, open, { prepare, onCreated, onSelectExisting }) {
  const form = dialog.querySelector('form');
  const taxId = form.elements.namedItem('tax_id');
  const body = form.querySelector('.quick-account-body');
  const lookup = form.querySelector('[data-account-document]');
  const error = form.querySelector('[data-quick-account-error]');
  const save = form.querySelector('button[type="submit"]');
  const dismiss = [...form.querySelectorAll('[data-close-quick-account]')];
  let saving = false;

  const selectExisting = onSelectExisting && ((account) => {
    if (saving) return;
    dialog.close();
    onSelectExisting(account);
  });

  function showError(message, account) {
    error.textContent = message;
    if (Number(account?.id) > 0) {
      const use = document.createElement(selectExisting ? 'button' : 'a');
      use.className = 'btn secondary';
      if (selectExisting) {
        use.type = 'button';
        use.textContent = 'Usar esta cuenta';
        use.addEventListener('click', () => selectExisting(account));
      } else {
        use.textContent = 'Abrir cuenta';
        use.href = '/clientes/' + Number(account.id);
      }
      error.append(use);
    }
    error.hidden = false;
  }

  connectAccountDocument(lookup, selectExisting);
  open.addEventListener('click', () => {
    form.reset();
    error.hidden = true;
    prepare?.(taxId);
    taxId.dispatchEvent(new Event('input'));
    dialog.showModal();
    taxId.focus();
  });
  for (const button of dismiss) button.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener('close', () => taxId.dispatchEvent(new Event('input')));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    error.hidden = true;
    save.disabled = true;
    body.inert = true;
    for (const button of dismiss) button.disabled = true;
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)),
      });
      const result = await response.json();
      if (response.ok && result.id) {
        dialog.close();
        onCreated(result);
      } else {
        showError(result.message || 'No se pudo crear la cuenta. Intenta de nuevo.', result.account);
      }
    } catch {
      showError('No se pudo confirmar el alta. Consulta el NIT antes de volver a intentar.');
    } finally {
      saving = false;
      save.disabled = false;
      body.inert = false;
      for (const button of dismiss) button.disabled = false;
      if (dialog.open && !error.hidden) error.focus();
    }
  });
}

const standardAccountDocument = document.querySelector('main > form [data-account-document]');
if (standardAccountDocument) connectAccountDocument(standardAccountDocument);
const opportunityAccount = document.querySelector('[data-opportunity-account]');
if (opportunityAccount) connectOpportunityAccount(opportunityAccount);
const forecastOpportunityDialogEl = document.querySelector('#forecast-opportunity-dialog');
const openForecastOpportunityBtn = document.querySelector('[data-open-forecast-opportunity]');
if (forecastOpportunityDialogEl && openForecastOpportunityBtn) {
  const form = forecastOpportunityDialogEl.querySelector('form');
  const body = form.querySelector('.quick-account-body');
  const error = form.querySelector('[data-forecast-opportunity-error]');
  const save = form.querySelector('button[type="submit"]');
  const dismiss = [...form.querySelectorAll('[data-close-forecast-opportunity]')];
  let saving = false;

  openForecastOpportunityBtn.addEventListener('click', () => {
    if (forecastOpportunityDialogEl.open) return;
    form.reset();
    form.elements.valor_estimado.setCustomValidity('');
    const searchInput = form.querySelector('#opportunity-account-search');
    const select = form.elements.namedItem('cliente_id');
    const pickerStatus = form.querySelector('[data-account-picker-status]');
    const pickerMenu = form.querySelector('.account-picker-menu');
    if (select) select.value = '';
    if (searchInput) {
      searchInput.value = '';
      searchInput.setCustomValidity('');
      searchInput.setAttribute('aria-expanded', 'false');
    }
    if (pickerStatus) pickerStatus.textContent = '';
    if (pickerMenu) pickerMenu.hidden = true;
    const billingDetails = form.querySelector('.opportunity-billing');
    if (billingDetails) billingDetails.open = false;
    for (const sel of form.querySelectorAll('select')) sel.dispatchEvent(new Event('px-select:sync'));
    error.hidden = true;
    forecastOpportunityDialogEl.showModal();
    body.scrollTop = 0;
    (searchInput && !searchInput.disabled ? searchInput : form.elements.solucion_0)?.focus({ preventScroll: true });
  });

  for (const button of dismiss) button.addEventListener('click', () => forecastOpportunityDialogEl.close());
  forecastOpportunityDialogEl.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault();
  });
  forecastOpportunityDialogEl.addEventListener('close', () => {
    openForecastOpportunityBtn.focus({ preventScroll: true });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    save.disabled = true;
    error.hidden = true;
    body.inert = true;
    for (const button of dismiss) button.disabled = true;
    const fallback = 'No se pudo confirmar el guardado. Revisa el embudo antes de volver a intentar.';
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Number.isSafeInteger(result.id) || result.id <= 0) {
        error.textContent = result.message || fallback;
        error.hidden = false;
        return;
      }
      forecastOpportunityDialogEl.close();
      if (result.pendingAssignment) {
        if (result.path) {
          location.assign(result.path + '?toast=b2b_pendiente');
        } else {
          window.CrmToast?.show({
            title: 'Enviada a B2B Store',
            message: 'Oportunidad enviada a B2B Store para asignación.',
            variant: 'success',
            duration: 5000,
          });
        }
        return;
      }
      const nextUrl = new URL(location.href);
      nextUrl.searchParams.set('toast', 'creado');
      location.assign(nextUrl.pathname + nextUrl.search);
    } catch {
      error.textContent = fallback;
      error.hidden = false;
    } finally {
      saving = false;
      save.disabled = false;
      body.inert = false;
      for (const button of dismiss) button.disabled = false;
      if (forecastOpportunityDialogEl.open && !error.hidden) error.focus();
    }
  });
}

const pipelineCreateAccount = document.querySelector('.pipeline-tools [data-open-quick-account]');
const quickAccountDialog = document.querySelector('#quick-account');
if (pipelineCreateAccount && quickAccountDialog) {
  connectQuickAccount(quickAccountDialog, pipelineCreateAccount, {
    onCreated: () => location.assign('/app/cuentas/estado?toast=cuenta_creada'),
  });
}
for (const input of document.querySelectorAll('[data-cop-amount]')) {
  function formatValue(group) {
    const text = input.value.trim();
    if (text !== input.value) input.value = text;
    if (!text || !input.validity.valid) return;
    const [whole, cents] = text.includes(',') ? text.split(',')
      : /^[0-9]+\.[0-9]{1,2}$/.test(text) ? text.split('.') : [text];
    const digits = whole.replaceAll('.', '');
    const integer = group ? digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.') : digits;
    input.value = cents ? integer + ',' + cents : integer;
  }
  input.addEventListener('focus', () => formatValue(false));
  input.addEventListener('blur', () => formatValue(true));
  input.addEventListener('input', () => input.setCustomValidity(''));
  input.addEventListener('invalid', () => {
    if (input.validity.patternMismatch) {
      input.setCustomValidity('Ingresa un valor en pesos con hasta dos decimales. Ej. 15.000.000,50.');
    }
  });
}

document.querySelector('.opportunity-billing')?.addEventListener('invalid', (event) => {
  event.currentTarget.open = true;
}, true);

document
  .querySelectorAll('form:not([method]) select')
  .forEach((select) => select.addEventListener('change', () => select.form.requestSubmit()));
document.querySelector('#show')?.addEventListener('click', (event) => {
  const password = document.querySelector('[name=password]');
  password.type = password.type === 'password' ? 'text' : 'password';
  event.currentTarget.setAttribute(
    'aria-label',
    password.type === 'password' ? 'Mostrar contraseña' : 'Ocultar contraseña',
  );
});
document.querySelector('main .table-search [type=search]')?.addEventListener('input', (event) => {
  let count = 0;
  const query = event.target.value.toLocaleLowerCase().trim();
  for (const row of document.querySelectorAll('tbody tr')) {
    const haystack = (row.dataset.search || row.textContent || '').toLocaleLowerCase();
    row.hidden = !haystack.includes(query);
    if (!row.hidden) count++;
  }
  const noResults = document.querySelector('#no-results');
  if (noResults) noResults.hidden = count > 0;
});
const canvases = [...document.querySelectorAll('canvas[data-chart-kind="donut"]')];
if (canvases.length) {
  const script = document.createElement('script');
  script.src = '/assets/chart.js';
  script.onload = () => {
    Chart.defaults.font.family = 'DM Sans, sans-serif';
    const anim = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? false
      : { duration: 280, easing: 'easeOutQuart' };
    for (const canvas of canvases) {
      new Chart(canvas, {
        type: 'doughnut',
        data: {
          labels: JSON.parse(canvas.dataset.labels),
          datasets: [
            {
              data: JSON.parse(canvas.dataset.values),
              backgroundColor: ['#008c65', '#18b98a', '#0ea5a4', '#f59e0b', '#3b82f6', '#e11d48'],
              borderWidth: 3,
              borderColor: '#ffffff',
              hoverOffset: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '72%',
          animation: anim,
          plugins: {
            legend: {
              position: 'right',
              labels: {
                color: '#2d4745',
                boxWidth: 10,
                usePointStyle: true,
                padding: 14,
                font: { size: 12, weight: 600 },
              },
            },
            tooltip: { backgroundColor: '#082f30', padding: 11, cornerRadius: 9 },
          },
        },
      });
    }
  };
  document.head.append(script);
}
const detailDrawer = document.querySelector('#detail-drawer');
if (detailDrawer) {
  const titleEl = detailDrawer.querySelector('#drawer-title');
  const subEl = detailDrawer.querySelector('#drawer-sub');
  const badgeEl = detailDrawer.querySelector('#drawer-badge');
  const bodyEl = detailDrawer.querySelector('#drawer-body');
  const footEl = detailDrawer.querySelector('#drawer-foot');

  function openRowDrawer(row) {
    const tpl = row.querySelector('template.drawer-tpl');
    if (!tpl) return;
    titleEl.textContent = tpl.dataset.title || 'Información';
    subEl.textContent = tpl.dataset.sub || '';
    subEl.hidden = !subEl.textContent;
    const frag = tpl.content.cloneNode(true);
    const badgeTpl = frag.querySelector('.drawer-badge-tpl');
    badgeEl.replaceChildren();
    if (badgeTpl) {
      badgeEl.append(...badgeTpl.childNodes);
      badgeTpl.remove();
    }
    const footTpl = frag.querySelector('.drawer-foot-tpl');
    footEl.replaceChildren();
    if (footTpl) {
      footEl.append(...footTpl.childNodes);
      footTpl.remove();
    }
    bodyEl.replaceChildren(frag);
    if (!detailDrawer.open) detailDrawer.showModal();
  }

  detailDrawer.querySelector('[data-close]')?.addEventListener('click', () => detailDrawer.close());
  detailDrawer.addEventListener('click', (event) => {
    if (event.target === detailDrawer) detailDrawer.close();
  });

  document.addEventListener('click', (event) => {
    const row = event.target.closest?.('tr.row-item');
    if (!row) return;
    if (event.target.closest('[data-open-record]')) {
      openRowDrawer(row);
      return;
    }
    if (event.target.closest('a,button,input,select,textarea,label,form')) return;
    if (window.getSelection?.().toString()) return;
    openRowDrawer(row);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const row = document.activeElement?.matches?.('tr.row-item') ? document.activeElement : null;
    if (!row) return;
    event.preventDefault();
    openRowDrawer(row);
  });
}

const confirmModal = document.querySelector('#confirm-modal');
if (confirmModal) {
  const titleEl = confirmModal.querySelector('#confirm-title');
  const descEl = confirmModal.querySelector('#confirm-desc');
  const okBtn = confirmModal.querySelector('[data-ok]');
  const cancelBtn = confirmModal.querySelector('[data-cancel]');
  let pendingForm = null;
  let pendingSubmitter = null;

  function closeConfirm() {
    pendingForm = null;
    pendingSubmitter = null;
    if (confirmModal.open) confirmModal.close();
  }

  cancelBtn.addEventListener('click', closeConfirm);
  confirmModal.addEventListener('click', (event) => {
    if (event.target === confirmModal) closeConfirm();
  });
  okBtn.addEventListener('click', () => {
    const form = pendingForm;
    const submitter = pendingSubmitter;
    closeConfirm();
    if (!form) return;
    form.dataset.confirmed = '1';
    if (submitter) form.requestSubmit(submitter);
    else form.requestSubmit();
  });

  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.dataset.confirmed === '1') {
      delete form.dataset.confirmed;
      return;
    }
    const submitter = event.submitter;
    const action = submitter?.value;
    const needsConfirm =
      Boolean(submitter?.dataset?.confirm) ||
      ['eliminar', 'APROBADO', 'RECHAZADO'].includes(action);
    if (!needsConfirm) return;
    event.preventDefault();
    pendingForm = form;
    pendingSubmitter = submitter;
    const label =
      submitter.dataset.confirmTitle ||
      submitter.getAttribute('aria-label') ||
      submitter.textContent.trim() ||
      'Confirmar acción';
    titleEl.textContent = label;
    descEl.textContent =
      submitter.dataset.confirm || '¿Confirmas la acción «' + label + '»?';
    const isOk = submitter.dataset.confirmTone === 'ok';
    okBtn.className = isOk ? 'confirm-ok' : 'danger';
    okBtn.textContent = isOk ? 'Confirmar' : label;
    confirmModal.showModal();
    okBtn.focus();
  });
}

const pipelineHistoryDialogEl = document.querySelector('#pipeline-history-dialog');
const openPipelineHistoryBtn = document.querySelector('[data-open-pipeline-history]');
if (pipelineHistoryDialogEl && openPipelineHistoryBtn) {
  const historyUrl = pipelineHistoryDialogEl.dataset.historyUrl;
  const moveUrl = pipelineHistoryDialogEl.dataset.moveUrl;
  const historyCsrf = pipelineHistoryDialogEl.dataset.historyCsrf;
  const searchInput = pipelineHistoryDialogEl.querySelector('[data-history-search]');
  const filterTabs = [...pipelineHistoryDialogEl.querySelectorAll('[data-history-filter]')];
  const countEl = pipelineHistoryDialogEl.querySelector('[data-history-count]');
  const stateEl = pipelineHistoryDialogEl.querySelector('[data-history-state]');
  const listEl = pipelineHistoryDialogEl.querySelector('[data-history-list]');
  const refreshBtn = pipelineHistoryDialogEl.querySelector('[data-history-refresh]');
  const closeBtn = pipelineHistoryDialogEl.querySelector('[data-history-close]');
  const normalizeHistory = (text) => String(text || '').toLocaleLowerCase('es-CO').normalize('NFD').replace(/\p{M}/gu, '');
  let historyItems = [];
  let activeFilter = 'all';
  let loadingHistory = false;

  const historyStageTone = (code) => {
    const map = {
      ES: 'slate', POC: 'violet', CO: 'blue', PF: 'amber', F: 'emerald', PERDIDA: 'rose',
      NUEVO: 'slate', APERTURA: 'emerald', 'REACTIVACIÓN': 'violet', 'RECORDACIÓN': 'amber',
      SEGUIMIENTO: 'blue', FORECAST: 'emerald',
    };
    return map[code] || 'slate';
  };

  function svgEl(paths, size = 14) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  function applyBoardMove(recordId, targetStage) {
    if (!editableBoard || !recordId || !targetStage) return;
    const card = editableBoard.querySelector('[data-record-id="' + CSS.escape(String(recordId)) + '"]');
    const targetCol = editableBoard.querySelector('[data-account-stage="' + CSS.escape(targetStage) + '"]');
    if (!card || !targetCol) return;
    targetCol.querySelector('[data-stage-cards]')?.prepend(card);
    const moveForm = card.querySelector('[data-account-move]');
    if (moveForm) {
      moveForm.elements.origen.value = targetStage;
      moveForm.elements.estado.value = '';
      moveForm.elements.estado.dispatchEvent(new Event('px-select:sync'));
    }
    refreshPipeline?.();
  }

  async function revertHistoryItem(item, button) {
    if (!item.canRevert || !item.recordId || !item.revertTarget || !item.currentStage) return;
    button.disabled = true;
    const prevText = button.textContent;
    button.textContent = 'Revertiendo…';
    try {
      const payload = new URLSearchParams({
        csrf: historyCsrf,
        id: String(item.recordId),
        origen: item.currentStage,
        estado: item.revertTarget,
        revertido: '1',
      });
      const response = await fetch(moveUrl, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: payload,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'No se pudo revertir el movimiento.');
      applyBoardMove(item.recordId, item.revertTarget);
      window.CrmToast?.show({
        title: 'Movimiento revertido',
        message: `${item.recordCode} · ${item.recordName} volvió a ${item.fromLabel}.`,
        variant: 'success',
        duration: 5000,
      });
      await loadHistory();
    } catch (error) {
      button.disabled = false;
      button.textContent = prevText;
      window.CrmToast?.show({
        title: 'No se pudo revertir',
        message: error.message || 'Ocurrió un error al revertir el cambio.',
        variant: 'error',
        duration: 5500,
      });
    }
  }

  function renderHistory() {
    const query = normalizeHistory(searchInput.value.trim());
    const filtered = historyItems.filter((item) => {
      if (activeFilter === 'moves' && item.reverted) return false;
      if (activeFilter === 'reverts' && !item.reverted) return false;
      if (!query) return true;
      const haystack = normalizeHistory([
        item.recordCode, item.recordName, item.recordNit,
        item.fromStage, item.fromLabel, item.toStage, item.toLabel,
        item.userName, item.userProfile, item.formattedDate, item.description,
      ].join(' '));
      return haystack.includes(query);
    });

    countEl.textContent = filtered.length === 1 ? '1 registro' : `${filtered.length} registros`;
    if (!filtered.length) {
      listEl.hidden = true;
      stateEl.hidden = false;
      stateEl.textContent = historyItems.length
        ? 'No hay cambios que coincidan con el filtro actual.'
        : 'Aún no hay movimientos registrados en este tablero.';
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const item of filtered) {
      const li = document.createElement('li');
      li.className = 'pipeline-history-item' + (item.reverted ? ' is-reverted' : '');

      const top = document.createElement('div');
      top.className = 'pipeline-history-top';

      const identity = document.createElement('div');
      identity.className = 'pipeline-history-record';
      const codeBadge = document.createElement('span');
      codeBadge.className = 'pipeline-history-code';
      codeBadge.textContent = item.recordCode;
      const nameEl = document.createElement('strong');
      nameEl.textContent = item.recordName;
      identity.append(codeBadge, nameEl);
      if (item.recordNit) {
        const nitEl = document.createElement('span');
        nitEl.className = 'pipeline-history-nit';
        nitEl.textContent = item.recordNit;
        identity.append(nitEl);
      }
      if (item.reverted) {
        const revBadge = document.createElement('span');
        revBadge.className = 'pipeline-history-tag is-revert';
        revBadge.textContent = 'Revertido';
        identity.append(revBadge);
      }

      const dateEl = document.createElement('time');
      dateEl.className = 'pipeline-history-time';
      dateEl.textContent = item.formattedDate || 'Sin fecha';
      top.append(identity, dateEl);

      const flow = document.createElement('div');
      flow.className = 'pipeline-history-flow';
      const fromPill = document.createElement('span');
      fromPill.className = 'pipeline-history-stage tone-' + historyStageTone(item.fromCode);
      fromPill.textContent = item.fromLabel || item.fromStage || 'Sin etapa';
      const arrow = svgEl(['M5 12h14', 'm12 5 7 7-7 7'], 14);
      arrow.classList.add('pipeline-history-arrow');
      const toPill = document.createElement('span');
      toPill.className = 'pipeline-history-stage tone-' + historyStageTone(item.toCode);
      toPill.textContent = item.toLabel || item.toStage || '—';
      flow.append(fromPill, arrow, toPill);

      const foot = document.createElement('div');
      foot.className = 'pipeline-history-foot';

      const actor = document.createElement('div');
      actor.className = 'pipeline-history-actor';
      const initials = document.createElement('span');
      initials.className = 'pipeline-history-avatar';
      initials.textContent = String(item.userName || 'S').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
      const actorCopy = document.createElement('span');
      actorCopy.className = 'pipeline-history-actor-name';
      actorCopy.textContent = item.userName;
      const actorRole = document.createElement('small');
      actorRole.textContent = item.userProfile;
      actor.append(initials, actorCopy, actorRole);
      foot.append(actor);

      if (item.canRevert) {
        const revertBtn = document.createElement('button');
        revertBtn.type = 'button';
        revertBtn.className = 'pipeline-history-revert';
        revertBtn.append(svgEl(['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11'], 13), document.createTextNode('Revertir'));
        revertBtn.addEventListener('click', () => void revertHistoryItem(item, revertBtn));
        foot.append(revertBtn);
      }

      li.append(top, flow, foot);
      fragment.append(li);
    }
    listEl.replaceChildren(fragment);
    stateEl.hidden = true;
    listEl.hidden = false;
  }

  async function loadHistory() {
    if (loadingHistory) return;
    loadingHistory = true;
    refreshBtn.disabled = true;
    stateEl.hidden = false;
    listEl.hidden = true;
    stateEl.textContent = 'Cargando historial de cambios…';
    try {
      const response = await fetch(historyUrl, { headers: { Accept: 'application/json' } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'No se pudo cargar el historial.');
      historyItems = Array.isArray(data.items) ? data.items : [];
      renderHistory();
    } catch (error) {
      stateEl.hidden = false;
      listEl.hidden = true;
      stateEl.textContent = error.message || 'No se pudo cargar el historial.';
    } finally {
      loadingHistory = false;
      refreshBtn.disabled = false;
    }
  }

  openPipelineHistoryBtn.addEventListener('click', () => {
    pipelineHistoryDialogEl.showModal();
    void loadHistory();
  });
  refreshBtn.addEventListener('click', () => void loadHistory());
  closeBtn.addEventListener('click', () => pipelineHistoryDialogEl.close());
  pipelineHistoryDialogEl.addEventListener('click', (event) => {
    if (event.target === pipelineHistoryDialogEl) pipelineHistoryDialogEl.close();
  });
  searchInput.addEventListener('input', renderHistory);
  for (const tab of filterTabs) {
    tab.addEventListener('click', () => {
      activeFilter = tab.dataset.historyFilter;
      for (const other of filterTabs) other.setAttribute('aria-selected', String(other === tab));
      renderHistory();
    });
  }
}

const toastRegion = document.querySelector('#toasts');
const toastIconPaths = {
  default: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 16v-4', 'M12 8h.01'],
  success: ['M22 11.08V12a10 10 0 1 1-5.93-9.14', 'm9 11 3 3L22 4'],
  error: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 8v4', 'M12 16h.01'],
  warning: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z', 'M12 9v4', 'M12 17h.01'],
  close: ['M18 6 6 18', 'm6 6 12 12'],
};

function createToastSvg(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of toastIconPaths[name] || toastIconPaths.default) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function promoteToastLayer() {
  if (!toastRegion || typeof toastRegion.showPopover !== 'function') return;
  if (!toastRegion.hasAttribute('popover')) toastRegion.setAttribute('popover', 'manual');
  try {
    if (toastRegion.matches(':popover-open')) {
      if (document.querySelector('dialog[open]')) {
        toastRegion.hidePopover();
        toastRegion.showPopover();
      }
    } else {
      toastRegion.showPopover();
    }
  } catch {}
}

function dismissToast(el, onDismiss) {
  if (!el || el.dataset.closing) return;
  el.dataset.closing = '1';
  el.classList.add('out');
  if (typeof onDismiss === 'function') {
    try { onDismiss(); } catch {}
  }
  setTimeout(() => {
    el.remove();
    if (toastRegion && !toastRegion.querySelector('.toast') && typeof toastRegion.hidePopover === 'function') {
      try { if (toastRegion.matches(':popover-open')) toastRegion.hidePopover(); } catch {}
    }
  }, 260);
}

function wireToast(el, duration = 4500, onDismiss) {
  let timer = duration > 0 ? setTimeout(() => dismissToast(el), duration) : null;
  if (duration > 0) {
    el.addEventListener('pointerenter', () => {
      if (timer) clearTimeout(timer);
      timer = null;
    });
    el.addEventListener('pointerleave', () => {
      timer = setTimeout(() => dismissToast(el), Math.min(2600, duration));
    });
  }
  el.querySelector('.toast-close')?.addEventListener('click', () => {
    if (timer) clearTimeout(timer);
    dismissToast(el, onDismiss);
  });
}

window.CrmToast = {
  show({
    title,
    message,
    variant = 'default',
    duration = 4500,
    position = 'bottom-right',
    actions,
    onDismiss,
    highlightTitle = false,
  } = {}) {
    if (!toastRegion || !message) return null;
    const safeVariant = ['default', 'success', 'error', 'warning'].includes(variant) ? variant : 'default';
    toastRegion.dataset.position = position || 'bottom-right';

    const existing = [...toastRegion.querySelectorAll('.toast:not(.out)')];
    if (existing.length >= 5) dismissToast(existing[0]);

    const el = document.createElement('div');
    el.className = `toast toast--${safeVariant}`;
    el.dataset.variant = safeVariant;
    el.setAttribute('role', safeVariant === 'error' ? 'alert' : 'status');

    const main = document.createElement('div');
    main.className = 'toast-main';

    const iconWrap = document.createElement('span');
    iconWrap.className = 'toast-icon';
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.append(createToastSvg(safeVariant));

    const copy = document.createElement('div');
    copy.className = 'toast-copy';
    if (title) {
      const heading = document.createElement('h3');
      heading.className = 'toast-title' + (highlightTitle ? ' is-highlighted' : '');
      heading.textContent = title;
      copy.append(heading);
    }
    const text = document.createElement('p');
    text.className = 'toast-message';
    text.textContent = message;
    copy.append(text);
    main.append(iconWrap, copy);

    const right = document.createElement('div');
    right.className = 'toast-actions';
    if (actions?.label && typeof actions.onClick === 'function') {
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = `toast-action toast-action--${actions.variant || 'outline'}`;
      actionBtn.textContent = actions.label;
      actionBtn.addEventListener('click', () => {
        try { actions.onClick(); } finally { dismissToast(el); }
      });
      right.append(actionBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Cerrar notificación');
    closeBtn.append(createToastSvg('close'));
    right.append(closeBtn);

    el.append(main, right);
    promoteToastLayer();
    toastRegion.append(el);
    wireToast(el, duration, onDismiss);
    return el;
  },
};

window.showToast = (text, tone = 'ok', opts = {}) => {
  const variantMap = { ok: 'success', success: 'success', warn: 'warning', warning: 'warning', error: 'error', info: 'default', default: 'default' };
  const titleMap = { success: 'Listo', warning: 'Atención', error: 'Error', default: 'Aviso' };
  const variant = variantMap[tone] || 'default';
  return window.CrmToast.show({
    title: opts.title ?? titleMap[variant],
    message: text,
    variant,
    duration: opts.duration ?? 4500,
    actions: opts.actions,
    highlightTitle: opts.highlightTitle,
    onDismiss: opts.onDismiss,
  });
};
if (toastRegion) {
  const initialToasts = toastRegion.querySelectorAll('.toast');
  if (initialToasts.length) {
    promoteToastLayer();
    initialToasts.forEach((el) => wireToast(el, 4800));
  }
  const url = new URL(location.href);
  let dirty = false;
  for (const param of ['toast', 'guardado', 'ayuda']) {
    if (url.searchParams.has(param)) {
      url.searchParams.delete(param);
      dirty = true;
    }
  }
  if (dirty) history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
}
const replyForm = document.querySelector('#reply');
const statusField = replyForm?.querySelector('[name=estado]');
if (statusField) {
  const destination = replyForm.querySelector('[name=destino]');
  const toggleDestination = () => {
    destination.closest('label').hidden = statusField.value !== 'ESCALADO';
  };
  toggleDestination();
  statusField.addEventListener('change', toggleDestination);
}
document.querySelector('#quick')?.addEventListener('change', (event) => {
  const message = replyForm.querySelector('textarea');
  message.setRangeText(event.target.value, message.selectionStart, message.selectionEnd, 'end');
  event.target.selectedIndex = 0;
  event.target.dispatchEvent(new Event('px-select:sync'));
  message.focus();
  window.showToast?.('Respuesta rápida insertada.', 'info');
});
function openAlerts() {
  if (location.hash === '#avisos') {
    const panel = document.querySelector('#avisos');
    if (panel) panel.open = true;
  }
}
openAlerts();
window.addEventListener('hashchange', openAlerts);
// Progressive enhancement: the commercial dashboard remains usable without JavaScript.
const commercialDashboard = document.querySelector('[data-commercial-board]');
if (commercialDashboard) {
  const pipeline = commercialDashboard.querySelector('#pipeline');
  const pipelineTools = pipeline?.querySelector('[data-commercial-pipeline-tools]');
  if (pipelineTools) {
    pipelineTools.hidden = false;
    const search = pipelineTools.querySelector('[data-pipeline-search]');
    const probability = pipelineTools.querySelector('[data-pipeline-probability]');
    const count = pipelineTools.querySelector('[data-pipeline-count]');
    const rows = [...pipeline.querySelectorAll('[data-commercial-row]')];
    const normalize = (text) => text.toLocaleLowerCase('es-CO').normalize('NFD').replace(/\p{M}/gu, '');
    function filterPipeline() {
      const query = normalize(search.value.trim());
      let shown = 0;
      for (const row of rows) {
        row.hidden = !normalize(row.textContent).includes(query) ||
          (probability.value !== '' && row.dataset.probability !== probability.value);
        if (!row.hidden) shown++;
      }
      count.textContent = shown ? `${shown} de ${rows.length} oportunidades · total general al pie` : 'Sin coincidencias. Ajusta la búsqueda o la probabilidad.';
    }
    search.addEventListener('input', filterPipeline);
    probability.addEventListener('change', filterPipeline);
    filterPipeline();
  }

  const viewSwitch = commercialDashboard.querySelector('[data-commercial-stage-switch]');
  const stageChart = document.querySelector('#stage-chart');
  const stageTable = document.querySelector('#stage-table');
  if (viewSwitch && stageChart && stageTable) {
    viewSwitch.hidden = false;
    stageTable.hidden = true;
    viewSwitch.addEventListener('click', (event) => {
      const button = event.target.closest('[data-stage-view]');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      const showChart = button.dataset.stageView === 'chart';
      stageChart.hidden = !showChart;
      stageTable.hidden = showChart;
      viewSwitch.querySelectorAll('button').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
      if (!reduced.matches && event.detail > 0) {
        (showChart ? stageChart : stageTable).animate([{ opacity: .4 }, { opacity: 1 }], { duration: 180, easing: 'ease' });
      }
    });
  }

  const sectionLinks = [...commercialDashboard.querySelectorAll('[data-commercial-sections] a')];
  if ('IntersectionObserver' in window) {
    const sectionObserver = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      for (const link of sectionLinks) {
        if (link.hash === '#' + visible[0].target.id) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    }, { rootMargin: '-80px 0px -55% 0px', threshold: 0 });
    for (const link of sectionLinks) {
      const section = document.getElementById(link.hash.slice(1));
      if (section) sectionObserver.observe(section);
    }
  }

  const priorityControls = commercialDashboard.querySelector('[data-commercial-priority-controls]');
  if (priorityControls) {
    priorityControls.hidden = false;
    priorityControls.addEventListener('click', (event) => {
      const button = event.target.closest('[data-priority]');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      for (const control of priorityControls.querySelectorAll('button')) {
        const selected = control === button;
        control.setAttribute('aria-pressed', String(selected));
        document.getElementById(control.getAttribute('aria-controls')).hidden = !selected;
      }
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      commercialDashboard.querySelector('[data-priority-announcement]').textContent =
        button.textContent.trim() + ': ' + panel.querySelector('[data-priority-caption]').textContent;
      if (!reduced.matches && event.detail > 0) panel.animate([{ opacity: .5 }, { opacity: 1 }], { duration: 160, easing: 'ease' });
    });
  }
}

const filterDisclosure = document.querySelector('.accounts-filter, .co-filter-dropdown');
if (filterDisclosure) {
  document.addEventListener('click', (event) => {
    if (filterDisclosure.open && !filterDisclosure.contains(event.target)) filterDisclosure.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (!event.defaultPrevented && event.key === 'Escape' && filterDisclosure.open && filterDisclosure.contains(document.activeElement)) {
      filterDisclosure.open = false;
      filterDisclosure.querySelector('summary').focus();
    }
  });
}

const deleteAccountsButton = document.querySelector('[data-accounts-delete]');
if (deleteAccountsButton) {
  const table = document.querySelector('.accounts-table');
  const inputs = [...table.querySelectorAll('[data-select-account]')];
  const selectAll = table.querySelector('[data-select-all-accounts]');
  function updateSelection() {
    const total = inputs.filter((input) => input.checked).length;
    selectAll.checked = total === inputs.length;
    selectAll.indeterminate = total > 0 && total < inputs.length;
    deleteAccountsButton.hidden = total === 0;
    deleteAccountsButton.dataset.confirm = total === 1
      ? '¿Borrar la cuenta seleccionada? Esta acción es permanente.'
      : '¿Borrar las ' + total + ' cuentas seleccionadas? Esta acción es permanente.';
    for (const input of inputs) input.closest('tr').classList.toggle('is-selected', input.checked);
  }

  table.addEventListener('change', (event) => {
    if (event.target === selectAll) {
      for (const input of inputs) input.checked = selectAll.checked;
    }
    updateSelection();
  });
  window.addEventListener('pageshow', updateSelection);
  updateSelection();
}
const checkboxMotion = matchMedia('(prefers-reduced-motion: reduce)');
const checkboxPops = new WeakMap();

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.target.matches?.('.task-checkbox > input:enabled')) return;
  event.preventDefault();
  if (!event.repeat) event.target.click();
});

document.addEventListener('change', (event) => {
  const input = event.target;
  if (!event.isTrusted || !input.matches?.('.task-checkbox > input[type="checkbox"]')) return;
  const box = input.nextElementSibling;
  checkboxPops.get(box)?.cancel();
  box.querySelector('.task-checkbox-confetti')?.remove();
  if (!input.checked || input.indeterminate || checkboxMotion.matches || !box.animate) return;

  checkboxPops.set(box, box.animate([
    { transform: 'scale(1)', offset: 0 },
    { transform: 'scale(.9)', offset: .3 },
    { transform: 'scale(1.05)', offset: .7 },
    { transform: 'scale(1)', offset: 1 },
  ], { duration: 400, easing: 'ease-out' }));

  const burst = document.createElement('span');
  burst.className = 'task-checkbox-confetti';
  box.append(burst);
  for (let index = 0; index < 6; index++) {
    const dot = document.createElement('span');
    burst.append(dot);
    const angle = index * Math.PI / 3 - Math.PI / 2;
    const radius = index % 2 ? 25 : 32;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    dot.animate([
      { transform: 'translate(0, 0) scale(0)', opacity: 1 },
      { transform: 'translate(' + x * .6 + 'px,' + y * .6 + 'px) scale(1)', opacity: 1, offset: .5 },
      { transform: 'translate(' + x + 'px,' + y + 'px) scale(.3)', opacity: 0 },
    ], { duration: 500, easing: 'ease-out' });
  }
  setTimeout(() => burst.remove(), 500);
});
