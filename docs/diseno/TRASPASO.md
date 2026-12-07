# Traspaso del diseño «panal con tiras» a código

Fuente de verdad visual: `docs/diseno/pantallas/*.dc.html` (maquetas de 390x844, CSS en línea). **No se copian tal cual:** se leen para sacar medidas y se implementan con los tokens y componentes reales. El lienzo online (claude.ai/artifact/Yc3ikC9VKTRELrbYZmzagE) ya no hace falta: no lo leas, gasta créditos.

## Reglas para quien implemente (créditos y errores)
1. Una sesión por pieza, Sonnet 5.5 esfuerzo medio, sin subagentes. Lee solo: la sección de la pieza, su HTML, el componente real y su test.
2. Plan de 3 líneas a Carla antes de editar (cambia más de un archivo). Después: test, commit y push, y comprobar el bundle en Vercel (regla de CLAUDE.md).
3. Verificación por pieza: `python tools/probar.py front` y como mucho una captura a escala 0,5 de lo que cambia.
4. Si la maqueta y el código real chocan (otro color, otra medida), manda el **código real y sus tokens**; la maqueta solo fija estructura, espaciado y jerarquía. Anota la diferencia en el commit.
5. Los datos de las maquetas son **de ejemplo** (porcentajes, nombres de temas de Química y Matemáticas, verbos). Nunca se escriben en el código.
6. Textos de la interfaz: las maquetas están en castellano (y algo en catalán). La app es bilingüe: todo texto nuevo va a `i18n` en los dos idiomas, sin literales en los componentes.
7. Sin guiones largos en ningún texto. Mínimo táctil 44 px. Foco visible (`:focus-visible`) en todo botón nuevo.

## Tokens (ya existen en `tokens.css`; no crear otros)
Claro: paper #FBF9F6, card #fff, ink #231D27, ink-2 #554C5A, ink-3 #6F6675, rule #ECE6E9, rule-2 #DAD1D6, lila #B05A8F, lila-ink #8E3F70, lila-soft #F8EEF4, lila-tint #EBD4E2.
Oscuro: paper #17131A, card #221C26, ink #F3EEF4, ink-2 #CFC6D4, ink-3 #A99FAF, rule #352E3A, rule-2 #4A4150, lila #C47AA6, lila-ink #E8B1D2.
Acento por asignatura: Economía #B05A8F, Química #1B998B, Matemáticas #4A6FE3, Català #D9822B (en código sale de `hexes[0].color`). Tipografía Lexend. Hexágono plano: `--hex-flat`.
Texto de acento (porcentaje de tema): claro = acento mezclado 70 % con negro; oscuro = acento 75 % con blanco. Se resuelve con `color-mix`, no con hex fijos.

## Orden de piezas (de menos a más riesgo)
| # | Pieza | Maqueta | Archivos reales |
|---|---|---|---|
| 1 | Barra inferior solo iconos | cualquier `P-tiras-*` | `components/AppHeader.tsx` |
| 2 | Banner: botón de índice | `P-calma-tiras` | `components/PanelAsignatura.tsx`, `panel.css` |
| 3 | Panal con tiras | `P-calma-tiras`, `P-tiras-oscuro`, `-nueva`, `-cargando` | `components/HexMap.tsx`, `hexmap.css`, `tests/HexMap.test.tsx` |
| 4 | Selector de asignatura de cristal | `P-tiras-selector` | `components/AsignaturaSelector.tsx`, `selector.css` |
| 5 | Guía de bienvenida (pasos 1 a 3) | `G-tiras-1..3` | `components/Onboarding.tsx`, `Tooltip.tsx` |
| 6 | Subtema y concepto | `S-subtema`, `S-concepto` | `pages/Subtopic.tsx` |
| 7 | Verbos | `V-*` | comprobar antes si existe esa práctica en el código |

## 1. Barra inferior solo iconos (`AppHeader.tsx`, solo `max-sm`)
- Cápsula flotante: `left/right: 52px`, `bottom: 24px` más `env(safe-area-inset-bottom)`, `padding: 5px`, `border-radius: 30px`, `gap: 2px`.
- Botones: alto mínimo 46 px, `border-radius: 23px`, sin texto, icono de 24 px (trazo 2,1 activo, 1,7 inactivo). La pestaña activa lleva cápsula clara con borde interior blanco y sombra lila suave; color del icono activo = `lila-ink`, inactivo `#4A4150` (oscuro: `#D7CEDC` y activo `#FBE3F1`).
- Cristal: `background: linear-gradient(180deg, rgba(255,255,255,.74), rgba(255,255,255,.36) 52%, rgba(255,255,255,.5))`, `backdrop-filter: blur(26px) saturate(190%)` (prefijo `-webkit-` incluido), sombras internas de brillo y `0 14px 34px rgba(35,29,39,.2)`. Variante oscura en `P-tiras-oscuro` (fondo `rgba(78,66,88,.58)`).
- **Conservar:** `aria-label={t("nav.principal")}` en el `<nav>`, el nombre accesible de cada botón (ahora `aria-label` porque no hay texto), `aria-current="page"` en el activo, el `navRef` y lo que haga con él. Escritorio (`sm` y mayores) no se toca: no está diseñado.
- **No implementar** la barra fina inferior de las maquetas: es el indicador de inicio de iOS, no parte de la app.
- Trampa: si el contenido tiene `padding-bottom` por la barra antigua, reducirlo al alto nuevo (unos 56 px más separación).

## 2. Botón de índice en el banner
- Círculo 44x44, `top: 12px; right: 14px` dentro del banner, fondo `rgba(255,255,255,.16)`, icono de lista de 20 px (`M4 7h3M10 7h10M4 12h3M10 12h10M4 17h3M10 17h10`), `aria-label` «Índice del panal» (i18n).
- Mantener el banner real (degradado, hexágonos decorativos, porcentaje). Las maquetas aproximan el degradado; **no copiar** sus hex.
- **Decisión abierta D1:** qué abre. `T-indice` es el diseño antiguo en árbol, anterior a las tiras. Por defecto: dejar el botón con `onClick` que lleva a un índice mínimo (lista de temas y subtemas que baja hasta la tira elegida con scroll y foco). Carla decide antes de implementar el destino; la pieza 2 puede entregarse con el botón y el destino después.

## 3. Panal con tiras (`HexMap.tsx`)
Sustituye el bloque de subtema (h3, `.big`, `.meta`, `.meter`, lista `.panal` de baldosas) por **una fila-botón por subtema**. Conservar sin cambios de firma: `group()`, `HexMap({hexes,onSelect,onPracticarTema,subtemas})`, el % de subtema del backend con la media como respaldo.
- **Fila:** `<button type="button">` de ancho completo, alto mínimo 64 px, `padding: 8px 0`, borde inferior 1 px `--rule`. Izquierda: nombre del subtema 16 px (una línea, `text-overflow` si no cabe) y debajo la tira. Derecha: `NN %` 15 px peso 600 color `--ink-2`, y chevron de 18 px color `--ink-3`.
- **Tira:** un hexágono mínimo por concepto, 24x27 px, `clip-path` pointy (`polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)`; **ojo:** el hexágono plano de los tokens es otro), separación 4 px, `flex-wrap: wrap` (las maquetas solo prueban hasta 7 conceptos).
- **Color de cada mini hexágono** (acento de la asignatura = `--accent`): 0 % → `--rule-2`; 1 a 39 % → `color-mix(in srgb, var(--accent) 25%, var(--card))`; 40 a 79 % → `... 55% ...`; 80 % o más → `var(--accent)`. Se mezcla contra `--card` (la maqueta usaba blanco fijo, que en oscuro sería un error).
- **Un solo color para toda la asignatura:** se elimina la rotación de matiz por tema (`colorTema`, `--tc`) y los tonos por subtema (`tone`). `colorTema` y `tone` también se usan en `Home.tsx`, `PanelAsignatura.tsx` y `historial/datos.ts`: **no borrarlos**, solo dejar de usarlos en `HexMap.tsx`.
- **Cabecera de tema:** `h2` 18 px peso 600; a la derecha `NN %` 16 px peso 600 con el color de texto de acento; `padding: 18px 0 6px`; borde inferior 1,5 px `--ink`. Se quita el «Tema N» con chip y el rótulo «Dominio».
- **Lista accesible:** cada fila lleva `aria-label` «Nombre del subtema, NN por ciento de dominio» (reutilizar claves i18n existentes `panal.porCientoDominio`); la tira es `aria-hidden`.
- **Conservar:** `data-testid="subtema-pct-{id}"` (en el `NN %` de la fila), `onSelect(subtema_id)` al pulsar la fila, y el orden por tema y subtema.
- **Decisión abierta D2: «Practicar tema».** Las maquetas no lo muestran, pero el código tiene `onPracticarTema` y su test. Por defecto: conservarlo como enlace de texto discreto bajo el título del tema (44 px de alto táctil), sin caja ni sombra. Si Carla prefiere quitarlo, se retira también la prop y su test, y se anota en `docs/ESTADO.md`.
- **Estados:**
  - Asignatura nueva (`P-tiras-nueva`): todo gris, 0 %, y bajo el primer tema un texto y un botón primario «Practicar <nombre del primer tema>» (dinámico, nunca fijo).
  - Cargando (`P-tiras-cargando`): esqueleto con barras y hexágonos grises de `--rule`, sin animación obligatoria (si se anima, respetar `prefers-reduced-motion`).
  - Oscuro (`P-tiras-oscuro`): mismos tokens; revisar que 0 % (`--rule-2` oscuro) se distingue del fondo `--paper`.
- Tests (`tests/HexMap.test.tsx`): se mantienen `renders_zero_percent_hexes_on_first_run` (adaptar al selector de mini hexágono), `click_calls_onSelect_with_subtema`, `practice_button_per_tema_calls_onPracticarTema` (según D2), `keyboard_focus_visible`, `groups_by_tema_and_subtema_in_order`. **Se reescriben:** `fill_level_matches_percent` (el relleno ya no es un nivel, es uno de 4 tonos: probar el tramo) y `subtemas_of_a_tema_share_color_in_different_tones` (ahora: todos los subtemas comparten el mismo color de asignatura). Escribir los tests antes del código (TDD) para el tramo de color y la agrupación.
- Revisar `components/historial/datos.ts`, `Home.tsx` y `PanelAsignatura.tsx`, que importan de `HexMap`: no deben romperse.

## 4. Selector de asignatura de cristal (`AsignaturaSelector.tsx`, `selector.css`)
- Panel: `left/right: 12px`, bajo la cabecera (`top: 70px` en la maqueta; usar la posición real del botón), `padding: 8px`, `border-radius: 26px`, fondo `linear-gradient(160deg, rgba(255,255,255,.74), rgba(255,255,255,.34) 48%, rgba(255,255,255,.52))`, `backdrop-filter: blur(30px) saturate(200%)`, borde 1 px `rgba(255,255,255,.65)`, sombra `0 28px 64px rgba(35,29,39,.30), 0 4px 14px rgba(35,29,39,.10)` más brillos internos. Detrás, un velo de solo `rgba(35,29,39,.16)` para que el desenfoque tenga qué mostrar.
- Opción: alto 64 px, `border-radius: 18px`, hexágono de 38x42 con el % dentro (12,5 px, peso 600, blanco) sobre el color de la asignatura, nombre 17 px peso 600 y debajo «N conceptos · idioma» 13 px `--ink-2`. La activa lleva cápsula más clara, borde interior 1,5 px del color de la asignatura y marca de verificación a la derecha. Separadores `rgba(35,29,39,.08)` entre opciones.
- **Conservar:** `role="listbox"`, `onKeyDown={teclas}`, `aria-selected`, la animación de salida (`asig-sale`) y `prefers-reduced-motion`.
- Trampa: `backdrop-filter` no funciona si un ancestro tiene `overflow`/`filter`/`transform` que crea otro contexto; probar en el navegador. Ofrecer un respaldo sin desenfoque (`@supports not (backdrop-filter: blur(1px))`: fondo `rgba(255,255,255,.92)`). Oscuro: fondo `rgba(78,66,88,.58)` y texto `--ink`.

## 5. Guía de bienvenida (`Onboarding.tsx`, `Tooltip.tsx`)
Cuatro pasos en la maqueta; **implementar 3** (ver D3). Estructura de cada paso: oscurecido `rgba(35,29,39,.66)` con recorte redondeado y borde interior blanco de 3 px sobre el elemento, tarjeta blanca de 22 px de radio con título 21 px peso 600, texto 15 px, indicador de puntos (activo 28 px lila, resto 10 px) y botón primario (tinta con sombra dura lila). «Saltar» arriba a la derecha en blanco.
1. **Una tira por subtema**, sobre la primera fila. Texto: «Cada hexágono es un concepto. Se rellena según lo que dominas. Pulsa una tira para ver su subtema.»
2. **El índice**, sobre el botón del banner. «Todos los temas y subtemas de la asignatura en una lista, para ir directo a donde quieras.» Depende de D1.
3. **Cambiar de asignatura**, sobre el botón de asignatura de la cabecera. «Toca el nombre de la asignatura para pasar a Economía, Química, Matemáticas o Català.»
- **Decisión abierta D3:** el paso 4 («Practicar», sobre un botón «Practicar subtema» de una hoja inferior) apunta a una hoja que **no existe** ni en el lienzo vigente ni en la app: al pulsar una tira se va a la página de subtema (`Subtopic.tsx`). Por defecto: el paso 4 se omite o se reescribe sobre el botón «Practicar este subtema» de `S-subtema`. No inventar la hoja.
- Posiciones: las maquetas las calculan a mano en píxeles; en código el recorte debe medirse con `getBoundingClientRect()` del elemento real (con `ResizeObserver` y recolocar al girar o redimensionar). Foco atrapado en la tarjeta, `Escape` salta, y devolver el foco al terminar. Conservar `ABRIR_GUIA` (reabrir desde Perfil).
- Textos: i18n en castellano y catalán.

## 6 y 7. Subtema, concepto y verbos
Pendientes de plan propio cuando se llegue (no hacer en las piezas anteriores). Antes de empezar 7: comprobar con `grep` si el código tiene práctica de verbos (conjugar, tabla, «quin temps és»); si no existe, es una funcionalidad nueva, no un traspaso, y va a `docs/IDEAS.md`.

## Plantilla de sesión (copiar tal cual al empezar una pieza)
Primer mensaje: «Pieza N de `docs/diseno/TRASPASO.md`. Lee solo esa sección, su maqueta y el componente real. Plan de 3 líneas y espera mi OK.»

Definición de hecho de una pieza (todo verificado en la sesión, nada «debería»):
1. Tests de la pieza escritos primero y en verde (`python tools/probar.py front`, cola de `data/probar-front.txt`).
2. Comprobado en el navegador con el servidor de copia de datos (puerto 8010, nunca el 8002) en móvil 390x844 y en oscuro: una captura a escala 0,5.
3. Sin cambios fuera de los archivos listados en la pieza. Si hace falta tocar otro, parar y avisar.
4. Cierre con Haiku (siguiente apartado), y anotar en `docs/ESTADO.md` solo lo que quede abierto.

## Cierre con Haiku (commit, push y comprobación del despliegue)
Cuando la pieza cumple la definición de hecho, la sesión principal lanza **un** subagente con `Agent` y `model: "haiku"`, con este brief (sustituir `<ARCHIVOS>`, `<AREA>` y `<RESUMEN>`):

> En el repositorio hexaprep, rama `main`. 1) `git status --short` y `git diff --stat`. Si hay archivos fuera de `<ARCHIVOS>`, o que parezcan secretos (`.env*`, claves, `data/`, `*.db`), NO hagas commit y devuelve la lista. 2) `git add` solo de `<ARCHIVOS>`. 3) Commit con mensaje `feat(<AREA>): <RESUMEN en una línea, sin guiones largos>` y la línea final `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 4) `git push`. 5) Espera 90 s y compara el nombre `assets/index-*.js` de `https://hexaprep-app.vercel.app` con el de `frontend/dist/assets`; si difiere, espera 60 s más y repite una vez. 6) Devuelve en 3 líneas: hash del commit, si el push entró y si la web sirve el build nuevo. No edites código ni hagas nada más.

Reglas: el subagente solo hace git y la comprobación. **Los tests los corre la sesión principal antes**, nunca se delegan ni se omiten. Si algo falla, no se empuja. Nunca `--force`, `--no-verify` ni `reset`.

## Qué no está diseñado (no improvisar)
Inicio/Hoy, Historial, Perfil, Guardados, Sugerencias, examen, resultado de sesión general, escritorio y tableta del panal. Si una pieza lo toca, dejar el comportamiento actual y avisar a Carla.

## Datos de ejemplo en las maquetas (no copiar)
Porcentajes y recuentos (38 %, 96 de 252...), temas y subtemas de Química y Matemáticas, verbos (viure, escriure, conèixer), conceptos de Accentuació. Los nombres de Català (Ortografia i accentuació, El nom, l'adjectiu i l'article...) sí salen de `banks/catala/estructura.json`, pero se leen siempre de los datos, nunca fijos.

## DesignSync
No sirve para esto: sincroniza una biblioteca de componentes local hacia un proyecto de sistema de diseño de claude.ai/design (código a diseño, con `/design-sync`), no lleva maquetas a código, y el Claude Design independiente cierra el 14 de diciembre de 2026. No usar.
