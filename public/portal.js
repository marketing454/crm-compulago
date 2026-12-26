const sidebar = document.querySelector('#menu');
const workspace = document.querySelector('.workspace');
const desktop = matchMedia('(min-width:981px)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const pjaxCache = new Map();
const PJAX_TTL = 20000;
const PJAX_MAX_CACHE = 10;
const PJAX_EXCLUDED_PREFIXES = ['/login', '/logout', '/registro', '/olvide-clave', '/restablecer-clave', '/contacto', '/reporte-de-cuenta', '/public/', '/assets/', '/api/'];
let pjaxPrefetchAbort = null;
let pjaxNavAbort = null;
let pjaxCloseMobileSidebar = () => {};
let pjaxCloseFinder = () => {};
let pjaxLastPathSearch = location.pathname + location.search;

function invalidatePjaxCache() {
  pjaxCache.clear();
  if (pjaxPrefetchAbort) {
    pjaxPrefetchAbort.abort();
    pjaxPrefetchAbort = null;
  }
}

function isPjaxUrl(urlObj) {
  if (!urlObj || urlObj.origin !== location.origin) return false;
  const p = urlObj.pathname;
  if (PJAX_EXCLUDED_PREFIXES.some((prefix) => p === prefix || p.startsWith(prefix + '/') || (prefix.endsWith('/') && p.startsWith(prefix)))) {
    return false;
  }
  if (p.endsWith('.ics') || p.includes('/exportar')) return false;
  return true;
}

function navigateOrAssign(url, options = {}) {
  if (typeof window.CrmNavigate === 'function') {
    void window.CrmNavigate(url, options);
  } else {
    location.assign(url);
  }
}

if (sidebar && workspace) {
  const fold = document.querySelector('#fold');
  const finder = document.querySelector('#finder');
  const term = finder.querySelector('input');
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
  pjaxCloseFinder = () => {
    if (finder.open) finder.close();
  };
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
    const toggleBtn = workspace.querySelector('#toggle');
    document.body.classList.toggle('open', value);
    toggleBtn?.setAttribute('aria-expanded', String(value));
    workspace.inert = value;
    sidebar.inert = !desktop.matches && !value;
    if (value) {
      requestAnimationFrame(() => {
        if (document.body.classList.contains('open')) {
          (sidebar.querySelector('[aria-current]') ?? sidebar.querySelector('.crm-nav-link'))?.focus();
        }
      });
    } else if (returnFocus) {
      toggleBtn?.focus();
    }
  }
  pjaxCloseMobileSidebar = () => {
    if (document.body.classList.contains('open')) setOpen(false, false);
  };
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
    (value ? workspace.querySelector('#unfold') : fold)?.focus();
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
  workspace.addEventListener('click', (event) => {
    if (event.target.closest('#unfold')) {
      togglePanel(event);
    } else if (event.target.closest('#toggle')) {
      setOpen(true);
    } else if (event.target.closest('#launch')) {
      searchModules();
    }
  });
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

let pageAbort = null;
let pageCleanups = [];

function teardownPage() {
  if (pageAbort) {
    pageAbort.abort();
    pageAbort = null;
  }
  for (const fn of pageCleanups) {
    try { fn(); } catch {}
  }
  pageCleanups = [];
}

function connectPipelineFilters(board, signal) {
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
  const groupToggle = forecast ? page.querySelector('[data-forecast-group-toggle]') : null;
  let grouped = forecast && localStorage.getItem('crm-forecast-grouped') !== '0';
  const currency = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  const normalize = (text) => text.toLocaleLowerCase('es-CO').normalize('NFD').replace(/\p{M}/gu, '');

  function groupSvg(paths, size = 14) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  function syncGroupButton() {
    if (!groupToggle) return;
    groupToggle.classList.toggle('is-active', grouped);
    groupToggle.setAttribute('aria-pressed', String(grouped));
    const tip = grouped ? 'Agrupado por cuenta (clic para vista individual)' : 'Agrupar oportunidades por cuenta';
    groupToggle.dataset.pipelineTip = tip;
    groupToggle.setAttribute('aria-label', tip);
  }

  function syncForecastGroups() {
    if (!forecast) return;
    for (const stage of stages) {
      const stageList = stage.querySelector('[data-stage-cards]');
      if (!stageList) continue;
      const cards = [...stageList.querySelectorAll('[data-account-card]')];
      for (const card of cards) {
        card.classList.remove('is-grouped-item', 'has-mixed-owners');
      }
      if (!grouped) {
        stageList.replaceChildren(...cards);
        continue;
      }

      const visibleBuckets = new Map();
      const order = [];
      const hiddenCards = [];
      for (const card of cards) {
        if (card.hidden) {
          hiddenCards.push(card);
          continue;
        }
        const gKey = card.dataset.accountGroup || ('r:' + card.dataset.recordId);
        if (!visibleBuckets.has(gKey)) {
          visibleBuckets.set(gKey, []);
          order.push(gKey);
        }
        visibleBuckets.get(gKey).push(card);
      }

      const fragment = document.createDocumentFragment();
      for (const gKey of order) {
        const bucket = visibleBuckets.get(gKey);
        if (bucket.length < 2) {
          fragment.append(bucket[0]);
          continue;
        }
        const first = bucket[0];
        const groupLi = document.createElement('li');
        groupLi.className = 'pipeline-group-card';
        groupLi.dataset.pipelineGroup = gKey;

        const head = document.createElement('div');
        head.className = 'pipeline-group-head';

        const avatar = document.createElement('span');
        avatar.className = 'pipeline-avatar';
        avatar.setAttribute('aria-hidden', 'true');
        avatar.textContent = first.dataset.accountInitials || 'EM';

        const identity = document.createElement('div');
        identity.className = 'pipeline-group-identity';

        const nameRow = document.createElement('div');
        nameRow.className = 'pipeline-group-name-row';
        const titleEl = document.createElement('strong');
        titleEl.textContent = first.dataset.accountTitle || 'Cuenta';
        titleEl.title = first.dataset.accountTitle || '';
        const countPill = document.createElement('span');
        countPill.className = 'pipeline-group-count';
        countPill.textContent = `${bucket.length} OPT`;
        nameRow.append(titleEl, countPill);

        const creators = [...new Set(bucket.map((c) => (c.dataset.accountCreator || '').trim()).filter(Boolean))];
        const mixedOwners = creators.length > 1;
        const metaRow = document.createElement('div');
        metaRow.className = 'pipeline-group-meta';
        const ownerSpan = document.createElement('span');
        ownerSpan.className = 'pipeline-group-owner';
        ownerSpan.title = mixedOwners ? creators.join(' · ') : (creators[0] || 'Sin asignar');
        ownerSpan.append(
          groupSvg(['M18 20a6 6 0 0 0-12 0', 'M12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'], 12),
          document.createTextNode(mixedOwners ? `${creators.length} ejecutivos` : (creators[0] || 'Sin asignar')),
        );
        metaRow.append(ownerSpan);
        identity.append(nameRow, metaRow);
        head.append(avatar, identity);

        const totalAmount = bucket.reduce((sum, c) => sum + Number(c.dataset.amount || 0), 0);
        const allSolutions = [...new Set(
          bucket.flatMap((c) => String(c.dataset.accountSolutions || '').split(',').map((s) => s.trim()).filter(Boolean)),
        )];
        const summaryRow = document.createElement('div');
        summaryRow.className = 'pipeline-group-summary';
        const solWrap = document.createElement('div');
        const solLabel = document.createElement('span');
        solLabel.textContent = 'Soluciones';
        const solVal = document.createElement('strong');
        solVal.textContent = allSolutions.length ? allSolutions.join(', ') : '—';
        solVal.title = solVal.textContent;
        solWrap.append(solLabel, solVal);

        const valWrap = document.createElement('div');
        valWrap.className = 'pipeline-group-total';
        const valLabel = document.createElement('span');
        valLabel.textContent = 'Total en etapa';
        const valNum = document.createElement('strong');
        valNum.textContent = '$' + currency.format(totalAmount);
        valWrap.append(valLabel, valNum);
        summaryRow.append(solWrap, valWrap);

        const itemsUl = document.createElement('ul');
        itemsUl.className = 'pipeline-group-items';
        for (const card of bucket) {
          card.classList.add('is-grouped-item');
          if (mixedOwners) card.classList.add('has-mixed-owners');
          itemsUl.append(card);
        }

        const foot = document.createElement('div');
        foot.className = 'pipeline-group-foot';
        if (first.dataset.accountHref) {
          const acctLink = document.createElement('a');
          acctLink.className = 'pipeline-action';
          acctLink.href = first.dataset.accountHref;
          acctLink.title = 'Ver cuenta';
          acctLink.setAttribute('aria-label', 'Ver cuenta');
          acctLink.append(groupSvg(['M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18', 'M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2', 'M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2', 'M10 6h4', 'M10 10h4', 'M10 14h4', 'M10 18h4'], 15));
          foot.append(acctLink);
        }
        const nitSpan = document.createElement('span');
        nitSpan.className = 'pipeline-card-nit';
        nitSpan.textContent = first.dataset.boardNit || 'Sin NIT';
        nitSpan.title = first.dataset.boardNit ? 'ID / NIT ' + first.dataset.boardNit : 'Sin NIT';
        foot.append(nitSpan);

        groupLi.append(head, summaryRow, itemsUl, foot);
        fragment.append(groupLi);
      }
      for (const card of hiddenCards) fragment.append(card);
      stageList.replaceChildren(fragment);
    }
  }

  groupToggle?.addEventListener('click', () => {
    grouped = !grouped;
    try { localStorage.setItem('crm-forecast-grouped', grouped ? '1' : '0'); } catch {}
    syncGroupButton();
    syncForecastGroups();
  });
  syncGroupButton();

  function refresh() {
    const query = search.value.trim();
    const name = normalize(query);
    const nit = /^[\d.\s-]+$/.test(query) ? query.replace(/\D/g, '') : '';
    let count = 0;
    for (const stage of stages) {
      const cards = [...stage.querySelectorAll('[data-account-card]')];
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
    syncForecastGroups();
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
  }, { signal });
  page.addEventListener('keydown', (event) => {
    const popover = event.target.closest('details[open][data-pipeline-popover]');
    if (event.key !== 'Escape' || !popover) return;
    popover.open = false;
    popover.querySelector('summary').focus();
  });
  refresh();
  return refresh;
}

function mountPipelineBoard(signal, onCleanup) {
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
  onCleanup(() => resize.disconnect());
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
  window.addEventListener('blur', endPipelinePan, { signal });
}

const refreshPipeline = pipelineScroll ? connectPipelineFilters(pipelineScroll, signal) : null;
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
        {
          dialog: document.querySelector('#opportunity-loss-dialog'),
          fields: ['motivo_perdida'],
          code: 'MOTIVO_PERDIDA_REQUERIDO',
          payloadKey: 'loss',
          matches: (source, destination) => source !== 'PERDIDA' && destination === 'PERDIDA',
        },
      ]
    : [
        {
          dialog: document.querySelector('#account-opening'),
          fields: ['contacto_nombre', 'contacto_telefono', 'contacto_correo', 'contacto_cargo'],
          code: 'APERTURA_CONTACTO_REQUERIDO',
          payloadKey: 'contact',
          matches: (source, destination) => source === 'NUEVO' && (destination === 'APERTURA' || destination === 'REACTIVACIÓN'),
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
    const lossField = form.elements.namedItem('motivo_perdida');
    const lossValid = !lossField || lossField.value.trim().length >= 5;
    saveBtn.disabled = savingDetails || !form.matches(':valid') || !lossValid;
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
    for (const presetBtn of form.querySelectorAll('[data-loss-preset]')) {
      presetBtn.addEventListener('click', () => {
        const area = form.elements.namedItem('motivo_perdida');
        if (!area) return;
        const prefix = presetBtn.dataset.lossPreset + ': ';
        const current = area.value.trim();
        area.value = current && !current.startsWith(prefix) ? prefix + current : prefix;
        area.focus();
        area.setSelectionRange(area.value.length, area.value.length);
        syncDetailsForm(config);
      });
    }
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
      if (result.loss?.motivo_perdida) {
        const field = card.querySelector('[data-card-field="loss-reason"]');
        if (field) {
          field.textContent = field.title = result.loss.motivo_perdida;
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
      invalidatePjaxCache();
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
        const targetList = sourceList.isConnected ? sourceList : source.querySelector('[data-stage-cards]');
        targetList.insertBefore(card, next?.parentElement === targetList ? next : null);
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
    drag.preview.classList.remove('is-grouped-item', 'has-mixed-owners');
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
  window.addEventListener('blur', () => finishDrag(false), { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag) finishDrag(false);
  }, { signal });
  onCleanup(() => finishDrag(false));
}
const pipelineEditor = document.querySelector('#quick-account-edit');
if (editableBoard && pipelineEditor) connectPipelineEditor(editableBoard, pipelineEditor, refreshPipeline);
if (pipelineScroll) {
  const tooltip = document.createElement('span');
  tooltip.className = 'pipeline-tooltip';
  tooltip.setAttribute('aria-hidden', 'true');
  tooltip.hidden = true;
  document.body.append(tooltip);
  const hide = () => { tooltip.hidden = true; };
  onCleanup(() => tooltip.remove());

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
  document.addEventListener('scroll', hide, { capture: true, passive: true, signal });
  window.addEventListener('resize', hide, { signal });
}
return { editableBoard, refreshPipeline };
}
function splitAccountDocumentInput(taxId, digit) {
  const pasted = /^([\d. ]+)[-‐‑‒–—](\d)$/.exec(taxId.value.trim());
  if (!pasted) return;
  taxId.value = pasted[1].replace(/[. ]/g, '');
  digit.value = pasted[2];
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

  function flashField(field) {
    if (!field) return;
    field.classList.remove('is-autofilled');
    void field.offsetWidth;
    field.classList.add('is-autofilled');
    setTimeout(() => field.classList.remove('is-autofilled'), 1400);
  }

  function getPreviewDialog() {
    let dialog = document.querySelector('#nit-preview-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'nit-preview-dialog';
      dialog.className = 'nit-preview-dialog';
      dialog.setAttribute('aria-labelledby', 'nit-preview-dialog-title');
      document.body.append(dialog);
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
    }
    return dialog;
  }

  function renderPreviewCard(found) {
    const isRues = found.kind === 'rues';
    const company = found.company || null;
    const data = found.data || {};
    const dv = found.document?.verificationDigit || found.calculatedDv || '';
    const nitDisplay = (found.document?.key || taxId.value.trim()) + (dv ? '-' + dv : '');
    const sourceLabel = isRues
      ? (found.internalKind ? 'RUES · Confecámaras + CRM' : 'RUES · Confecámaras')
      : found.kind === 'opportunity' ? 'Oportunidad CRM' : 'Contacto comercial';

    const dialog = getPreviewDialog();
    result.replaceChildren();

    const box = document.createElement('div');
    box.className = 'nit-preview-box';
    box.setAttribute('data-nit-preview', '');

    const dialogHead = document.createElement('div');
    dialogHead.className = 'nit-preview-dialog-head';
    const dialogTitle = document.createElement('h2');
    dialogTitle.id = 'nit-preview-dialog-title';
    dialogTitle.textContent = 'Empresa encontrada';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.setAttribute('aria-label', 'Cerrar');
    closeBtn.append(createToastSvg('close'));
    closeBtn.addEventListener('click', () => {
      dialog.close();
      button.focus();
    });
    dialogHead.append(dialogTitle, closeBtn);

    const body = document.createElement('div');
    body.className = 'nit-preview-dialog-body';

    const summary = document.createElement('div');
    summary.className = 'nit-preview-summary';

    const head = document.createElement('div');
    head.className = 'nit-preview-head';

    const badges = document.createElement('div');
    badges.className = 'nit-preview-badges';
    const srcBadge = document.createElement('span');
    srcBadge.className = 'nit-preview-source';
    srcBadge.textContent = sourceLabel;
    badges.append(srcBadge);

    if (company?.estadoMatricula) {
      const stBadge = document.createElement('span');
      const isActive = company.estadoMatricula.includes('ACTIV');
      stBadge.className = 'nit-preview-status ' + (isActive ? 'is-active' : 'is-inactive');
      stBadge.textContent = 'Matrícula ' + company.estadoMatricula;
      badges.append(stBadge);
    }

    const nitTag = document.createElement('span');
    nitTag.className = 'nit-preview-nit';
    nitTag.textContent = 'NIT ' + nitDisplay;
    head.append(badges, nitTag);

    const nameEl = document.createElement('strong');
    nameEl.className = 'nit-preview-name';
    nameEl.textContent = data.nombre || company?.razonSocial || 'Sin razón social';
    summary.append(head, nameEl);

    const details = document.createElement('dl');
    details.className = 'nit-preview-grid';
    const items = [
      [isRues && !found.internalKind ? 'Representante legal' : 'Contacto', data.contacto],
      ['Teléfono', data.telefono],
      ['Correo', data.correo],
      ['Cámara de comercio', company?.camaraComercio],
      ['Organización', company?.organizacionJuridica],
      ['CIIU / Renovación', [company?.ciiuPrincipal ? 'CIIU ' + company.ciiuPrincipal : '', company?.ultimoAnoRenovado ? 'Renovado ' + company.ultimoAnoRenovado : ''].filter(Boolean).join(' · ')],
    ].filter(([, v]) => Boolean(v));
    for (const [label, val] of items) {
      const wrap = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = String(val);
      wrap.append(dt, dd);
      details.append(wrap);
    }

    const hint = document.createElement('p');
    hint.className = 'nit-preview-hint';
    hint.textContent = 'Pulsa aceptar para llenar automáticamente el DV, la razón social y el contacto principal. Todos los campos seguirán siendo editables.';

    body.append(summary);
    if (items.length) body.append(details);
    body.append(hint);

    const actions = document.createElement('div');
    actions.className = 'nit-preview-actions';

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'btn secondary nit-preview-dismiss';
    dismissBtn.setAttribute('data-nit-dismiss', '');
    dismissBtn.textContent = 'Descartar';

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'nit-preview-accept';
    acceptBtn.setAttribute('data-nit-accept', '');
    acceptBtn.textContent = 'Aceptar y llenar campos';

    acceptBtn.addEventListener('click', () => {
      if (dv && /^\d$/.test(dv)) {
        digit.value = dv;
        lastAutofill.set(digit, dv);
        flashField(digit);
      }
      const fieldMap = {
        nombre_empresa: data.nombre || company?.razonSocial || '',
        contacto_nombre: data.contacto || '',
        contacto_telefono: data.telefono || '',
        contacto_correo: data.correo || '',
      };
      for (const [name, value] of Object.entries(fieldMap)) {
        const field = form.elements.namedItem(name);
        if (!field || !value) continue;
        field.value = value;
        lastAutofill.set(field, value);
        flashField(field);
      }

      dialog.close();

      const applied = document.createElement('span');
      applied.className = 'nit-preview-applied';
      applied.textContent = `Datos aplicados desde ${sourceLabel} (editables).`;
      result.replaceChildren(applied);

      window.CrmToast?.show({
        title: 'Datos cargados',
        message: `${data.nombre || 'Empresa'} cargada desde ${sourceLabel}. Puedes editar cualquier campo.`,
        variant: 'success',
        duration: 4500,
      });

      const phoneField = form.elements.namedItem('contacto_telefono');
      const nameField = form.elements.namedItem('nombre_empresa');
      if (phoneField && !phoneField.value.trim()) {
        phoneField.focus({ preventScroll: true });
      } else if (nameField) {
        nameField.focus({ preventScroll: true });
      }
    });

    dismissBtn.addEventListener('click', () => {
      dialog.close();
      button.focus();
    });

    actions.append(dismissBtn, acceptBtn);
    box.append(dialogHead, body, actions);
    dialog.replaceChildren(box);
    if (!dialog.open) dialog.showModal();
    acceptBtn.focus({ preventScroll: true });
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
    result.textContent = 'Consultando CRM y registro oficial RUES / DIAN…';
    try {
      const response = await fetch('/portal/clientes/consultar-documento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tax_id: taxId.value,
          tax_id_dv: digit.value,
          id: form.elements.namedItem('id')?.value || '',
          csrf: form.elements.namedItem('csrf').value,
        }),
        signal: current.signal,
      });
      if (request !== current) return;
      if (!response.ok && ![400, 409].includes(response.status)) throw new Error('No se pudo consultar el documento.');
      const found = await response.json();
      if (request !== current) return;

      if (found.kind === 'restricted') {
        taxId.setCustomValidity(found.message);
        result.textContent = found.message;
      } else if (found.kind === 'account' && Number(found.id) === Number(form.elements.namedItem('id')?.value)) {
        result.textContent = 'Este ID / NIT pertenece a esta cuenta.';
      } else if (found.kind === 'account') {
        if (!digit.value && /^\d$/.test(found.document?.verificationDigit ?? '')) {
          digit.value = found.document.verificationDigit;
          lastAutofill.set(digit, digit.value);
        }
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
      } else if (found.kind === 'rues' || found.kind === 'opportunity' || found.kind === 'lead') {
        renderPreviewCard(found);
      } else {
        const msg = found.message ?? 'No hay datos previos para este documento. Completa la cuenta manualmente.';
        if (/^\d$/.test(found.calculatedDv ?? '') && digit.value !== found.calculatedDv) {
          const dvBtn = document.createElement('button');
          dvBtn.type = 'button';
          dvBtn.className = 'btn secondary nit-dv-btn';
          dvBtn.setAttribute('data-nit-apply-dv', found.calculatedDv);
          dvBtn.textContent = 'Usar DV DIAN: ' + found.calculatedDv;
          dvBtn.addEventListener('click', () => {
            digit.value = found.calculatedDv;
            lastAutofill.set(digit, found.calculatedDv);
            flashField(digit);
            result.textContent = 'DV DIAN ' + found.calculatedDv + ' aplicado. Completa los demás campos.';
          });
          result.replaceChildren(msg, dvBtn);
        } else {
          result.textContent = msg;
        }
      }
    } catch {
      if (request === current) result.textContent = 'No se pudo consultar el documento. Intenta de nuevo.';
    } finally {
      if (request === current) button.disabled = false;
    }
  });
}

function connectPipelineEditor(board, dialog, refreshPipeline) {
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
    if (!['APERTURA', 'REACTIVACIÓN'].includes(form.elements.tipo_cuenta.value)) toggleRole(false);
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
      refreshPipeline?.();
      invalidatePjaxCache();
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
      invalidatePjaxCache();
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
              onClick: () => navigateOrAssign(path, { bypassCache: true }),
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

function connectOpportunityAccount(picker, signal) {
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
  }, { signal });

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

function mountFormsAndCharts(signal, onCleanup) {
for (const taxId of document.querySelectorAll('.account-document-row-edit input[name="tax_id"]')) {
  const digit = taxId.form.elements.tax_id_dv;
  taxId.addEventListener('input', () => splitAccountDocumentInput(taxId, digit));
}
const standardAccountDocument = document.querySelector('main > form [data-account-document]');
if (standardAccountDocument) connectAccountDocument(standardAccountDocument);
const opportunityAccount = document.querySelector('[data-opportunity-account]');
if (opportunityAccount) connectOpportunityAccount(opportunityAccount, signal);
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
      invalidatePjaxCache();
      if (result.pendingAssignment) {
        if (result.path) {
          navigateOrAssign(result.path + '?toast=b2b_pendiente', { bypassCache: true });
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
      navigateOrAssign(nextUrl.pathname + nextUrl.search, { replace: true, bypassCache: true });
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
    onCreated: () => {
      invalidatePjaxCache();
      navigateOrAssign('/app/cuentas/estado?toast=cuenta_creada', { bypassCache: true });
    },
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
  const renderDonuts = () => {
    if (signal.aborted || typeof window.Chart !== 'function') return;
    window.Chart.defaults.font.family = 'DM Sans, sans-serif';
    const anim = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? false
      : { duration: 280, easing: 'easeOutQuart' };
    const instances = [];
    for (const canvas of canvases) {
      if (!canvas.isConnected) continue;
      instances.push(new window.Chart(canvas, {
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
      }));
    }
    onCleanup(() => {
      for (const chart of instances) chart.destroy();
    });
  };
  if (typeof window.Chart === 'function') {
    renderDonuts();
  } else {
    let script = document.querySelector('script[src="/assets/chart.js"]');
    if (!script) {
      script = document.createElement('script');
      script.src = '/assets/chart.js';
      document.head.append(script);
    }
    script.addEventListener('load', renderDonuts, { once: true, signal });
  }
}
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

function mountPipelineHistory(editableBoard, refreshPipeline) {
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
      invalidatePjaxCache();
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
function cleanToastQueryParams(rawUrl = location.href) {
  const url = new URL(rawUrl, location.origin);
  let dirty = false;
  for (const param of ['toast', 'guardado', 'ayuda']) {
    if (url.searchParams.has(param)) {
      url.searchParams.delete(param);
      dirty = true;
    }
  }
  return { url, dirty };
}
if (toastRegion) {
  const initialToasts = toastRegion.querySelectorAll('.toast');
  if (initialToasts.length) {
    promoteToastLayer();
    initialToasts.forEach((el) => wireToast(el, 4800));
  }
  const { url, dirty } = cleanToastQueryParams();
  if (dirty) history.replaceState(history.state, '', url.pathname + (url.search ? url.search : '') + url.hash);
}
function openAlerts() {
  if (location.hash === '#avisos') {
    const panel = document.querySelector('#avisos');
    if (panel) panel.open = true;
  }
}
window.addEventListener('hashchange', openAlerts);

function mountPortalWidgets(signal, onCleanup) {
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
openAlerts();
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
    onCleanup(() => sectionObserver.disconnect());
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
  }, { signal });
  document.addEventListener('keydown', (event) => {
    if (!event.defaultPrevented && event.key === 'Escape' && filterDisclosure.open && filterDisclosure.contains(document.activeElement)) {
      filterDisclosure.open = false;
      filterDisclosure.querySelector('summary').focus();
    }
  }, { signal });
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
  window.addEventListener('pageshow', updateSelection, { signal });
  updateSelection();
}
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

function connectActivityModal(signal, options = {}) {
  const modal = document.querySelector('#activity-modal');
  const modalForm = modal?.querySelector('form');
  if (!modal || !modalForm) return null;

  const modalTitle = modal.querySelector('[data-activity-modal-title]');
  const modalError = modal.querySelector('[data-activity-error]');
  const modalSubmit = modal.querySelector('[data-activity-submit]');
  const resultWrap = modal.querySelector('[data-activity-result-wrap]');
  const accountSelect = modalForm.querySelector('[data-cal-account-select]');
  const oppSelect = modalForm.querySelector('[data-cal-opp-select]');
  const allOppOptions = oppSelect ? [...oppSelect.options].map((opt) => ({
    value: opt.value,
    label: opt.textContent,
    account: opt.dataset.account || '0',
  })) : [];
  let savingActivity = false;

  const todayIso = () => options.getDefaultDate?.() ||
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  function syncOpportunityChoices(preserveValue) {
    if (!oppSelect || !accountSelect) return;
    const acctId = accountSelect.value;
    const current = preserveValue ?? oppSelect.value;
    const kept = allOppOptions.filter((opt) => !opt.value || !acctId || opt.account === acctId || opt.value === current);
    oppSelect.replaceChildren(...kept.map((opt) => {
      const option = new Option(opt.label, opt.value);
      if (opt.account) option.dataset.account = opt.account;
      return option;
    }));
    oppSelect.value = kept.some((opt) => opt.value === current) ? current : '';
    oppSelect.dispatchEvent(new Event('px-select:sync'));
  }

  accountSelect?.addEventListener('change', () => syncOpportunityChoices());
  oppSelect?.addEventListener('change', () => {
    const chosen = oppSelect.selectedOptions[0];
    const acct = chosen?.dataset?.account;
    if (acct && acct !== '0' && accountSelect && !accountSelect.value) {
      accountSelect.value = acct;
      accountSelect.dispatchEvent(new Event('px-select:sync'));
    }
  });

  const activityTypeFields = {
    REUNION: {
      titleLabel: 'Asunto de la reunión',
      titlePlaceholder: 'Ej. Presentación de propuesta técnica',
      dateLabel: 'Fecha',
      startLabel: 'Hora inicio',
      showEndTime: true,
      showLocation: true,
      locationLabel: 'Enlace o sala',
      locationHint: 'Meet, Teams, Zoom o sala',
      locationPlaceholder: 'https://meet.google.com/... o Sala de juntas',
      locationType: 'text',
      notesLabel: 'Agenda y asistentes',
      notesPlaceholder: 'Temas a tratar, asistentes o enlace de presentación…',
      resultLabel: 'Acuerdos de la reunión',
      resultPlaceholder: '¿Qué se aprobó y cuáles son los compromisos?',
      submitLabel: 'Agendar reunión',
      savedTitle: 'Reunión agendada',
    },
    LLAMADA: {
      titleLabel: 'Motivo de la llamada',
      titlePlaceholder: 'Ej. Validar presupuesto con compras',
      dateLabel: 'Fecha',
      startLabel: 'Hora de llamada',
      showEndTime: false,
      showLocation: true,
      locationLabel: 'Teléfono o canal',
      locationHint: 'Celular, extensión o WhatsApp',
      locationPlaceholder: 'Ej. +57 300 123 4567 o WhatsApp',
      locationType: 'tel',
      notesLabel: 'Guion o puntos clave',
      notesPlaceholder: 'Preguntas clave, contacto a llamar o contexto…',
      resultLabel: 'Resultado de la llamada',
      resultPlaceholder: '¿Contestó? ¿Qué se acordó o cuándo volver a llamar?',
      submitLabel: 'Programar llamada',
      savedTitle: 'Llamada programada',
    },
    SEGUIMIENTO: {
      titleLabel: 'Seguimiento a realizar',
      titlePlaceholder: 'Ej. Confirmar aprobación de cotización',
      dateLabel: 'Fecha de seguimiento',
      startLabel: 'Hora recordatorio',
      showEndTime: false,
      showLocation: true,
      locationLabel: 'Canal de seguimiento',
      locationHint: 'Correo, WhatsApp o llamada',
      locationPlaceholder: 'Ej. Correo electrónico, WhatsApp o portal',
      locationType: 'text',
      notesLabel: 'Contexto del seguimiento',
      notesPlaceholder: 'Último avance, cotización enviada o pendiente del cliente…',
      resultLabel: 'Avance / próximo paso',
      resultPlaceholder: '¿Qué respondió el cliente y cuál es el siguiente hito?',
      submitLabel: 'Guardar seguimiento',
      savedTitle: 'Seguimiento agendado',
    },
    VISITA: {
      titleLabel: 'Motivo de la visita',
      titlePlaceholder: 'Ej. Levantamiento técnico en sede cliente',
      dateLabel: 'Fecha de visita',
      startLabel: 'Hora inicio',
      showEndTime: true,
      showLocation: true,
      locationLabel: 'Dirección o sede',
      locationHint: 'Dirección, ciudad o punto de encuentro',
      locationPlaceholder: 'Ej. Cra 15 # 93-47, Oficina 402 · Bogotá',
      locationType: 'text',
      notesLabel: 'Objetivo y preparación',
      notesPlaceholder: 'Persona que recibe, equipos a llevar o requisitos de ingreso…',
      resultLabel: 'Resumen de la visita',
      resultPlaceholder: 'Hallazgos en sitio, necesidades detectadas y próximos pasos…',
      submitLabel: 'Agendar visita',
      savedTitle: 'Visita agendada',
    },
    TAREA: {
      titleLabel: 'Descripción de la tarea',
      titlePlaceholder: 'Ej. Enviar cotización formal de servidores',
      dateLabel: 'Fecha límite',
      startLabel: 'Hora límite',
      showEndTime: false,
      showLocation: false,
      locationLabel: 'Referencia',
      locationHint: 'Enlace o documento',
      locationPlaceholder: 'Ej. Enlace a documento o carpeta',
      locationType: 'text',
      notesLabel: 'Detalle o checklist',
      notesPlaceholder: 'Pasos a ejecutar, entregables o referencias…',
      resultLabel: 'Entregable / cierre',
      resultPlaceholder: '¿Qué se entregó o completó?',
      submitLabel: 'Crear tarea',
      savedTitle: 'Tarea creada',
    },
  };

  function applyActivityTypeFields(tipo) {
    const cfg = activityTypeFields[tipo] || activityTypeFields.REUNION;
    const isEditing = modalForm.elements.id.value !== '0';
    const titleLabel = modalForm.querySelector('[data-cal-title-label]');
    const dateLabel = modalForm.querySelector('[data-cal-date-label]');
    const startLabel = modalForm.querySelector('[data-cal-start-label]');
    const scheduleGrid = modalForm.querySelector('[data-cal-schedule-grid]');
    const endTimeField = modalForm.querySelector('[data-cal-end-time-field]');
    const endTimeInput = modalForm.elements.hora_fin;
    const locationRow = modalForm.querySelector('[data-cal-owner-location-row]');
    const locationField = modalForm.querySelector('[data-cal-location-field]');
    const locationLabel = modalForm.querySelector('[data-cal-location-label]');
    const locationHint = modalForm.querySelector('[data-cal-location-hint]');
    const locationInput = modalForm.elements.ubicacion;
    const notesLabel = modalForm.querySelector('[data-cal-notes-label]');
    const resultLabel = modalForm.querySelector('[data-cal-result-label]');

    if (titleLabel) titleLabel.textContent = cfg.titleLabel;
    if (modalForm.elements.titulo) modalForm.elements.titulo.placeholder = cfg.titlePlaceholder;
    if (dateLabel) dateLabel.textContent = cfg.dateLabel;
    if (startLabel) startLabel.textContent = cfg.startLabel;

    if (endTimeField && endTimeInput) {
      endTimeField.hidden = !cfg.showEndTime;
      endTimeInput.disabled = !cfg.showEndTime;
    }
    if (scheduleGrid) {
      scheduleGrid.classList.toggle('is-two-cols', !cfg.showEndTime);
    }

    const keepLocation = cfg.showLocation || Boolean(isEditing && locationInput?.value?.trim());
    if (locationField && locationInput) {
      locationField.hidden = !keepLocation;
      locationInput.disabled = !keepLocation;
      locationInput.type = cfg.locationType;
      locationInput.placeholder = cfg.locationPlaceholder;
    }
    if (locationLabel) locationLabel.textContent = cfg.locationLabel;
    if (locationHint) locationHint.textContent = cfg.locationHint;
    if (locationRow) {
      locationRow.classList.toggle('is-single-col', !keepLocation);
    }

    if (notesLabel) notesLabel.textContent = cfg.notesLabel;
    if (modalForm.elements.notas) modalForm.elements.notas.placeholder = cfg.notesPlaceholder;
    if (resultLabel) resultLabel.textContent = cfg.resultLabel;
    if (modalForm.elements.resultado) modalForm.elements.resultado.placeholder = cfg.resultPlaceholder;
    if (modalSubmit) modalSubmit.textContent = isEditing ? 'Guardar cambios' : cfg.submitLabel;
  }

  for (const radio of modalForm.querySelectorAll('input[name="tipo"]')) {
    radio.addEventListener('change', () => {
      if (radio.checked) applyActivityTypeFields(radio.value);
    });
  }

  function openActivityModal(opts = {}) {
    const editing = opts.activity || null;
    modalForm.reset();
    modalError.hidden = true;
    modalForm.elements.id.value = editing ? String(editing.id) : '0';
    modalTitle.textContent = editing ? 'Editar actividad' : 'Nueva actividad';

    const tipo = editing?.tipo || opts.tipo || 'REUNION';
    const radio = modalForm.querySelector(`input[name="tipo"][value="${CSS.escape(tipo)}"]`);
    if (radio) radio.checked = true;

    modalForm.elements.titulo.value = editing?.titulo || opts.titulo || '';
    modalForm.elements.fecha.value = editing?.fecha || opts.fecha || todayIso();
    modalForm.elements.hora_inicio.value = editing?.hora_inicio || '';
    modalForm.elements.hora_fin.value = editing?.hora_fin || '';
    modalForm.elements.prioridad.value = editing?.prioridad || 'MEDIA';
    modalForm.elements.estado.value = editing?.estado || 'PENDIENTE';
    if (modalForm.elements.ubicacion) modalForm.elements.ubicacion.value = editing?.ubicacion || '';
    if (modalForm.elements.notas) modalForm.elements.notas.value = editing?.notas || '';
    if (modalForm.elements.resultado) modalForm.elements.resultado.value = editing?.resultado || '';
    if (modalForm.elements.responsable_id && editing?.responsable_id) {
      modalForm.elements.responsable_id.value = String(editing.responsable_id);
    }

    const accountVal = editing?.cuenta_id ? String(editing.cuenta_id) : (opts.cuenta ? String(opts.cuenta) : '');
    const oppVal = editing?.oportunidad_id ? String(editing.oportunidad_id) : (opts.oportunidad ? String(opts.oportunidad) : '');
    if (accountSelect) {
      if (accountVal && ![...accountSelect.options].some((o) => o.value === accountVal)) {
        accountSelect.add(new Option(opts.recordName || `Cuenta #${accountVal}`, accountVal));
      }
      accountSelect.value = accountVal;
    }
    if (oppVal && oppSelect && !allOppOptions.some((o) => o.value === oppVal)) {
      allOppOptions.push({
        value: oppVal,
        label: `OPT-${oppVal}${opts.recordName ? ' · ' + opts.recordName : ''}`,
        account: accountVal || '0',
      });
    }
    syncOpportunityChoices(oppVal);
    applyActivityTypeFields(tipo);

    if (resultWrap) {
      resultWrap.hidden = !editing && modalForm.elements.estado.value !== 'COMPLETADA';
    }
    for (const sel of modalForm.querySelectorAll('select')) sel.dispatchEvent(new Event('px-select:sync'));
    modalForm.elements.fecha.dispatchEvent(new Event('change'));
    modal.showModal();
    modalForm.querySelector('.cal-modal-body').scrollTop = 0;
    modalForm.elements.titulo.focus({ preventScroll: true });
  }

  modalForm.elements?.estado?.addEventListener('change', () => {
    if (resultWrap && modalForm.elements.id.value === '0') {
      resultWrap.hidden = modalForm.elements.estado.value !== 'COMPLETADA';
    }
  });

  for (const btn of modal.querySelectorAll('[data-close-activity-modal]')) {
    btn.addEventListener('click', () => modal.close());
  }
  modal.addEventListener('cancel', (event) => {
    if (savingActivity) event.preventDefault();
  });

  modalForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (savingActivity) return;
    savingActivity = true;
    modalSubmit.disabled = true;
    modalError.hidden = true;
    try {
      const response = await fetch(modalForm.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(modalForm)),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.id) {
        modalError.textContent = result.message || 'No se pudo guardar la actividad.';
        modalError.hidden = false;
        modalError.focus();
        return;
      }
      const savedType = modalForm.querySelector('input[name="tipo"]:checked')?.value || 'REUNION';
      const savedTitle = modalForm.elements.titulo.value.trim();
      const savedDate = modalForm.elements.fecha.value;
      modal.close();
      invalidatePjaxCache();
      if (typeof options.onSaved === 'function') {
        options.onSaved(result, modalForm);
      } else {
        const cfg = activityTypeFields[savedType] || activityTypeFields.REUNION;
        const targetAgenda = savedDate ? '/app/calendario?fecha=' + encodeURIComponent(savedDate) : '/app/calendario';
        window.CrmToast?.show({
          title: cfg.savedTitle || 'Actividad agendada',
          message: savedTitle || 'Actividad guardada en tu calendario comercial.',
          variant: 'success',
          duration: 6000,
          actions: {
            label: 'Ver agenda',
            variant: 'outline',
            onClick: () => navigateOrAssign(targetAgenda, { bypassCache: true }),
          },
        });
      }
    } catch {
      modalError.textContent = 'Error de conexión al guardar la actividad.';
      modalError.hidden = false;
    } finally {
      savingActivity = false;
      modalSubmit.disabled = false;
    }
  });

  document.addEventListener('click', (event) => {
    const quickBtn = event.target.closest?.('[data-quick-activity]');
    if (!quickBtn) return;
    event.preventDefault();
    if (detailDrawer?.open) detailDrawer.close();
    openActivityModal({
      tipo: quickBtn.dataset.quickActivity,
      cuenta: quickBtn.dataset.activityAccount ? Number(quickBtn.dataset.activityAccount) : undefined,
      oportunidad: quickBtn.dataset.activityOpportunity ? Number(quickBtn.dataset.activityOpportunity) : undefined,
      recordName: quickBtn.dataset.activityRecordName || '',
    });
  }, { signal });

  return { openActivityModal };
}

function mountCalendarPage(signal) {
const calendarPage = document.querySelector('[data-calendar-page]');
if (!calendarPage) {
  connectActivityModal(signal);
  return;
}
if (calendarPage) {
  const payloadEl = document.querySelector('#calendar-day-data');
  const payload = payloadEl ? JSON.parse(payloadEl.textContent || '{}') : {};
  const activityList = Array.isArray(payload.activities) ? payload.activities : [];
  const milestoneList = Array.isArray(payload.milestones) ? payload.milestones : [];
  const activityById = new Map(activityList.map((a) => [Number(a.id), a]));
  let selectedDate = payload.selectedDate || payload.today || '';
  const visibleLayers = { activities: true, milestones: true };

  const modalCtrl = connectActivityModal(signal, {
    getDefaultDate: () => selectedDate || payload.today || '',
    onSaved: (result, modalForm) => {
      const nextUrl = new URL(location.href);
      nextUrl.searchParams.delete('nueva');
      nextUrl.searchParams.delete('cuenta');
      nextUrl.searchParams.delete('oportunidad');
      if (calendarPage.dataset.calendarPage === 'agenda' && modalForm.elements.fecha.value) {
        nextUrl.searchParams.set('fecha', modalForm.elements.fecha.value);
      }
      nextUrl.searchParams.set('toast', result.created ? 'actividad_creada' : 'actividad_actualizada');
      navigateOrAssign(nextUrl.pathname + nextUrl.search, { replace: true, bypassCache: true });
    },
  });
  const openActivityModal = (opts) => modalCtrl?.openActivityModal(opts);

  const calSvg = (paths, size = 14) => {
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
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  };

  async function toggleActivityStatus(id, nextStatus, button) {
    if (button) button.disabled = true;
    try {
      const response = await fetch('/app/calendario/actividades/estado', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({
          csrf: payload.csrf || '',
          id: String(id),
          estado: nextStatus,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'No se pudo actualizar el estado.');
      const item = activityById.get(Number(id));
      if (item) {
        item.estado = nextStatus;
        item.overdue = nextStatus === 'PENDIENTE' && item.fecha < payload.today;
      }
      const row = document.querySelector(`.cal-act-row[data-activity-id="${CSS.escape(String(id))}"]`);
      if (row) {
        const done = nextStatus === 'COMPLETADA';
        row.classList.toggle('is-done', done);
        row.classList.toggle('is-overdue', Boolean(item?.overdue));
        const btn = row.querySelector('[data-toggle-activity]');
        if (btn) {
          btn.classList.toggle('is-checked', done);
          btn.dataset.nextStatus = done ? 'PENDIENTE' : 'COMPLETADA';
          btn.title = done ? 'Marcar como pendiente' : 'Marcar como completada';
        }
      }
      renderDayPanel();
      invalidatePjaxCache();
      window.CrmToast?.show({
        title: nextStatus === 'COMPLETADA' ? 'Actividad completada' : 'Actividad reabierta',
        message: result.titulo || item?.titulo || 'Estado actualizado.',
        variant: nextStatus === 'COMPLETADA' ? 'success' : 'default',
        duration: 6000,
        actions: result.previousStatus
          ? {
              label: 'Deshacer',
              variant: 'outline',
              onClick: () => void toggleActivityStatus(id, result.previousStatus),
            }
          : undefined,
      });
    } catch (error) {
      window.CrmToast?.show({
        title: 'Error al actualizar',
        message: error.message || 'No se pudo cambiar el estado de la actividad.',
        variant: 'error',
        duration: 5000,
      });
    } finally {
      if (button) button.disabled = false;
    }
  }

  function formatDayHeading(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
    const [y, m, d] = iso.split('-').map(Number);
    const text = new Intl.DateTimeFormat('es-CO', {
      timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
    }).format(new Date(Date.UTC(y, m - 1, d)));
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  const dayPanelTitle = document.querySelector('[data-day-panel-title]');
  const dayPanelBody = document.querySelector('[data-day-panel-body]');

  function renderDayPanel() {
    if (!dayPanelBody || !dayPanelTitle) return;
    dayPanelTitle.textContent = formatDayHeading(selectedDate);
    const dayActs = visibleLayers.activities ? activityList.filter((a) => a.fecha === selectedDate) : [];
    const dayMs = visibleLayers.milestones ? milestoneList.filter((m) => m.fecha_cierre === selectedDate) : [];

    if (!dayActs.length && !dayMs.length) {
      const empty = document.createElement('div');
      empty.className = 'cal-panel-empty';
      const p = document.createElement('p');
      p.textContent = 'No hay eventos programados para este día.';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn secondary';
      btn.textContent = 'Agendar actividad';
      btn.addEventListener('click', () => openActivityModal({ fecha: selectedDate }));
      empty.append(p, btn);
      dayPanelBody.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const act of dayActs) {
      const done = act.estado === 'COMPLETADA';
      const card = document.createElement('article');
      card.className = `cal-panel-card tone-${act.typeTone}${done ? ' is-done' : ''}${act.overdue ? ' is-overdue' : ''}`;

      const top = document.createElement('div');
      top.className = 'cal-panel-card-top';

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'cal-check-btn' + (done ? ' is-checked' : '');
      checkBtn.title = done ? 'Marcar como pendiente' : 'Marcar como completada';
      checkBtn.setAttribute('aria-label', checkBtn.title);
      checkBtn.append(calSvg(['M20 6 9 17l-5-5'], 13));
      checkBtn.addEventListener('click', () => void toggleActivityStatus(act.id, done ? 'PENDIENTE' : 'COMPLETADA', checkBtn));

      const meta = document.createElement('div');
      meta.className = 'cal-panel-meta';
      const badge = document.createElement('span');
      badge.className = `cal-badge tone-${act.typeTone}`;
      badge.textContent = act.typeLabel;
      const time = document.createElement('small');
      time.textContent = act.timeLabel;
      meta.append(badge, time);
      if (act.overdue) {
        const od = document.createElement('span');
        od.className = 'cal-overdue-pill';
        od.textContent = 'Vencida';
        meta.append(od);
      }
      top.append(checkBtn, meta);

      const heading = document.createElement('h3');
      heading.textContent = act.titulo;
      card.append(top, heading);

      if (act.cuenta_nombre || act.oportunidad_id) {
        const links = document.createElement('div');
        links.className = 'cal-panel-links';
        if (act.cuenta_id && payload.canOpenAccounts) {
          const a = document.createElement('a');
          a.className = 'cal-link-chip';
          a.href = '/clientes/' + act.cuenta_id;
          a.textContent = act.cuenta_nombre || 'Cuenta';
          links.append(a);
        } else if (act.cuenta_nombre) {
          const s = document.createElement('span');
          s.className = 'cal-link-chip';
          s.textContent = act.cuenta_nombre;
          links.append(s);
        }
        if (act.oportunidad_id) {
          const o = document.createElement('a');
          o.className = 'cal-opt-chip';
          o.href = payload.canOpenOpportunities ? '/portal/oportunidades?editar=' + act.oportunidad_id : '/app/oportunidades/forecast';
          o.textContent = 'OPT-' + act.oportunidad_id;
          links.append(o);
        }
        card.append(links);
      }

      if (act.ubicacion) {
        const loc = document.createElement('p');
        loc.className = 'cal-panel-loc';
        if (act.isUrlLocation) {
          const a = document.createElement('a');
          a.href = act.ubicacion;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = act.ubicacion;
          loc.append(a);
        } else {
          loc.textContent = act.ubicacion;
        }
        card.append(loc);
      }
      if (act.notas) {
        const notes = document.createElement('p');
        notes.className = 'cal-panel-notes';
        notes.textContent = act.notas;
        card.append(notes);
      }

      const foot = document.createElement('div');
      foot.className = 'cal-panel-foot';
      const owner = document.createElement('small');
      owner.textContent = act.responsable_nombre || '';

      const actions = document.createElement('div');
      actions.className = 'cal-panel-actions';

      const gcal = document.createElement('a');
      gcal.className = 'icon-btn';
      gcal.href = act.gcalUrl;
      gcal.target = '_blank';
      gcal.rel = 'noopener noreferrer';
      gcal.title = 'Agregar a Google Calendar';
      gcal.setAttribute('aria-label', 'Agregar a Google Calendar');
      gcal.append(calSvg(['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'], 14));

      const ics = document.createElement('a');
      ics.className = 'icon-btn';
      ics.href = act.icsUrl;
      ics.title = 'Descargar .ics';
      ics.setAttribute('aria-label', 'Descargar .ics');
      ics.append(calSvg(['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'], 14));

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'icon-btn';
      editBtn.title = 'Editar actividad';
      editBtn.setAttribute('aria-label', 'Editar actividad');
      editBtn.append(calSvg(['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'], 14));
      editBtn.addEventListener('click', () => openActivityModal({ activity: act }));

      const delForm = document.createElement('form');
      delForm.method = 'post';
      delForm.action = '/app/calendario/actividades/eliminar';
      const csrfIn = document.createElement('input');
      csrfIn.type = 'hidden'; csrfIn.name = 'csrf'; csrfIn.value = payload.csrf || '';
      const idIn = document.createElement('input');
      idIn.type = 'hidden'; idIn.name = 'id'; idIn.value = String(act.id);
      const delBtn = document.createElement('button');
      delBtn.type = 'submit';
      delBtn.className = 'icon-btn danger';
      delBtn.title = 'Eliminar actividad';
      delBtn.setAttribute('aria-label', 'Eliminar actividad');
      delBtn.dataset.confirm = `¿Eliminar la actividad «${act.titulo}»?`;
      delBtn.dataset.confirmTitle = 'Eliminar actividad';
      delBtn.append(calSvg(['M3 6h18', 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6', 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'], 14));
      delForm.append(csrfIn, idIn, delBtn);

      actions.append(gcal, ics, editBtn, delForm);
      foot.append(owner, actions);
      card.append(foot);
      frag.append(card);
    }

    if (dayMs.length) {
      const divider = document.createElement('p');
      divider.className = 'cal-panel-section-label';
      divider.textContent = 'Cierres previstos en Forecast';
      frag.append(divider);
      for (const ms of dayMs) {
        const card = document.createElement('article');
        card.className = 'cal-panel-card cal-panel-milestone';
        const top = document.createElement('div');
        top.className = 'cal-panel-meta';
        const badge = document.createElement('span');
        badge.className = 'cal-badge tone-emerald';
        badge.textContent = `OPT-${ms.id} · ${ms.stageLabel}`;
        const val = document.createElement('strong');
        val.className = 'cal-panel-amount';
        val.textContent = ms.amountLabel;
        top.append(badge, val);

        const title = document.createElement('h3');
        title.textContent = ms.razon_social || 'Oportunidad';
        const sub = document.createElement('p');
        sub.className = 'cal-panel-notes';
        sub.textContent = [ms.lineas_solucion, ms.asesor].filter(Boolean).join(' · ');

        const foot = document.createElement('div');
        foot.className = 'cal-panel-foot';
        const schedBtn = document.createElement('button');
        schedBtn.type = 'button';
        schedBtn.className = 'cal-quick-followup';
        schedBtn.textContent = '+ Agendar seguimiento';
        schedBtn.addEventListener('click', () => openActivityModal({
          fecha: selectedDate,
          tipo: 'SEGUIMIENTO',
          titulo: `Seguimiento cierre ${ms.razon_social}`,
          cuenta: ms.cliente_id,
          oportunidad: ms.id,
        }));
        foot.append(schedBtn);
        if (payload.canOpenOpportunities) {
          const link = document.createElement('a');
          link.className = 'cal-opt-chip';
          link.href = '/portal/oportunidades?editar=' + ms.id;
          link.textContent = 'Abrir OPT';
          foot.append(link);
        }
        card.append(top, title, sub, foot);
        frag.append(card);
      }
    }
    dayPanelBody.replaceChildren(frag);
  }

  for (const btn of document.querySelectorAll('[data-open-activity-modal]')) {
    btn.addEventListener('click', () => openActivityModal({ fecha: selectedDate }));
  }
  document.querySelector('[data-add-selected-day]')?.addEventListener('click', () => {
    openActivityModal({ fecha: selectedDate });
  });

  calendarPage.addEventListener('click', (event) => {
    const addBtn = event.target.closest('[data-add-on-date]');
    if (addBtn) {
      event.stopPropagation();
      openActivityModal({ fecha: addBtn.dataset.addOnDate });
      return;
    }
    const toggleBtn = event.target.closest('[data-toggle-activity]');
    if (toggleBtn) {
      event.stopPropagation();
      void toggleActivityStatus(Number(toggleBtn.dataset.toggleActivity), toggleBtn.dataset.nextStatus, toggleBtn);
      return;
    }
    const editBtn = event.target.closest('[data-edit-activity]');
    if (editBtn) {
      event.stopPropagation();
      const act = activityById.get(Number(editBtn.dataset.editActivity));
      if (act) openActivityModal({ activity: act });
      return;
    }
    const layerBtn = event.target.closest('[data-cal-toggle-layer]');
    if (layerBtn) {
      const layer = layerBtn.dataset.calToggleLayer;
      visibleLayers[layer] = !visibleLayers[layer];
      layerBtn.classList.toggle('is-on', visibleLayers[layer]);
      layerBtn.setAttribute('aria-pressed', String(visibleLayers[layer]));
      for (const el of calendarPage.querySelectorAll(`[data-cal-layer="${CSS.escape(layer)}"]`)) {
        el.hidden = !visibleLayers[layer];
      }
      renderDayPanel();
      return;
    }
    const dayCell = event.target.closest('[data-cal-day]');
    if (dayCell) {
      selectedDate = dayCell.dataset.calDay;
      for (const other of calendarPage.querySelectorAll('[data-cal-day].is-selected')) {
        other.classList.remove('is-selected');
      }
      dayCell.classList.add('is-selected');
      renderDayPanel();
    }
  });

  document.querySelector('#detail-drawer')?.addEventListener('click', (event) => {
    const editBtn = event.target.closest('[data-drawer-edit-activity]');
    if (!editBtn) return;
    const act = activityById.get(Number(editBtn.dataset.editActivity));
    document.querySelector('#detail-drawer')?.close();
    if (act) openActivityModal({ activity: act });
  }, { signal });

  for (const sel of calendarPage.querySelectorAll('.cal-inline-filters select')) {
    sel.addEventListener('change', () => sel.form.requestSubmit());
  }

  renderDayPanel();

  if (payload.autoOpen) {
    openActivityModal(payload.autoOpen);
    const clean = new URL(location.href);
    clean.searchParams.delete('nueva');
    history.replaceState(history.state, '', clean.pathname + (clean.search ? clean.search : '') + clean.hash);
  }
}
}

function mountPage() {
  teardownPage();
  pageAbort = new AbortController();
  const { signal } = pageAbort;
  const onCleanup = (fn) => pageCleanups.push(fn);
  const { editableBoard, refreshPipeline } = mountPipelineBoard(signal, onCleanup);
  mountFormsAndCharts(signal, onCleanup);
  mountPipelineHistory(editableBoard, refreshPipeline);
  mountPortalWidgets(signal, onCleanup);
  mountCalendarPage(signal);
}

if (sidebar && workspace) {
  const progressBar = document.createElement('div');
  progressBar.id = 'pjax-progress';
  progressBar.className = 'pjax-progress';
  progressBar.setAttribute('aria-hidden', 'true');
  document.body.append(progressBar);
  let progressDelay = null;
  let progressFinish = null;

  function startProgress() {
    clearTimeout(progressDelay);
    clearTimeout(progressFinish);
    progressDelay = setTimeout(() => {
      progressBar.classList.remove('is-done');
      progressBar.classList.add('is-active');
    }, 100);
  }

  function finishProgress() {
    clearTimeout(progressDelay);
    if (!progressBar.classList.contains('is-active')) return;
    progressBar.classList.add('is-done');
    progressFinish = setTimeout(() => {
      progressBar.classList.remove('is-active', 'is-done');
    }, 240);
  }

  function ensureStylesheet(href) {
    const existing = document.head.querySelector(`link[rel="stylesheet"][href="${CSS.escape(href)}"]`);
    if (existing) {
      if (existing.sheet) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(resolve, 1500);
        existing.addEventListener('load', () => { clearTimeout(timer); resolve(); }, { once: true });
        existing.addEventListener('error', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
    }
    return new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      const timer = setTimeout(resolve, 1500);
      link.addEventListener('load', () => { clearTimeout(timer); resolve(); }, { once: true });
      link.addEventListener('error', () => { clearTimeout(timer); resolve(); }, { once: true });
      document.head.append(link);
    });
  }

  function syncSidebarFrom(newMenu) {
    const newLinks = new Map();
    for (const link of newMenu.querySelectorAll('.crm-nav-link[href]')) {
      newLinks.set(link.getAttribute('href'), link.getAttribute('aria-current') || '');
    }
    for (const link of sidebar.querySelectorAll('.crm-nav-link[href]')) {
      const active = newLinks.get(link.getAttribute('href')) || '';
      if (active) link.setAttribute('aria-current', active);
      else link.removeAttribute('aria-current');
    }
    for (const toggle of sidebar.querySelectorAll('.crm-nav-toggle[aria-controls]')) {
      const listId = toggle.getAttribute('aria-controls');
      const sublist = document.getElementById(listId);
      const newToggle = newMenu.querySelector(`.crm-nav-toggle[aria-controls="${CSS.escape(listId)}"]`);
      if (!sublist || !newToggle) continue;
      const expanded = newToggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      sublist.hidden = !expanded;
      const row = toggle.closest('.crm-nav-row');
      const newRow = newToggle.closest('.crm-nav-row');
      if (row && newRow) {
        row.classList.toggle('crm-nav-parent', newRow.classList.contains('crm-nav-parent'));
      }
    }
  }

  function surfaceToastsFrom(doc) {
    const incomingToasts = doc.querySelectorAll('#toasts .toast');
    if (!incomingToasts.length || !window.CrmToast) return false;
    for (const el of incomingToasts) {
      const variant = el.dataset.variant || 'default';
      const title = el.querySelector('.toast-title')?.textContent?.trim() || undefined;
      const message = el.querySelector('.toast-message')?.textContent?.trim() || el.textContent?.trim();
      const highlightTitle = Boolean(el.querySelector('.toast-title.is-highlighted'));
      if (message) {
        window.CrmToast.show({ title, message, variant, highlightTitle, duration: 4800 });
      }
    }
    return true;
  }

  function cacheSet(key, entry) {
    pjaxCache.delete(key);
    pjaxCache.set(key, entry);
    if (pjaxCache.size > PJAX_MAX_CACHE) {
      const oldest = pjaxCache.keys().next().value;
      if (oldest) pjaxCache.delete(oldest);
    }
  }

  function cacheGet(key) {
    const entry = pjaxCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > PJAX_TTL) {
      pjaxCache.delete(key);
      return null;
    }
    return entry;
  }

  async function fetchDocumentHtml(url, signal) {
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'X-Requested-With': 'XMLHttpRequest',
      },
      signal,
    });
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      return { fallback: true, finalUrl: response.url || url };
    }
    const html = await response.text();
    return { fallback: false, html, finalUrl: response.url || url, status: response.status };
  }

  function prefetchUrl(rawUrl) {
    if (navigator.connection?.saveData) return;
    let urlObj;
    try { urlObj = new URL(rawUrl, location.href); } catch { return; }
    if (!isPjaxUrl(urlObj)) return;
    const key = urlObj.pathname + urlObj.search;
    if (key === location.pathname + location.search || cacheGet(key)) return;
    if (pjaxPrefetchAbort) pjaxPrefetchAbort.abort();
    const ctrl = new AbortController();
    pjaxPrefetchAbort = ctrl;
    fetchDocumentHtml(urlObj.href, ctrl.signal).then((res) => {
      if (ctrl.signal.aborted || res.fallback || res.status >= 400) return;
      cacheSet(key, { html: res.html, finalUrl: res.finalUrl, ts: Date.now() });
    }).catch(() => {});
  }

  async function navigatePjax(rawUrl, options = {}) {
    const { push = true, replace = false, bypassCache = false, scrollTop = true } = options;
    let target;
    try { target = new URL(rawUrl, location.href); } catch { location.assign(rawUrl); return; }
    if (!isPjaxUrl(target)) {
      location.assign(target.href);
      return;
    }

    if (pjaxNavAbort) pjaxNavAbort.abort();
    const ctrl = new AbortController();
    pjaxNavAbort = ctrl;
    const cacheKey = target.pathname + target.search;
    const cached = !bypassCache ? cacheGet(cacheKey) : null;

    workspace.setAttribute('aria-busy', 'true');
    if (!cached) startProgress();

    try {
      const result = cached
        ? { fallback: false, html: cached.html, finalUrl: cached.finalUrl }
        : await fetchDocumentHtml(target.href, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (result.fallback) {
        location.assign(result.finalUrl || target.href);
        return;
      }

      const finalUrlObj = new URL(result.finalUrl || target.href, location.origin);
      if (!isPjaxUrl(finalUrlObj)) {
        location.assign(finalUrlObj.href);
        return;
      }

      const parser = new DOMParser();
      const doc = parser.parseFromString(result.html, 'text/html');
      const newMenu = doc.querySelector('#menu');
      const newWorkspace = doc.querySelector('.workspace');
      const newHeader = newWorkspace?.querySelector('header');
      const newMain = newWorkspace?.querySelector('main');
      if (!newMenu || !newWorkspace || !newHeader || !newMain) {
        location.assign(finalUrlObj.href);
        return;
      }

      if (doc.querySelector('link[rel="stylesheet"][href="/public/dashboard.css"]')) {
        await ensureStylesheet('/public/dashboard.css');
        if (ctrl.signal.aborted) return;
      }

      pjaxCloseFinder();
      pjaxCloseMobileSidebar();
      if (detailDrawer?.open) detailDrawer.close();
      if (confirmModal?.open) confirmModal.close();
      document.querySelector('#nit-preview-dialog')?.close();

      teardownPage();

      document.title = doc.title || document.title;
      workspace.classList.toggle('commercial-page', newWorkspace.classList.contains('commercial-page'));

      const currentHeader = workspace.querySelector('header');
      if (currentHeader) currentHeader.innerHTML = newHeader.innerHTML;
      syncSidebarFrom(newMenu);

      const currentMain = workspace.querySelector('main');
      const importedMain = document.importNode(newMain, true);
      if (currentMain) {
        currentMain.replaceWith(importedMain);
      } else {
        workspace.append(importedMain);
      }
      if (!reduced.matches) {
        importedMain.classList.add('pjax-enter');
        importedMain.addEventListener('animationend', () => importedMain.classList.remove('pjax-enter'), { once: true });
      }

      if (!bypassCache) {
        cacheSet(finalUrlObj.pathname + finalUrlObj.search, {
          html: result.html,
          finalUrl: finalUrlObj.href,
          ts: Date.now(),
        });
      }

      const hadToasts = surfaceToastsFrom(doc);
      const targetHash = finalUrlObj.hash || target.hash;
      const { url: cleanedUrl } = cleanToastQueryParams(finalUrlObj.href);
      const historyUrl = (hadToasts ? cleanedUrl.pathname + cleanedUrl.search : finalUrlObj.pathname + finalUrlObj.search) + targetHash;
      const currentFull = location.pathname + location.search + location.hash;

      if (push) {
        if (replace || historyUrl === currentFull) {
          history.replaceState({ pjax: true }, '', historyUrl);
        } else {
          history.pushState({ pjax: true }, '', historyUrl);
        }
      } else if (hadToasts && historyUrl !== currentFull) {
        history.replaceState({ pjax: true }, '', historyUrl);
      }
      pjaxLastPathSearch = location.pathname + location.search;

      mountPage();

      if (targetHash && targetHash.length > 1) {
        const anchorTarget = document.getElementById(decodeURIComponent(targetHash.slice(1)));
        if (anchorTarget) anchorTarget.scrollIntoView({ behavior: 'auto' });
        else if (scrollTop) window.scrollTo(0, 0);
      } else if (scrollTop) {
        window.scrollTo(0, 0);
      }
    } catch (error) {
      if (error?.name === 'AbortError' || ctrl.signal.aborted) return;
      location.assign(target.href);
    } finally {
      if (pjaxNavAbort === ctrl) {
        pjaxNavAbort = null;
        workspace.removeAttribute('aria-busy');
        finishProgress();
      }
    }
  }

  window.CrmNavigate = navigatePjax;
  history.replaceState({ ...(history.state || {}), pjax: true }, '', location.href);

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest?.('a[href]');
    if (!anchor) return;
    if (anchor.hasAttribute('download') || anchor.hasAttribute('data-no-pjax')) return;
    if (anchor.target && anchor.target !== '_self') return;
    const rawHref = anchor.getAttribute('href') || '';
    if (!rawHref || rawHref.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(rawHref)) return;
    let urlObj;
    try { urlObj = new URL(anchor.href); } catch { return; }
    if (!isPjaxUrl(urlObj)) return;
    if (urlObj.pathname === location.pathname && urlObj.search === location.search && urlObj.hash) {
      return;
    }
    event.preventDefault();
    void navigatePjax(urlObj.href, {
      push: true,
      replace: urlObj.pathname === location.pathname && urlObj.search === location.search,
      bypassCache: urlObj.pathname === location.pathname && urlObj.search === location.search,
    });
  });

  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method !== 'get') {
      invalidatePjaxCache();
      return;
    }
    if (event.defaultPrevented || form.hasAttribute('data-no-pjax')) return;
    if (form.target && form.target !== '_self') return;
    let actionUrl;
    try { actionUrl = new URL(form.getAttribute('action') || location.href, location.href); } catch { return; }
    if (!isPjaxUrl(actionUrl)) return;
    const params = new URLSearchParams();
    const data = event.submitter ? new FormData(form, event.submitter) : new FormData(form);
    for (const [k, v] of data.entries()) {
      if (typeof v === 'string') params.append(k, v);
    }
    actionUrl.search = params.toString();
    event.preventDefault();
    void navigatePjax(actionUrl.href, { push: true, bypassCache: true });
  });

  let hoverTimer = null;
  const PREFETCH_SELECTOR = '#menu a[href], .cal-subnav a[href], .cal-tabs a[href], .module-links a[href], .co-periods a[href]';
  document.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    const anchor = event.target.closest?.(PREFETCH_SELECTOR);
    if (!anchor) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => prefetchUrl(anchor.href), 85);
  }, { passive: true });
  document.addEventListener('pointerout', (event) => {
    const anchor = event.target.closest?.(PREFETCH_SELECTOR);
    if (!anchor) return;
    clearTimeout(hoverTimer);
  }, { passive: true });
  document.addEventListener('focusin', (event) => {
    const anchor = event.target.closest?.(PREFETCH_SELECTOR);
    if (anchor) prefetchUrl(anchor.href);
  });

  window.addEventListener('popstate', () => {
    const currentPathSearch = location.pathname + location.search;
    if (currentPathSearch === pjaxLastPathSearch) return;
    pjaxLastPathSearch = currentPathSearch;
    void navigatePjax(location.href, { push: false, scrollTop: false });
  });
}

mountPage();
