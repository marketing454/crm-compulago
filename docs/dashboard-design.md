# Dashboard comercial

Dirección: **Accent ladder**, seed `868738881` (redibujo desde *Framed sheet* porque la hoja blanca única dejaba las secciones sin separación visual; se eligió *Accent ladder* para usar la escala tonal esmeralda de Compulago en superficies funcionales sin caer en gradientes ni decoración genérica). Skills aplicadas: `design-taste-frontend` (`references/app-screens.md`), `emil-design-eng` e `impeccable` (`reference/colorize.md` y `reference/craft-floor.md`).

Referencia y estructura: se conserva DM Sans, el verde esmeralda de Compulago (`#075b46`), el modo rail lateral y toda la lógica de negocio real del portal (sin datos ficticios ni cifras de demostración).

## Decisiones clave de diseño
- **Separación de plano y secciones**: lienzo mineral suave (`#eaefec`) con tarjetas planas (`1px` borde `#d6e0db`, cero sombras en reposo, cero gradientes, cero glass/blur).
- **Jerarquía de superficies**:
  - **Valor de Forecast**: bloque ancla plano en verde bosque Compulago (`#0b2b23`) con divisores `1px` para los sub-KPIs.
  - **Estado de oportunidades**: 4 celdas planas con tintes semánticos calibrados (petróleo, esmeralda, ocre, carmesí), punto de estado y cifras tabulares (sin íconos en cuadros).
  - **Siguiente acción**: superficie menta-50 (`#eff6f2`) diferenciada como cola operativa de cierres vencidos, próximos 7 días y alta probabilidad.
  - **Pipeline / Avance de cuentas / Equipo / Ranking / Desglose**: alternancia entre paneles blancos de datos tabulares y paneles laterales en tono elevado (`#f4f8f6`), encabezados de tabla en minúsculas tipo oración y cifras alineadas a la derecha en `tabular-nums`.
- **Interacción (`emil-design-eng`)**: curva `--bi-ease: cubic-bezier(0.23, 1, 0.32, 1)` en transiciones de `140–150ms`, feedback táctil `:active { transform: scale(0.97) }`, `:focus-visible` consistente y soporte `prefers-reduced-motion`.

## Verificación
- `lint.mjs --app public/dashboard.css`: **0 FAIL** (solo avisos esperados por `box-shadow: none` anulando estilos heredados).
- `inspect.mjs --app` en navegador real a **1440px**, **768px** y **390px**: **0 FAIL**, capturas revisadas visualmente.
- `npm test`: **19/19 pruebas aprobadas**.
