const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('portal.js implementa navegación AJAX/PJAX con ciclo mountPage, prefetch, popstate y limpieza de recursos', () => {
  const js = fs.readFileSync(path.join(root, 'public', 'portal.js'), 'utf8');
  assert.match(js, /function teardownPage\(\)/);
  assert.match(js, /function mountPage\(\)/);
  assert.match(js, /window\.CrmNavigate\s*=\s*navigatePjax/);
  assert.match(js, /ensureStylesheet\('\/public\/dashboard\.css'\)/);
  assert.match(js, /function syncSidebarFrom\(newMenu\)/);
  assert.match(js, /function surfaceToastsFrom\(doc\)/);
  assert.match(js, /function prefetchUrl\(rawUrl\)/);
  assert.match(js, /function invalidatePjaxCache\(\)/);
  assert.match(js, /window\.addEventListener\('popstate'/);
  assert.match(js, /PJAX_EXCLUDED_PREFIXES[\s\S]*'\/login'[\s\S]*'\/logout'[\s\S]*'\/reporte-de-cuenta'/);
  assert.match(js, /p\.endsWith\('\.ics'\)\s*\|\|\s*p\.includes\('\/exportar'\)/);
  assert.match(js, /onCleanup\(\(\)\s*=>\s*tooltip\.remove\(\)\)/);
  assert.match(js, /onCleanup\(\(\)\s*=>\s*sectionObserver\.disconnect\(\)\)/);
});

test('portal.css define la barra de progreso superior y transición suave respetando prefers-reduced-motion', () => {
  const css = fs.readFileSync(path.join(root, 'public', 'portal.css'), 'utf8');
  assert.match(css, /\.pjax-progress\s*\{/);
  assert.match(css, /\.pjax-progress\.is-active\s*\{/);
  assert.match(css, /\.pjax-progress\.is-done\s*\{/);
  assert.match(css, /\.workspace\s*>\s*main\.pjax-enter\s*\{/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.pjax-progress/);
});
