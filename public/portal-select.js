(() => {
  if (typeof HTMLElement.prototype.showPopover !== 'function') return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-CO');
  let sequence = 0;
  let opened;

  function element(className, text) {
    const span = document.createElement('span');
    span.className = className;
    if (text !== undefined) span.textContent = text;
    return span;
  }

  function enhance(select) {
    if (select.hidden || select.multiple || select.size > 1 || select.dataset.pxEnhanced ||
        select.closest('[data-account-select-label]')) return;

    const id = 'px-select-' + ++sequence;
    const wrapper = element('px-select');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'px-trigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-controls', id + '-options');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-haspopup', 'listbox');
    if (select.hasAttribute('tabindex')) trigger.tabIndex = select.tabIndex;
    if (select.title) trigger.title = select.title;

    const labels = [...select.labels];
    const labelledBy = select.getAttribute('aria-labelledby') ||
      labels.map((label, index) => (label.id ||= id + '-label-' + index)).join(' ');
    if (labelledBy) trigger.setAttribute('aria-labelledby', labelledBy);
    else trigger.setAttribute('aria-label', select.getAttribute('aria-label') || select.title || 'Seleccionar opción');
    const description = select.getAttribute('aria-describedby');
    if (description) trigger.setAttribute('aria-describedby', description);

    const viewport = element('px-value-viewport');
    const value = element('px-value');
    const chevron = element('px-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    viewport.append(value);
    trigger.append(viewport, chevron);

    const panel = element('px-panel');
    panel.setAttribute('popover', 'manual');
    const scroll = element('px-scroll');
    const indicator = element('px-indicator');
    indicator.setAttribute('aria-hidden', 'true');
    const list = element('px-options');
    list.id = id + '-options';
    list.setAttribute('role', 'listbox');
    if (labelledBy) list.setAttribute('aria-labelledby', labelledBy);
    else list.setAttribute('aria-label', trigger.getAttribute('aria-label'));
    const error = element('px-error');
    error.id = id + '-error';
    error.hidden = true;
    error.setAttribute('role', 'alert');
    scroll.append(indicator, list);
    panel.append(scroll);
    wrapper.append(trigger, panel, error);

    select.after(wrapper);
    select.dataset.pxEnhanced = '';
    select.hidden = true;

    let rows = [];
    let active = -1;
    let query = '';
    let lastKey = 0;
    let nudge;
    const control = { wrapper, close, place };

    function clearError() {
      error.hidden = true;
      trigger.removeAttribute('aria-invalid');
      trigger.removeAttribute('aria-errormessage');
    }

    function sync(animate = false) {
      const selected = select.selectedOptions[0];
      const text = selected?.label.trim() || 'Seleccionar';
      trigger.disabled = select.matches(':disabled');
      if (select.required) trigger.setAttribute('aria-required', 'true');
      else trigger.removeAttribute('aria-required');
      if (trigger.disabled && opened === control) close();
      if (select.validity.valid) clearError();
      if (text === value.textContent) return;
      value.textContent = text;
      if (animate && !reducedMotion.matches) {
        nudge?.cancel();
        nudge = value.animate(
          [{ transform: 'translateY(85%)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
          { duration: 220, easing: 'cubic-bezier(.18,.85,.28,1)' },
        );
      }
    }

    function buildOptions() {
      list.replaceChildren();
      rows = [];
      for (const child of select.children) {
        if (child instanceof HTMLOptGroupElement && !child.hidden) {
          const group = element('px-group');
          group.setAttribute('role', 'group');
          group.setAttribute('aria-label', child.label);
          const label = element('px-group-label', child.label);
          label.setAttribute('aria-hidden', 'true');
          group.append(label);
          for (const option of child.children) addOption(option, group, child.disabled);
          if (group.childElementCount > 1) list.append(group);
        } else if (child instanceof HTMLOptionElement) {
          addOption(child, list);
        }
      }
      if (!rows.length) list.append(element('px-empty', 'Sin opciones disponibles'));
    }

    function addOption(option, group, groupDisabled = false) {
      if (!(option instanceof HTMLOptionElement) || option.hidden) return;
      const disabled = option.disabled || groupDisabled;
      const row = element('px-option');
      row.id = id + '-option-' + rows.length;
      row.dataset.pxIndex = rows.length;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      if (disabled) row.setAttribute('aria-disabled', 'true');
      const text = element('px-option-text', option.label);
      const secondary = option.dataset.description;
      if (secondary) text.append(element('px-option-description', secondary));
      const check = element('px-check');
      check.setAttribute('aria-hidden', 'true');
      row.append(text, check);
      group.append(row);
      rows.push({ row, option, disabled, label: normalize(option.label.trim()) });
    }

    function place() {
      if (!trigger.isConnected || !trigger.getClientRects().length) return close();
      const bounds = trigger.getBoundingClientRect();
      const view = window.visualViewport;
      const x = view?.offsetLeft ?? 0;
      const y = view?.offsetTop ?? 0;
      const width = view?.width ?? innerWidth;
      const height = view?.height ?? innerHeight;
      if (bounds.bottom < y || bounds.top > y + height) return close();
      const gap = 7;
      const minimumWidth = parseFloat(getComputedStyle(panel).getPropertyValue('--px-menu-min-width')) || 184;
      const menuWidth = Math.min(Math.max(bounds.width, minimumWidth), width - 16);
      const below = y + height - bounds.bottom - gap - 8;
      const above = bounds.top - y - gap - 8;
      const opensUp = below < Math.min(302, scroll.scrollHeight + 12) && above > below;
      panel.style.width = menuWidth + 'px';
      panel.style.left = Math.max(x + 8, Math.min(bounds.left, x + width - menuWidth - 8)) + 'px';
      scroll.style.maxHeight = Math.max(32, Math.min(290, (opensUp ? above : below) - 12)) + 'px';
      panel.style.top = (opensUp ? bounds.top - gap - panel.offsetHeight : bounds.bottom + gap) + 'px';
      panel.dataset.side = opensUp ? 'top' : 'bottom';
    }

    function focusOption(index, reveal = true) {
      if (index === active || !rows[index] || rows[index].disabled) return;
      if (active >= 0) rows[active].row.removeAttribute('data-px-active');
      active = index;
      const { row } = rows[index];
      row.setAttribute('data-px-active', '');
      trigger.setAttribute('aria-activedescendant', row.id);
      indicator.style.setProperty('--px-position', row.offsetTop + 'px');
      indicator.style.height = row.offsetHeight + 'px';
      indicator.classList.add('px-indicator-visible');
      if (reveal) {
        const end = row.offsetTop + row.offsetHeight;
        if (row.offsetTop < scroll.scrollTop) scroll.scrollTop = row.offsetTop;
        else if (end > scroll.scrollTop + scroll.clientHeight) scroll.scrollTop = end - scroll.clientHeight;
      }
    }

    function open(useLast = false) {
      if (trigger.disabled) return;
      opened?.close();
      sync();
      trigger.focus({ preventScroll: true });
      buildOptions();
      active = -1;
      query = '';
      lastKey = 0;
      indicator.classList.remove('px-indicator-visible');
      panel.showPopover();
      opened = control;
      scroll.scrollTop = 0;
      trigger.setAttribute('aria-expanded', 'true');
      place();
      if (opened !== control) return;
      const selected = rows.findIndex((entry) => entry.option.selected && !entry.disabled);
      const fallback = useLast ? rows.findLastIndex((entry) => !entry.disabled) : rows.findIndex((entry) => !entry.disabled);
      focusOption(selected >= 0 ? selected : fallback);
    }

    function close() {
      if (opened !== control) return;
      opened = undefined;
      panel.hidePopover();
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-activedescendant');
    }

    function commit(index) {
      const entry = rows[index];
      if (!entry || entry.disabled) return;
      const before = select.selectedIndex;
      select.selectedIndex = entry.option.index;
      close();
      sync(true);
      if (before !== select.selectedIndex) {
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    function typeAhead(key) {
      const time = performance.now();
      const letter = normalize(key);
      if (time - lastKey > 650) query = '';
      if (query !== letter) query += letter;
      lastKey = time;
      for (let step = 0; step < rows.length; step++) {
        const start = active + (query.length === 1 ? 1 : 0);
        const index = (Math.max(0, start) + step) % rows.length;
        if (!rows[index].disabled && rows[index].label.startsWith(query)) {
          focusOption(index);
          break;
        }
      }
    }

    trigger.addEventListener('click', () => opened === control ? close() : open());
    trigger.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        close();
        return;
      }
      if (event.key === 'Escape' && opened === control) {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.altKey && event.key === 'ArrowUp' && opened === control) {
        event.preventDefault();
        close();
        return;
      }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(event.key)) {
        if (event.key === ' ' && opened === control && query && performance.now() - lastKey <= 650) {
          event.preventDefault();
          typeAhead(event.key);
          return;
        }
        event.preventDefault();
        if (opened !== control) {
          open(event.key === 'ArrowUp' || event.key === 'End');
          if (event.key === 'Home' || event.key === 'End') focusOption(event.key === 'End'
            ? rows.findLastIndex((entry) => !entry.disabled) : rows.findIndex((entry) => !entry.disabled));
        } else if (event.key === 'Enter' || event.key === ' ') {
          commit(active);
        } else if (event.key === 'Home' || event.key === 'End') {
          focusOption(event.key === 'End' ? rows.findLastIndex((entry) => !entry.disabled) : rows.findIndex((entry) => !entry.disabled));
        } else {
          const delta = event.key === 'ArrowDown' ? 1 : -1;
          let next = active + delta;
          while (rows[next]?.disabled) next += delta;
          focusOption(next);
        }
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        if (opened !== control) open();
        typeAhead(event.key);
      }
    });

    panel.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      const option = event.target.closest('[data-px-index]');
      if (option) focusOption(Number(option.dataset.pxIndex), false);
    });
    panel.addEventListener('mousedown', (event) => {
      if (event.target.closest('[data-px-index]')) event.preventDefault();
    });
    panel.addEventListener('click', (event) => {
      const option = event.target.closest('[data-px-index]');
      if (option) {
        commit(Number(option.dataset.pxIndex));
        if (trigger.isConnected && document.activeElement !== trigger) trigger.focus({ preventScroll: true });
      }
    });
    wrapper.addEventListener('focusout', (event) => {
      if (event.relatedTarget && !wrapper.contains(event.relatedTarget)) close();
    });
    for (const label of labels) {
      label.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.target.closest('a, button, input, select, textarea, [role="option"]')) return;
        event.preventDefault();
        trigger.focus();
      });
    }
    select.addEventListener('invalid', (event) => {
      event.preventDefault();
      error.textContent = select.validity.valueMissing ? 'Selecciona una opción.' : select.validationMessage;
      error.hidden = false;
      trigger.setAttribute('aria-invalid', 'true');
      trigger.setAttribute('aria-errormessage', error.id);
      const firstInvalid = select.form?.querySelector('input:invalid, select:invalid, textarea:invalid');
      if (!firstInvalid || firstInvalid === select) trigger.focus();
    });
    for (const eventName of ['input', 'change', 'px-select:sync']) {
      select.addEventListener(eventName, () => sync(true));
    }
    select.form?.addEventListener('reset', () => queueMicrotask(() => { clearError(); sync(); }));
    select.closest('dialog')?.addEventListener('close', close);
    new MutationObserver(() => {
      if (opened === control) close();
      sync();
    }).observe(select, { subtree: true, childList: true, attributes: true, characterData: true });
    sync();
  }

  for (const select of document.querySelectorAll('select')) enhance(select);
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node instanceof HTMLSelectElement) enhance(node);
        else for (const select of node.querySelectorAll('select')) enhance(select);
      }
    }
    if (opened && !opened.wrapper.isConnected) opened.close();
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('pointerdown', (event) => {
    if (opened && !opened.wrapper.contains(event.target)) opened.close();
  }, true);
  document.addEventListener('scroll', (event) => {
    if (opened && !opened.wrapper.contains(event.target)) opened.place();
  }, { capture: true, passive: true });
  window.addEventListener('resize', () => opened?.place());
  window.visualViewport?.addEventListener('resize', () => opened?.place());
  window.visualViewport?.addEventListener('scroll', () => opened?.place());
  window.addEventListener('pageshow', () => {
    for (const select of document.querySelectorAll('[data-px-enhanced]')) select.dispatchEvent(new Event('px-select:sync'));
  });
})();
