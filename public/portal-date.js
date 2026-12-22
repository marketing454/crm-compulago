(() => {
  if (typeof HTMLElement.prototype.showPopover !== 'function') return;

  const monthFormat = new Intl.DateTimeFormat('es-CO', { month: 'long', timeZone: 'UTC' });
  const dayFormat = new Intl.DateTimeFormat('es-CO', { dateStyle: 'full', timeZone: 'UTC' });
  const displayFormat = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const todayFormat = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Bogota' });
  const weekdays = [['Lu', 'lunes'], ['Ma', 'martes'], ['Mi', 'miércoles'], ['Ju', 'jueves'], ['Vi', 'viernes'], ['Sá', 'sábado'], ['Do', 'domingo']];
  const icons = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    previous: '<path d="m15 18-6-6 6-6"/>',
    next: '<path d="m9 18 6-6-6-6"/>',
  };
  let sequence = 0;
  let active;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = icons[name];
    return svg;
  }

  function dateAt(year, month, day = 1) {
    const date = new Date(0);
    date.setUTCFullYear(year, month, day);
    return date;
  }

  function keyFor(date) {
    return String(date.getUTCFullYear()).padStart(4, '0') + '-' +
      String(date.getUTCMonth() + 1).padStart(2, '0') + '-' + String(date.getUTCDate()).padStart(2, '0');
  }

  function parse(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const [year, month, day] = key.split('-').map(Number);
    const date = dateAt(year, month - 1, day);
    return key === keyFor(date) && year >= 1 ? date : null;
  }

  function shiftMonth(date, amount) {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + amount;
    return dateAt(year, month, Math.min(date.getUTCDate(), dateAt(year, month + 1, 0).getUTCDate()));
  }

  function enhance(input) {
    if (input.dataset.chronoEnhanced !== undefined || input.hidden) return;
    input.dataset.chronoEnhanced = '';
    const id = 'chrono-' + ++sequence;
    const label = input.labels?.[0];
    const caption = input.getAttribute('aria-label') || label?.textContent.trim() || 'Fecha';
    const root = element('span', 'chrono-field');
    const trigger = element('button', 'chrono-trigger');
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', id + '-calendar');
    trigger.setAttribute('aria-expanded', 'false');
    const value = element('span', 'chrono-value');
    trigger.append(icon('calendar'), value);

    const panel = element('span', 'chrono-panel');
    panel.id = id + '-calendar';
    panel.setAttribute('popover', 'manual');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Calendario · ' + caption);
    const top = element('span', 'chrono-bar');
    const monthName = element('span', 'chrono-month');
    const year = element('select', 'chrono-year');
    year.setAttribute('aria-label', 'Año');
    top.append(monthName, year);

    const calendar = element('span', 'chrono-calendar');
    const navigation = element('span', 'chrono-navigation');
    const heading = element('span', 'chrono-heading');
    heading.id = id + '-month';
    heading.setAttribute('aria-live', 'polite');
    const previous = element('button', 'chrono-arrow');
    const next = element('button', 'chrono-arrow');
    for (const [button, name, title] of [[previous, 'previous', 'Mes anterior'], [next, 'next', 'Mes siguiente']]) {
      button.type = 'button';
      button.setAttribute('aria-label', title);
      button.append(icon(name));
    }
    navigation.append(previous, heading, next);

    const grid = element('span', 'chrono-grid');
    grid.setAttribute('role', 'grid');
    grid.setAttribute('aria-labelledby', heading.id);
    const week = element('span', 'chrono-week');
    week.setAttribute('role', 'row');
    for (const [short, full] of weekdays) {
      const name = element('span', 'chrono-weekday', short);
      name.setAttribute('aria-label', full);
      name.setAttribute('role', 'columnheader');
      week.append(name);
    }
    const days = element('span', 'chrono-days');
    grid.append(week, days);
    calendar.append(navigation, grid);
    const clear = element('button', 'chrono-clear', 'Limpiar fecha');
    clear.type = 'button';
    const error = element('span', 'chrono-error');
    error.id = id + '-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;
    panel.append(top, calendar, clear);
    input.before(root);
    root.append(input, trigger, panel, error);
    input.hidden = true;

    const constraint = element('input');
    constraint.type = 'date';
    let cursor;
    let lower;
    let upper;
    let today;
    const control = { root, panel, place, close };

    function sync() {
      const selected = parse(input.value);
      value.textContent = selected ? displayFormat.format(selected) : 'Seleccionar fecha';
      trigger.setAttribute('aria-label', caption + (input.required ? ' (obligatorio)' : '') + ': ' + value.textContent);
      trigger.disabled = input.matches(':disabled') || input.readOnly;
      trigger.toggleAttribute('data-empty', !selected);
      clear.hidden = !selected;
      if (input.validity.valid) {
        error.hidden = true;
        trigger.removeAttribute('aria-invalid');
        trigger.removeAttribute('aria-describedby');
      }
    }

    function clamp(date) {
      if (date < lower) return lower;
      if (date > upper) return upper;
      return date;
    }

    function render(focusDay = false) {
      const viewYear = cursor.getUTCFullYear();
      const viewMonth = cursor.getUTCMonth();
      const name = monthFormat.format(cursor);
      monthName.textContent = name;
      heading.textContent = name + ' ' + viewYear;
      const from = Math.max(lower.getUTCFullYear(), Math.min(1900, viewYear - 10));
      const to = Math.min(upper.getUTCFullYear(), Math.max(2100, viewYear + 10));
      if (Number(year.firstChild?.value) !== from || Number(year.lastChild?.value) !== to) {
        const options = document.createDocumentFragment();
        for (let current = from; current <= to; current++) options.append(new Option(String(current), String(current)));
        year.replaceChildren(options);
      }
      year.value = String(viewYear);
      year.dispatchEvent(new Event('px-select:sync'));
      previous.disabled = dateAt(viewYear, viewMonth, 0) < lower;
      next.disabled = dateAt(viewYear, viewMonth + 1) > upper;

      const first = dateAt(viewYear, viewMonth);
      const offset = (first.getUTCDay() + 6) % 7;
      const numberOfDays = dateAt(viewYear, viewMonth + 1, 0).getUTCDate();
      const rows = document.createDocumentFragment();
      let focused;
      for (let index = 0; index < Math.ceil((numberOfDays + offset) / 7) * 7; index++) {
        if (index % 7 === 0) {
          const row = element('span', 'chrono-week');
          row.setAttribute('role', 'row');
          rows.append(row);
        }
        const day = dateAt(viewYear, viewMonth, index - offset + 1);
        const key = keyFor(day);
        const cell = element('span', 'chrono-cell');
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-selected', String(input.value === key));
        const button = element('button', 'chrono-day', String(day.getUTCDate()));
        button.type = 'button';
        button.dataset.date = key;
        button.setAttribute('aria-label', dayFormat.format(day));
        button.toggleAttribute('data-outside', day.getUTCMonth() !== viewMonth);
        if (key === today) button.setAttribute('aria-current', 'date');
        constraint.value = key;
        button.disabled = day < lower || day > upper || !constraint.value || !constraint.validity.valid;
        button.tabIndex = day.getTime() === cursor.getTime() && !button.disabled ? 0 : -1;
        if (button.tabIndex === 0) focused = button;
        cell.append(button);
        rows.lastChild.append(cell);
      }
      days.replaceChildren(rows);
      if (!focused) {
        focused = days.querySelector('.chrono-day:enabled:not([data-outside])') ?? days.querySelector('.chrono-day:enabled');
        if (focused) focused.tabIndex = 0;
      }
      place();
      if (focusDay) (focused ?? year.nextElementSibling?.querySelector('button') ?? year).focus({ preventScroll: true });
    }

    function place() {
      if (active !== control) return;
      if (!trigger.getClientRects().length) {
        close();
        return;
      }
      const rect = trigger.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      panel.style.left = Math.max(8, Math.min(rect.left, width - panel.offsetWidth - 8)) + 'px';
      const below = rect.bottom + 6;
      const above = rect.top - panel.offsetHeight - 6;
      const ideal = below + panel.offsetHeight <= height - 8 || above < 8 ? below : above;
      panel.style.top = Math.max(8, Math.min(ideal, height - panel.offsetHeight - 8)) + 'px';
    }

    function open() {
      if (trigger.disabled) return;
      if (active === control) return close(true);
      active?.close();
      const now = todayFormat.format(new Date());
      today = now;
      if (input.hasAttribute('data-min-today') && input.min < now) input.min = now;
      lower = parse(input.min) ?? dateAt(1, 0, 1);
      upper = parse(input.max) ?? dateAt(9999, 11, 31);
      const local = new Date();
      cursor = clamp(parse(input.value) ?? parse(now) ?? dateAt(local.getFullYear(), local.getMonth(), local.getDate()));
      for (const attr of ['min', 'max', 'step', 'value']) {
        const attrValue = input.getAttribute(attr);
        if (attrValue === null) constraint.removeAttribute(attr);
        else constraint.setAttribute(attr, attrValue);
      }
      active = control;
      panel.showPopover();
      trigger.setAttribute('aria-expanded', 'true');
      render(true);
    }

    function close(restore = false) {
      if (active !== control) return;
      const yearTrigger = year.nextElementSibling?.querySelector('.px-trigger[aria-expanded="true"]');
      if (yearTrigger) yearTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      active = undefined;
      panel.hidePopover();
      trigger.setAttribute('aria-expanded', 'false');
      if (restore) trigger.focus({ preventScroll: true });
    }

    function commit(key) {
      input.value = key;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      close(true);
    }

    trigger.addEventListener('click', open);
    trigger.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      open();
    });
    label?.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.target.closest('button, input, select, [role="dialog"]')) return;
      event.preventDefault();
      if (active !== control) open();
    });
    previous.addEventListener('click', () => { cursor = clamp(shiftMonth(cursor, -1)); render(); });
    next.addEventListener('click', () => { cursor = clamp(shiftMonth(cursor, 1)); render(); });
    year.addEventListener('change', () => {
      cursor = clamp(shiftMonth(cursor, (Number(year.value) - cursor.getUTCFullYear()) * 12));
      render();
    });
    clear.addEventListener('click', () => commit(''));
    days.addEventListener('click', (event) => {
      const day = event.target.closest('button[data-date]:enabled');
      if (day) commit(day.dataset.date);
    });
    panel.addEventListener('keydown', (event) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
        return;
      }
      const button = event.target.closest('button[data-date]');
      if (!button) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        commit(button.dataset.date);
        return;
      }
      const date = parse(button.dataset.date);
      const weekday = (date.getUTCDay() + 6) % 7;
      const daysByKey = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
      if (Object.hasOwn(daysByKey, event.key)) date.setUTCDate(date.getUTCDate() + daysByKey[event.key]);
      else if (event.key !== 'PageUp' && event.key !== 'PageDown') return;
      event.preventDefault();
      cursor = clamp(event.key.startsWith('Page') ? shiftMonth(date, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1)) : date);
      render(true);
    });
    root.addEventListener('focusout', (event) => {
      if (event.relatedTarget && !root.contains(event.relatedTarget)) close();
    });
    input.addEventListener('input', sync);
    input.addEventListener('change', sync);
    input.addEventListener('invalid', (event) => {
      event.preventDefault();
      error.textContent = input.validity.valueMissing ? 'Selecciona una fecha.' : input.validationMessage;
      error.hidden = false;
      trigger.setAttribute('aria-invalid', 'true');
      trigger.setAttribute('aria-describedby', error.id);
      const firstInvalid = input.form?.querySelector('input:invalid, select:invalid, textarea:invalid');
      if (!firstInvalid || firstInvalid === input) trigger.focus();
    });
    input.form?.addEventListener('reset', () => queueMicrotask(sync));
    input.closest('dialog')?.addEventListener('close', () => close());
    new MutationObserver(sync).observe(input, { attributes: true, attributeFilter: ['disabled', 'readonly', 'required', 'value'] });
    sync();
  }

  for (const input of document.querySelectorAll('input[type="date"]')) enhance(input);
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches('input[type="date"]')) enhance(node);
        else for (const input of node.querySelectorAll('input[type="date"]')) enhance(input);
      }
    }
    if (active && !active.root.isConnected) active.close();
  }).observe(document.body, { subtree: true, childList: true });
  document.addEventListener('pointerdown', (event) => {
    if (active && !active.root.contains(event.target)) active.close();
  }, true);
  document.addEventListener('scroll', (event) => {
    if (active && !active.panel.contains(event.target)) active.place();
  }, { capture: true, passive: true });
  window.addEventListener('resize', () => active?.place());
})();
