# Aprende Fácil — instrucciones para agentes

## Objetivo del producto

Aprende Fácil es una aplicación educativa adaptativa que utiliza una
constelación Three.js como navegación principal y un backend Express con
SQLite para almacenar sesiones, progreso, respuestas e información de
personalización.

El rediseño funcional está documentado en:

- `docs/REDESIGN_PLAN.md`

Antes de implementar una fase, leer este archivo y respetar su alcance.

## Estructura actual del repositorio

El proyecto utiliza HTML, CSS y JavaScript modular. No utiliza React, JSX ni
un framework de componentes.

Frontend actual:

* `index.html`
* `css/styles.css`
* `js/main.js`
* `js/data.js`
* `js/llm-client.js`
* `js/scene/constellation.js`

Backend actual:

* `backend/server.js`
* `backend/db.js`
* `backend/schema.sql`
* `backend/migrations/`
* `backend/repositories/sessions.js`
* `backend/services/gemini.js`
* `backend/services/diagnostic.js`

No crear archivos `.jsx`, componentes React ni introducir un framework sin
autorización expresa.

El proyecto debe ejecutarse con la versión definida en `.nvmrc`. Antes de
realizar pruebas:

```bash
nvm use
```

## Flujo principal de aprendizaje

La interfaz debe utilizar tres nodos principales:

1. Diagnostica
   - ID interno: `diagnostic`
   - Color: ámbar

2. Refuerza
   - ID interno: `reinforcement`
   - Color: azul

3. Demuestra
   - ID interno: `assessment`
   - Color: verde

Flujo principal:

`Diagnostica → Refuerza → Demuestra`

Si el estudiante obtiene menos de 80 % en Demuestra y todavía no ha alcanzado tres fallos consecutivos: 

`Demuestra → Refuerza` 

Al tercer fallo consecutivo: 
`Demuestra → support_recommended` 

No debe volver automáticamente a Diagnostica dentro de la misma sesión. 

Si el estudiante decide estudiar otro tema, debe crearse una sesión nueva en `diagnostic_pending`. La sesión anterior y su historial no deben eliminarse ni reiniciarse.

## Reglas visuales

- No eliminar Three.js ni sustituir la constelación por un dashboard
  convencional.
- Mantener tres nodos principales fijos.
- Utilizar una disposición estable de izquierda a derecha:
  Diagnostica, Refuerza y Demuestra.
- Los puntos débiles activos aparecen como nodos secundarios alrededor de
  Refuerza.
- Las posiciones de los nodos secundarios deben ser deterministas y estables.
- Al seleccionar un punto débil se abre Refuerza enfocado en ese subtema.
- Cada nodo conserva su color en el encabezado, borde, icono y botón principal
  de su panel.
- No depender exclusivamente del color para comunicar estados.

## Reglas de interacción y accesibilidad

- Al seleccionar un nodo debe abrirse un `<dialog>` 2D accesible sobre la
  escena.
- El dialog debe:
  - mover el foco al abrirse;
  - cerrarse con Escape;
  - devolver el foco al elemento que lo abrió;
  - incluir título accesible;
  - impedir interacción accidental con el fondo.
- Debe existir una alternativa DOM navegable mediante teclado para seleccionar
  los tres nodos.
- No crear dialogs anidados.
- El chat debe mostrarse dentro del dialog activo o como panel asociado.

## Gestión del estado en el frontend

SQLite y la API del backend son la fuente de verdad para el estado persistente.

El frontend puede mantener en memoria únicamente estado efímero de interfaz,
por ejemplo:

- dialog y sección activos;
- pregunta visible;
- alternativa seleccionada todavía no enviada;
- flashcard volteada;
- solicitud en curso;
- estado de lectura o dictado.

Reglas:

- introducir un store pequeño y centralizado cuando las fases interactivas lo
  necesiten, preferentemente en `js/state/store.js`;
- modificar el estado mediante acciones explícitas;
- evitar variables globales dispersas;
- los módulos no deben mutar directamente el estado de otros módulos;
- restaurar el estado persistente desde el backend al recargar;
- no usar `localStorage` como fuente principal de las sesiones;
- registrar listeners una sola vez;
- preferir delegación de eventos;
- actualizar únicamente la región de interfaz afectada;
- no reconstruir toda la pantalla por cada interacción;
- no insertar contenido del usuario, PDF o LLM mediante `innerHTML`;
- utilizar `textContent` y creación segura de elementos DOM;
- limitar `innerHTML` a plantillas estáticas controladas por el proyecto.

## Capacidad de IA y fallback

Aprende Fácil admite temas arbitrarios solamente cuando el proveedor de IA del
backend está disponible.

Cuando Gemini no está configurado o falla:

* no fingir que se ha generado contenido para cualquier tema;
* mostrar claramente que la IA no está disponible;
* permitir guardar el borrador;
* permitir reintentar;
* ofrecer únicamente temas incluidos en el catálogo local de demostración;
* no convertir silenciosamente un tema arbitrario en otro tema local.

Toda comunicación con el proveedor debe realizarse desde el backend.

Los prompts deben residir en `backend/services/` y no en el frontend.

Las respuestas del modelo deben:

* solicitarse como JSON estricto;
* validarse en backend;
* normalizarse cuando sea seguro;
* sustituirse por fallback cuando no cumplan el contrato;
* nunca utilizarse directamente sin validación.

## Diagnostica

Diagnostica acepta:

1. un tema escrito;
2. un PDF opcional.

### Tema escrito

* validar y normalizar el texto;
* crear o recuperar una sesión;
* solicitar a la IA un tema normalizado y entre dos y cuatro subtemas;
* permitir al usuario editar, agregar o eliminar subtemas;
* no generar preguntas antes de la confirmación.

### PDF

* extraer texto en el navegador;
* no enviar ni guardar el archivo binario;
* no guardar base64 o blob;
* ignorar metadatos, encabezados repetidos, pies de página y números de página
  cuando sea posible;
* detectar título, encabezados y fragmentos relevantes;
* limitar el número de páginas y caracteres procesados mediante constantes
  configurables;
* enviar al backend solamente título, encabezados y fragmentos seleccionados;
* guardar únicamente nombre, tamaño, hash y resultados derivados;
* solicitar confirmación antes de generar preguntas.

Si la extracción local no obtiene entre dos y cuatro subtemas útiles, Gemini
debe proponerlos a partir de los fragmentos seleccionados.

### Doble fallo de PDF

Si la extracción local no obtiene entre dos y cuatro subtemas útiles y Gemini
tampoco está disponible:

- no generar preguntas;
- no mantener la interfaz indefinidamente en estado de carga;
- mostrar un mensaje que indique que fallaron la extracción local y el servicio
  de IA;
- conservar únicamente el borrador y los metadatos permitidos;
- permitir introducir manualmente el tema y entre dos y cuatro subtemas;
- permitir reintentar el análisis;
- permitir elegir un tema del catálogo local de demostración;
- no sustituir silenciosamente el contenido por otro tema.

### Preguntas diagnósticas

* generar exactamente cuatro preguntas;
* utilizar cuatro alternativas por pregunta;
* ofrecer además la acción `No lo sé`;
* relacionar cada pregunta con un subtema;
* mostrar una pregunta por vez;
* no mostrar el resultado definitivo antes de responder las cuatro;
* guardar preguntas y respuestas;
* producir fortalezas, debilidades y dominio preliminar por subtema;
* desbloquear Refuerza al terminar;
* mantener Demuestra bloqueado.

La estimación diagnóstica es evidencia inicial, no una medición psicométrica
definitiva.

## Integridad de preguntas y respuestas

Las respuestas correctas, explicaciones y justificaciones de distractores no
deben entregarse al frontend antes de finalizar un intento.

El backend debe:

* almacenar o mantener la clave de respuesta;
* entregar al frontend una versión saneada de cada pregunta;
* recibir las respuestas seleccionadas;
* calcular el resultado;
* devolver retroalimentación solamente cuando corresponda.

El frontend no debe decidir por sí solo si una respuesta es correcta.

## Refuerza

Refuerza conserva dos tipos de contenido:

1. Refuerzo inicial.
2. Refuerzo Delta o Tutoría de errores.

El refuerzo inicial no debe borrarse ni sobrescribirse después de un intento
fallido.

El Refuerzo Delta:

* se vincula al intento de Demuestra que lo originó;
* contiene únicamente los conceptos fallados;
* explica la confusión asociada al distractor seleccionado;
* genera un ejemplo diferente;
* genera flashcards y ejercicios focalizados;
* se conserva al recargar;
* no se regenera innecesariamente.

Refuerza debe incluir:

* teoría breve;
* un ejemplo resuelto;
* entre cinco y ocho flashcards;
* dos ejercicios guiados;
* retroalimentación inmediata.

Para completar Refuerza, el estudiante debe:

* abrir la teoría;
* revisar el ejemplo;
* responder al menos cinco flashcards;
* completar dos ejercicios guiados.

## Demuestra

Demuestra contiene exactamente cinco preguntas.

Las preguntas deben:

* cubrir todos los puntos débiles activos;
* representar los demás subtemas cuando sea posible;
* utilizar distractores basados en errores conceptuales frecuentes;
* incluir una justificación interna para cada distractor;
* no revelar la clave ni las justificaciones antes de finalizar.

Se aprueba con cuatro o cinco respuestas correctas.

Después de cada intento siempre debe mostrarse una pantalla de resultados.

### Si aprueba

* marcar la sesión como `completed`;
* mostrar puntuación;
* mostrar fortalezas;
* conservar el intento;
* ofrecer estudiar otro tema o revisar resultados.

### Si no aprueba

Siempre se debe:

* conservar el intento;
* incrementar el contador de fallos consecutivos;
* mostrar los subtemas que requieren refuerzo;
* describir la confusión conceptual sin entregar inmediatamente una lista
  completa de respuestas correctas;
* actualizar las debilidades persistidas.

Si es el primer o segundo fallo consecutivo:

* crear un Refuerzo Delta;
* mostrar `Repasar errores en Refuerza`;
* cambiar la sesión a `reinforcement_required`;
* actualizar visualmente el enlace Demuestra → Refuerza.

Si es el tercer fallo consecutivo:

* cambiar directamente la sesión a `support_recommended`;
* no redirigir automáticamente a Refuerza;
* permitir pausar;
* permitir `Intentar nuevamente` mediante una acción explícita;
* permitir copiar un resumen para un docente o tutor;
* permitir comenzar otro tema mediante una sesión nueva.


## Tutor contextual y voz

El Tutor IA es una herramienta transversal, no un cuarto nodo.

Debe abrirse mediante un control separado de la constelación.

Puede utilizar:

* tema actual;
* etapa activa;
* subtemas;
* debilidades;
* contenido visible;
* historial resumido de la sesión.

No debe alterar progreso ni respuestas salvo una acción explícita.

Durante Demuestra:

* no puede responder las preguntas;
* no puede indicar la alternativa correcta;
* no puede revelar pistas específicas sobre la clave;
* puede aclarar instrucciones o vocabulario.

Controles de voz:

* `Leer contenido`;
* `Detener lectura`;
* `Dictar`;
* `Detener dictado`.

La lectura automática debe estar desactivada por defecto.

El estado de lectura y reconocimiento debe comunicarse mediante texto y
`aria-live`.

La temperatura del modelo y otros parámetros técnicos no deben mostrarse en la
interfaz normal del estudiante.

## Estados de sesión y transiciones críticas

Estados válidos:

- `diagnostic_pending`
- `diagnostic_in_progress`
- `reinforcement_available`
- `reinforcement_in_progress`
- `assessment_available`
- `assessment_in_progress`
- `reinforcement_required`
- `support_recommended`
- `paused`
- `completed`

Reglas críticas:

- `support_recommended → paused` sólo ocurre por decisión del usuario;
- al reanudar una sesión pausada desde soporte, utilizar
  `paused → support_recommended`;
- no utilizar `paused → reinforcement_required` automáticamente;
- `support_recommended → reinforcement_required` sólo ocurre cuando el usuario
  elige explícitamente `Intentar nuevamente`;
- elegir otro tema crea una sesión nueva en `diagnostic_pending`;
- la sesión anterior no debe reiniciarse ni eliminarse;
- el backend debe validar las transiciones persistentes.

El contador de fallos consecutivos:

- empieza en cero en cada sesión nueva;
- aumenta después de cada intento de Demuestra desaprobado;
- no se reinicia al completar Refuerzo Delta;
- se reinicia únicamente al aprobar Demuestra.

## Coste, latencia e idempotencia

* No regenerar contenido al recargar la página.
* Reutilizar preguntas y contenido ya persistidos.
* Generar Refuerzo Delta solamente para los errores nuevos o todavía activos.
* Evitar llamadas repetidas al proveedor al presionar dos veces un botón.
* Desactivar temporalmente acciones mientras una solicitud está en curso.
* Utilizar identificadores de sesión e intento para evitar duplicados.
* Cachear únicamente contenido no sensible y siguiendo las reglas del proyecto.

## Reporte de preguntas

Demuestra debe ofrecer una acción secundaria:

`Reportar pregunta confusa`

El reporte debe guardar:

* sesión;
* intento;
* pregunta;
* alternativa seleccionada;
* comentario opcional;
* fecha.

Reportar una pregunta no modifica automáticamente la puntuación.

## Movimiento y accesibilidad de la constelación

Cuando Demuestra devuelve al estudiante a Refuerza, la conexión puede utilizar
una animación breve y color de advertencia.

Debe existir una alternativa sin animación para:

```css
@media (prefers-reduced-motion: reduce)
```

El cambio también debe anunciarse textualmente; nunca debe depender solamente
del movimiento o color.

## Seguridad

- La API key de Gemini sólo puede existir en `backend/.env`.
- No guardar claves en `localStorage`, `sessionStorage`, JavaScript del
  frontend, HTML, logs o SQLite.
- El frontend sólo puede comunicarse con Gemini mediante endpoints del backend.
- No incluir `.env`, archivos SQLite ni secretos en Git.
- No imprimir secretos en la terminal ni en el diff.
- Proporcionar `backend/.env.example` únicamente con nombres de variables.

## Persistencia

- No eliminar ni reemplazar la base SQLite existente.
- Los cambios de esquema deben ser aditivos y versionados.
- Utilizar migraciones o `PRAGMA user_version`.
- Preservar los datos anteriores.
- No mezclar el progreso antiguo de seis nodos con las nuevas sesiones.
- Los datos antiguos pueden conservarse como legado sin mapear puntuaciones.

La persistencia debe soportar, cuando las fases correspondientes lo requieran:

- ciclos de Refuerzo inicial;
- ciclos de Refuerzo Delta;
- vínculo entre Refuerzo Delta e intento de Demuestra;
- contador de fallos consecutivos;
- reportes de preguntas;
- recuperación de etapa, intento y progreso activos.

Si la migración actual no permite estas operaciones, Codex debe detenerse,
justificar una migración aditiva nueva y esperar autorización antes de crearla.

## Control de cambios

- Trabajar únicamente en la rama actual.
- No cambiar a `main`.
- No ejecutar `reset --hard`, `clean -fd`, force push o rebase destructivo.
- No añadir dependencias sin autorización.
- No eliminar funcionalidades fuera del alcance de la fase.
- No realizar refactorizaciones generales durante una tarea funcional.
- Realizar cambios pequeños y comprobables.
- Antes de editar, indicar los archivos que serán modificados.
- Al terminar, mostrar:
  - resumen de cambios;
  - archivos modificados;
  - verificaciones realizadas;
  - problemas pendientes;
  - `git diff --stat`.
- No crear commits ni hacer push salvo petición explícita.

## Validaciones mínimas

Para los archivos JavaScript del frontend modificados:

```bash
node --input-type=module --check < js/main.js
node --input-type=module --check < js/data.js
node --input-type=module --check < js/llm-client.js
```

Para los archivos JavaScript del backend modificados:

```bash
node --check backend/server.js
node --check backend/db.js
```

Ejecutar únicamente los comandos correspondientes a los archivos modificados.
Ejecutar `node --check` sobre cada archivo JavaScript del backend modificado o
creado durante la fase.

Para instalar y ejecutar el backend:

```bash
npm --prefix backend install
npm --prefix backend run dev
```

Al levantar el backend:

* realizar una comprobación básica;
* no eliminar ni sobrescribir la base existente;
* detener el servidor al finalizar la prueba.

Cuando se modifique la interfaz:

* comprobar que la página carga sin errores en consola;
* comprobar selección mediante mouse;
* comprobar selección mediante teclado;
* comprobar apertura y cierre del dialog;
* comprobar restauración del foco;
* comprobar diseño en escritorio y viewport móvil.
* comprobar que no se duplican listeners;
* comprobar que el contenido externo no se inserta mediante `innerHTML`;
* comprobar que las acciones pendientes deshabilitan temporalmente sus botones;
* comprobar que una doble pulsación no crea sesiones, intentos o contenido
  duplicado.

## Definición de terminado

Una fase está terminada únicamente cuando:

* cumple sus criterios de aceptación;
* no introduce secretos en el frontend;
* mantiene el backend anterior salvo cambios solicitados;
* conserva los datos existentes;
* pasa las verificaciones aplicables;
* el diff no contiene cambios ajenos al alcance;
* se documentan las limitaciones pendientes.
