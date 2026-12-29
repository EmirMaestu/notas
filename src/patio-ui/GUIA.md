# Patio UI: guía de adopción

La base visual común de todas las apps de Patio. Toma el lenguaje visual de Wise (bosque, lima, gris papel, Inter muy apretada, píldoras y tarjetas planas) y lo convierte en un solo CSS que funciona en Next, Vite, Tailwind 4 o HTML puro. No usa el logo, la fuente propia ni las ilustraciones de Wise.

Muestra navegable: `demo/index.html` (todos los componentes), `demo/app.html` (pantalla de app), `demo/ingreso.html` y `demo/sitio.html`. El marcado de ahí se puede copiar tal cual. Variables y cuidados de cada app: `apps/ADOPCION.md`.

## Qué hay

| Archivo | Para qué |
|---|---|
| `css/patio.css` | Todo: tokens, base y componentes. Alcanza solo. |
| `css/tailwind.css` | Importa `patio.css` y agrega las utilidades `bg-pui-*`, `text-pui-*`, `rounded-pui-*`… para Tailwind 4. |
| `css/fonts.css` + `fonts/` | Inter variable local (dos woff2, licencia OFL). |
| `js/patio.js` | Comportamiento para páginas sin framework: aparecer al deslizar, contadores, cinta, hojas, menús, avisos. |
| `react/` | Componentes para React 19, sin dependencias: `Button`, `IconButton`, `Field`, `Choice`, `Segmented`, `AmountInput`, `NumPad`, `PinDots`, `Combobox`, `Menu`, `Sheet`, `Confirm`, `toast` + `Toaster`, `Alert`, `Badge`, `Empty`, `SkeletonRows`, `Progress`, `Money`, `AppIcon`. Son opcionales: las clases alcanzan. |
| `iconos/`, `iconos.json` | Ícono de cada app, caja de 48, `currentColor`. |
| `tokens.json` | Todos los valores, para lo que no puede leer CSS. |
| `src/`, `build.mjs` | La fuente. Los archivos de `css/` se generan, no se editan. |

Copiá la carpeta dentro del repo (por ejemplo `src/patio-ui/`), sin editarla: así se puede reemplazar por una versión nueva. Lo particular de cada app va en su propio CSS.

## Cómo se instala

**Next o Vite con Tailwind 4**

```css
/* globals.css */
@import "tailwindcss";
@import "./patio-ui/css/tailwind.css";
```
```ts
// layout.tsx o main.tsx, no desde el CSS: así las rutas de las fuentes se resuelven bien
import "./patio-ui/css/fonts.css";
```

**HTML puro**

```html
<link rel="stylesheet" href="/patio-ui/css/fonts.css">
<link rel="stylesheet" href="/patio-ui/css/patio.css">
<script src="/patio-ui/js/patio.js"></script> <!-- en el head y sin defer -->
```

**Tema.** `<html data-theme="light | dark | auto">`. Sin atributo es claro. `auto` sigue al sistema. Si tu app hoy sigue al sistema cuando no hay preferencia guardada, poné `data-theme="auto"`. No hace falta `dark:` de Tailwind: los tokens cambian solos.

## Tres trampas que ya encontramos

1. **CSS suelto le gana a las capas.** Todo lo que esté fuera de `@layer` pisa al kit. Reglas como `* { border-color: black }`, `body {…}` o `button {…}` hay que borrarlas o meterlas en `@layer base`. Afecta a Yumi y a Motormec.
2. **No uses el `theme.css` de la referencia tal cual.** Define `--spacing-4: 4px`, y en Tailwind 4 eso convierte `p-4` de 16 px en 4 px, además de pisar `--radius-lg` y `--text-sm`. Por eso acá todo lleva `pui`.
3. **`tailwind-merge` borra tamaños.** Cree que `text-pui-sm` y `text-pui-fg` son lo mismo. Configuralo:
   ```ts
   extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["pui-xs","pui-sm","pui-md","pui-lg","pui-xl","pui-2xl","pui-3xl","pui-4xl","pui-display-0","pui-display-1","pui-display-2","pui-display-3"] }] } } })
   ```

## Las reglas

**Color**
- El lima `accent` es la acción principal: una sola por vista, siempre con texto bosque, nunca blanco. No es color de texto ni de adorno sobre blanco.
- Lo elegido (ficha, casilla, interruptor, fecha) va en tinta `ink` con texto lima. El destino activo de la navegación va en bruma `mist`.
- Nunca dos botones rellenos con peso juntos: principal + con borde. El secundario en bruma va suelto.
- Rojo es error, vencido o borrar. Amarillo es atención. Azul es información. Verde abeto es éxito e ingreso de plata.
- El color nunca va solo: siempre con palabra, signo o ícono.
- Categorías (listas, rubros, avatares, gráficos): `data-tint="1"` a `"9"`, en ese orden. Están probadas para daltonismo. En gráficos poné rótulos visibles o una tabla: el 5 (sol) tiene poco contraste sobre blanco.

**Tipografía**
- Títulos en Inter 600, oración normal. Nada de rótulos chicos en mayúsculas con tracking.
- `pui-display` (Inter Black, mayúsculas) es de los sitios, el ingreso y algún logro. No se usa en pantallas de trabajo.
- Cuerpo de 16 en apps y 18 en sitios. Mínimo 12. Los campos nunca bajan de 16, si no iOS hace zoom.
- Todo monto lleva `pui-money` o `pui-num`. Ingreso en verde y con `+`. Gasto en color normal y sin signo. Saldo negativo en rojo y con `−`.

**Forma**
- Radios: 6 casilla, 10 campo, 16 tarjeta y fila, 28 hoja y panel grande, píldora para botones, fichas y navegación.
- Tarjetas planas: con línea fina o de color. La sombra es solo para lo que flota.
- Aire entre bloques de 24 a 32 en apps. Preferí filas sin caja antes que muchas tarjetas.

**Estructura**
- Menos de 1024: `pui-topbar` + `pui-tabbar` (3 a 5 destinos, rótulos de hasta 11 letras) y, si hay más, «Más» abre una hoja. Desde 1024: `pui-side`. Con `pui-app--rail`, entre 768 y 1023 aparece la barra angosta.
- Los formularios abren en `pui-modal`: hoja desde abajo en celular, caja centrada en escritorio. Si es largo, `pui-modal--full`. El pie con la acción queda siempre visible.
- El detalle abre en `pui-panel` o al costado con `pui-split`.

**Estados.** Cada pantalla que trae datos resuelve cinco: cargando (`pui-skel` con la forma real), vacío (`pui-empty`, una acción), error (`pui-empty--error` con «Reintentar»), sin permiso y listo. Lo que se puede deshacer no pide confirmación: se hace y se avisa con «Deshacer».

**Movimiento.** En apps, 120 a 320 ms y solo para explicar un cambio. En sitios, 560 a 900 ms al entrar en pantalla. Con «reducir movimiento» se apaga solo.

**Textos.** Español rioplatense con voseo, oración normal, sin signos de exclamación. Los botones dicen qué hacen: «Guardar cambios», no «Aceptar».

## Clases

| Grupo | Clases |
|---|---|
| Texto | `pui-display` (`--0 --1 --3 --tight --plain`) · `pui-title` (`--screen --lg --sm --xs`) · `pui-text` (`--lg --sm --xs`) · `pui-lead` · `pui-muted` · `pui-subtle` · `pui-link` · `pui-money` (`--in --neg --off --lg --hero`) · `pui-num` · `pui-delta` · `pui-kbd` · `pui-sr` |
| Botones | `pui-btn` (`--primary --secondary --outline --neutral --ghost --ink --danger --danger-soft --link`, `--sm --lg --xl --block --busy`) · `pui-iconbtn` · `pui-dot` · `pui-actions` · `pui-quick` + `pui-action` |
| Formularios | `pui-form` · `pui-field` (`__label __opt __hint __error`) · `pui-input` · `pui-select` · `pui-group` · `pui-search` · `pui-amount` · `pui-check` · `pui-radio` · `pui-switch` · `pui-choice` (`--end --card`) · `pui-seg` (`--block --lg --accent`) · `pui-stepper` · `pui-chip` (`--soft --add`) · `pui-tags` · `pui-copy` · `pui-drop` · `pui-range` · `pui-otp` |
| Datos | `pui-card` (`--fog --mist --forest --lime --lg --flush`) · `pui-stat` · `pui-list` + `pui-row` · `pui-table` (`--cards`) · `pui-dl` · `pui-badge` · `pui-avatar` · `pui-progress` · `pui-ring` · `pui-prop` · `pui-legend` · `pui-timeline` · `pui-swatch` · `pui-count` |
| Estructura | `pui-app` · `pui-side` · `pui-navitem` · `pui-fold` · `pui-account` · `pui-topbar` · `pui-tabbar` + `pui-tab` · `pui-fab` · `pui-main` · `pui-page` · `pui-pagehead` · `pui-toolbar` · `pui-tabs` · `pui-period` · `pui-split` · `pui-appmark` · `pui-switcher` |
| Capas | `pui-modal` · `pui-panel` · `pui-scrim` · `pui-menu` + `pui-option` · `pui-combo` · `pui-tooltip` · `pui-toaster` + `pui-toast` · `pui-cmd` |
| Estados | `pui-alert` · `pui-banner` · `pui-spinner` · `pui-skel` · `pui-empty` · `pui-steps` · `pui-done` |
| Particulares | `pui-pad` · `pui-pin` · `pui-st` (`data-status="todo doing blocked done"`) · `pui-prio` · `pui-due` · `pui-auth` |
| Sitios | `pui-sitebar` · `pui-hero` · `pui-band` · `pui-wrap` · `pui-duo` · `pui-mosaic` + `pui-tile` · `pui-marquee` · `pui-faq` · `pui-foot` · `data-reveal` · `data-words` · `data-count` |

Los estados salen de los atributos correctos, no de clases: `aria-current="page"`, `aria-pressed`, `aria-selected`, `aria-checked`, `aria-expanded`, `aria-invalid`, `disabled`, y el `data-state` de Radix. Si el componente es accesible, ya se ve bien.

**Secciones invertidas.** `pui-on-forest`, `pui-on-lime` o las variantes `--forest` y `--lime` de tarjeta cambian los tokens adentro: cualquier componente toma solo el color correcto.

**Tu app ya tiene sus variables.** Lo más rápido es apuntarlas a las del kit y recién después cambiar pantalla por pantalla:

```css
:root { --bg: var(--pui-bg); --fg: var(--pui-fg); --muted: var(--pui-fg-2); --border: var(--pui-line); --accent: var(--pui-accent); --danger: var(--pui-danger); }
```

## Íconos

- De interfaz: Lucide, trazo de 2, 20 o 24 px. Un solo juego por app.
- De la app: `iconos/<app>.svg` dentro de `pui-appmark` (baldosa bosque, glifo lima).

## Colores para copiar

Para páginas sueltas que no pueden cargar el CSS (sin conexión, correos, `themeColor`, manifiesto).

| Token | Claro | Oscuro |
|---|---|---|
| `bg` | #ffffff | #11140f |
| `bg-soft` | #f4f6f2 | #171b14 |
| `surface` | #ffffff | #1c2019 |
| `fog` | #e8ebe6 | #262b22 |
| `fog-2` | #d9ded5 | #343a2f |
| `fg` | #0e0f0c | #f3f6f0 |
| `fg-2` | #454745 | #c8cec3 |
| `fg-3` | #5b5e5a | #a3aa9d |
| `fg-off` | #868685 | #737a6e |
| `ink` | #163300 | #9fe870 |
| `ink-hover` | #28500a | #b9f295 |
| `on-ink` | #9fe870 | #163300 |
| `accent` | #9fe870 | #9fe870 |
| `accent-hover` | #8cdd5a | #b5f190 |
| `accent-press` | #7ccd49 | #c9f7ac |
| `on-accent` | #163300 | #163300 |
| `mist` | #e2f6d5 | #25381a |
| `mist-2` | #cfeeba | #304923 |
| `on-mist` | #163300 | #c5f2a5 |
| `line` | rgb(14 15 12 / .12) | rgb(255 255 255 / .14) |
| `line-strong` | #868685 | #7f867a |
| `hover` | rgb(22 51 0 / .06) | rgb(255 255 255 / .07) |
| `press` | rgb(22 51 0 / .12) | rgb(255 255 255 / .13) |
| `scrim` | rgb(14 15 12 / .46) | rgb(0 0 0 / .62) |
| `danger` | #cb272f | #ff9ea2 |
| `danger-hover` | #ad1f27 | #ffb8bb |
| `on-danger` | #ffffff | #3b0508 |
| `danger-soft` | #fbe7e8 | #44181c |
| `on-danger-soft` | #a01c24 | #ffb9bc |
| `ok` | #054d28 | #a9e788 |
| `ok-soft` | #e2f6d5 | #21361a |
| `on-ok-soft` | #054d28 | #bdeca2 |
| `warn` | #ffd23f | #ffd23f |
| `on-warn` | #3d2c00 | #3d2c00 |
| `warn-soft` | #fff2c7 | #3c3212 |
| `on-warn-soft` | #614700 | #ffe08c |
| `info` | #0b4c72 | #93d1f1 |
| `info-soft` | #dff0f9 | #133243 |
| `on-info-soft` | #0b4c72 | #aedcf5 |
| `toast` | #0e0f0c | #f3f6f0 |
| `on-toast` | #ffffff | #0e0f0c |
| `toast-accent` | #9fe870 | #22500a |
| `toast-danger` | #ff9ea2 | #cb272f |
| `seg-on` | #ffffff | #434a3c |
