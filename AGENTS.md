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

El frontend está actualmente en la raíz:

- `index.html`
- `css/styles.css`
- `js/main.js`
- `js/data.js`
- `js/llm-client.js`

El backend está en:

- `backend/server.js`
- `backend/db.js`
- `backend/schema.sql`
- `backend/package.json`

No asumir que existe una carpeta `frontend/`.
No mover el frontend a otra carpeta salvo que una tarea lo solicite
explícitamente.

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

Si el estudiante obtiene menos de 80 % en Demuestra:

`Demuestra → Refuerza`

No debe volver a Diagnostica dentro de la misma sesión.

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

## Diagnostica

- Acepta un tema escrito o un PDF opcional.
- La IA identifica el tema y los subtemas.
- El usuario debe confirmar o corregir los subtemas detectados.
- Se generan exactamente cuatro preguntas diagnósticas.
- Las preguntas se presentan una por una.
- El resultado debe almacenarse como datos estructurados:
  fortalezas, debilidades, dominio por subtema y respuestas.
- No guardar únicamente un prompt generado.

## Refuerza

Debe utilizar el perfil estructurado de la sesión e incluir:

- teoría breve y focalizada;
- un ejemplo resuelto;
- entre cinco y ocho flashcards adaptativos;
- dos ejercicios guiados;
- retroalimentación inmediata.

Los flashcards deben guardar:

- confianza declarada;
- número de revisiones;
- último momento de revisión;
- subtema relacionado.

## Demuestra

- Contiene exactamente cinco preguntas.
- No mostrar las respuestas correctas hasta finalizar el intento.
- Se aprueba con un resultado mayor o igual a 80 %.
- Si no aprueba:
  - conservar el intento;
  - actualizar las debilidades;
  - generar nuevo contenido de Refuerza;
  - volver a habilitar Refuerza.
- Si aprueba, marcar la sesión como completada.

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

## Definición de terminado

Una fase está terminada únicamente cuando:

* cumple sus criterios de aceptación;
* no introduce secretos en el frontend;
* mantiene el backend anterior salvo cambios solicitados;
* conserva los datos existentes;
* pasa las verificaciones aplicables;
* el diff no contiene cambios ajenos al alcance;
* se documentan las limitaciones pendientes.
