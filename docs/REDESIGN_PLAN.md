# Plan de rediseño de Aprende Fácil

## Decisiones aprobadas

### Organización del repositorio

Durante el MVP se conserva la estructura actual:

- frontend en la raíz;
- backend dentro de `backend/`.

La reorganización física a una carpeta `frontend/` no forma parte de este
rediseño.

### Disposición de la constelación

Los tres nodos principales se muestran de izquierda a derecha:

`Diagnostica → Refuerza → Demuestra`

Refuerza permanece en el centro.

Los puntos débiles activos orbitan visualmente alrededor de Refuerza.

### Puntos débiles

- Pueden originarse en Diagnostica o Demuestra.
- Se consolidan mediante un identificador estable de concepto.
- Los puntos activos se representan en la constelación.
- Los puntos resueltos se conservan en SQLite, pero dejan de representarse.
- Seleccionar un punto débil abre Refuerza enfocado en ese subtema.

### PDF

- El usuario puede cargar un PDF en Diagnostica.
- El sistema extrae texto y detecta tema y subtemas.
- El usuario confirma los subtemas antes de generar preguntas.
- No se guarda el archivo PDF completo en SQLite.
- Se pueden guardar nombre, tamaño, hash y resultados derivados.

### Adaptación

La fuente de verdad es un perfil estructurado, no un prompt persistente.

El perfil incluye:

- tema;
- subtemas;
- fortalezas;
- debilidades;
- dominio estimado por subtema;
- respuestas diagnósticas;
- intentos de evaluación;
- revisiones de flashcards.

Los prompts se construyen temporalmente a partir de ese perfil.

## Estados de sesión

* `diagnostic_pending`
* `diagnostic_in_progress`
* `reinforcement_available`
* `reinforcement_in_progress`
* `assessment_available`
* `assessment_in_progress`
* `reinforcement_required`
* `support_recommended`
* `paused`
* `completed`

## Transiciones de sesión

1. Nueva sesión:

   `diagnostic_pending`

2. Inicio de Diagnostica:

   `diagnostic_pending → diagnostic_in_progress`

3. Diagnostica completada:

   `diagnostic_in_progress → reinforcement_available`

4. Inicio de Refuerza:

   `reinforcement_available → reinforcement_in_progress`

5. Refuerza completado:

   `reinforcement_in_progress → assessment_available`

6. Inicio de Demuestra:

   `assessment_available → assessment_in_progress`

7. Resultado mayor o igual a 80 %:

   `assessment_in_progress → completed`

8. Resultado menor a 80 % y menos de tres fallos consecutivos:

   `assessment_in_progress → reinforcement_required`

9. Refuerzo Delta completado:

   `reinforcement_required → assessment_available`

10. Tercer fallo consecutivo:

    `assessment_in_progress → support_recommended`

11. El usuario pausa desde la pantalla de soporte:

    `support_recommended → paused`

12. El usuario reanuda:

    `paused → support_recommended`

13. El usuario elige explícitamente intentar nuevamente:

    `support_recommended → reinforcement_required`

14. El usuario decide estudiar otro tema:

    Se crea una nueva sesión en `diagnostic_pending`. La sesión anterior no se
    reinicia ni se elimina.

El contador de fallos consecutivos:

* empieza en cero en una sesión nueva;
* aumenta con cada Demuestra desaprobada;
* no se reinicia al completar Refuerzo Delta;
* se reinicia al aprobar Demuestra.

## Recuperación ante doble fallo de PDF

Si no se detectan subtemas útiles localmente y Gemini no está disponible:

* no generar preguntas;
* mostrar un error claro;
* conservar únicamente borrador y metadatos permitidos;
* permitir entrada manual de tema y subtemas;
* permitir reintentar;
* permitir seleccionar un tema local de demostración;
* evitar cualquier estado de carga indefinido.

## Gestión del estado del cliente

La API y SQLite son la fuente de verdad para sesiones, progreso, respuestas,
dominio e intentos.

El frontend utilizará un store en memoria para estado efímero:

* dialog activo;
* paso visible;
* selección no enviada;
* flashcard volteada;
* solicitud en curso;
* lectura y dictado.

Antes o durante la fase 7B debe introducirse `js/state/store.js`.

El store debe:

* exponer lectura del estado;
* aceptar acciones explícitas;
* notificar cambios a renderizadores;
* evitar mutaciones directas;
* no depender de `localStorage`;
* mantener separados el estado persistente y el estado puramente visual.

Los renderizadores deben:

* actualizar regiones específicas;
* utilizar referencias DOM estables;
* usar delegación de eventos;
* usar `textContent` para contenido externo;
* evitar listeners duplicados y HTML generado directamente desde datos del LLM.


## Requisitos mínimos para completar Refuerza

El estudiante debe:

- abrir la explicación;
- revisar el ejemplo;
- responder al menos cinco flashcards;
- completar dos ejercicios guiados.

## Persistencia propuesta

Nuevas entidades:

- `learning_sessions`
- `stage_progress`
- `subtopic_mastery`
- `assessment_attempts`
- `assessment_questions`
- `assessment_answers`
- `flashcards`
- `flashcard_reviews`

Las tablas antiguas deben conservarse.

## Estrategia de implementación

La implementación se divide en fases independientes. Una fase no debe
introducir trabajo perteneciente a fases posteriores.

Cada fase debe terminar con:

- validaciones;
- revisión del diff;
- prueba manual relevante;
- lista de limitaciones;
- aprobación antes de continuar.


## Decisiones adicionales aprobadas

### Temas arbitrarios y fallback

Con Gemini disponible, Diagnostica puede trabajar con temas arbitrarios.

Sin Gemini:

* el usuario puede guardar un borrador;
* puede reintentar;
* puede seleccionar un tema local de demostración;
* no se generan preguntas ficticias para temas fuera del catálogo local.

### Contrato de preguntas

Las preguntas generadas por IA se validan en backend.

Antes de finalizar un intento, el frontend recibe únicamente:

* identificador;
* subtema;
* enunciado;
* opciones sin marcas de corrección.

La respuesta correcta, las explicaciones y las justificaciones de distractores
permanecen en backend y SQLite.

### Tutor contextual

El Tutor IA es transversal y separado de los tres nodos.

Durante Demuestra se limita a aclarar instrucciones y no puede resolver
preguntas.

### Refuerzo Delta

Un intento fallido no reemplaza el contenido inicial de Refuerza.

Se crea una sección adicional llamada `Tutoría de errores`, vinculada al
intento correspondiente.

### Límite del ciclo

Después de tres intentos fallidos consecutivos, la sesión pasa a
`support_recommended` y deja de redirigir automáticamente a Refuerza.

### Retroalimentación posterior

Demuestra siempre termina en una vista de resultados.

Si el estudiante falla, la vista muestra:

* puntuación;
* subtemas afectados;
* confusiones conceptuales detectadas;
* botón `Repasar errores en Refuerza`.

No muestra inmediatamente una tabla completa de respuestas correctas.

## Plan de fases

### Fase 1 — Separar la lógica de Three.js

#### Objetivo

Extraer la administración de la escena 3D desde `js/main.js` hacia un módulo
independiente, sin modificar todavía el aspecto ni el comportamiento de la
aplicación.

#### Archivos previstos

* `js/main.js`
* `js/scene/constellation.js`

Codex debe justificar cualquier archivo adicional antes de modificarlo.

#### Incluye

* escena;
* cámara;
* renderer;
* OrbitControls;
* iluminación;
* fondo estelar;
* raycasting;
* manejo de resize;
* loop de animación;
* funciones necesarias para crear, seleccionar y actualizar nodos.

#### No incluye

* reemplazo de los nodos actuales;
* dialogs;
* Diagnostica;
* Refuerza;
* Demuestra;
* cambios en Gemini;
* cambios en PDF;
* cambios en el backend;
* cambios en SQLite;
* migraciones;
* dependencias nuevas.

#### Criterios de aceptación

* la aplicación conserva temporalmente su apariencia actual;
* la interacción existente continúa funcionando;
* la escena se inicializa desde el módulo nuevo;
* existe un solo loop de animación;
* no se duplican event listeners;
* no aparecen errores nuevos en consola;
* `backend/` permanece intacto.

---

### Fase 2 — Tres nodos y dialog accesible

#### Objetivo

Reemplazar la navegación actual por tres nodos principales:

1. Diagnostica.
2. Refuerza.
3. Demuestra.

Los identificadores internos serán:

* `diagnostic`
* `reinforcement`
* `assessment`

#### Disposición

Los nodos se mostrarán horizontalmente:

`Diagnostica → Refuerza → Demuestra`

Colores:

* Diagnostica: ámbar;
* Refuerza: azul;
* Demuestra: verde.

#### Incluye

* tres nodos principales;
* esfera, halo y etiqueta;
* conexiones entre los nodos;
* selección mediante raycasting;
* estado bloqueado para Refuerza y Demuestra;
* un único `<dialog>` provisional;
* encabezado y borde del dialog con el color del nodo;
* alternativa DOM navegable mediante teclado;
* cierre con Escape;
* restauración del foco al elemento que abrió el dialog;
* indicación textual del estado además del color.

#### Elementos que deben retirarse de la pantalla principal

* vista línea;
* vista espiral;
* filtro de categorías;
* búsqueda de nodos;
* leyenda correspondiente a los nodos antiguos.

#### No incluye

* integración nueva con Gemini;
* PDF dentro de Diagnostica;
* preguntas diagnósticas;
* teoría personalizada;
* flashcards;
* ejercicios;
* evaluación final;
* persistencia nueva;
* modificaciones funcionales del backend.

#### Criterios de aceptación

* únicamente se muestran los tres nodos principales;
* Diagnostica puede seleccionarse mediante mouse y teclado;
* Refuerza y Demuestra comunican que están bloqueados;
* el dialog abre, cierra y restaura correctamente el foco;
* los paneles conservan el color correspondiente al nodo;
* no aparecen errores nuevos en consola;
* no se añaden dependencias;
* el backend permanece sin cambios funcionales.


## Estado de implementación

| Fase | Descripción                                     | Estado      |
| ---- | ----------------------------------------------- | ----------- |
| 0    | Inspección y baseline                           | Completada  |
| 1    | Separar Three.js                                | Completada  |
| 2    | Tres nodos y dialog accesible                   | Completada  |
| 3    | Gemini en backend                               | Completada  |
| 4    | Migraciones y sesiones SQLite                   | Completada  |
| 5    | Completar Diagnostica                           | En progreso |
| 6    | Nodos dinámicos de debilidades                  | Pendiente   |
| 7A   | Refuerzo inicial                                | Pendiente   |
| 7B   | Flashcards y práctica guiada                    | Pendiente   |
| 8A   | Demuestra y evaluación backend                  | Pendiente   |
| 8B   | Resultados, Refuerzo Delta y límite de intentos | Pendiente   |
| 9    | Tutor contextual y controles de voz             | Pendiente   |
| 10   | Integración, accesibilidad y evaluación final   | Pendiente   |

Los estados permitidos son:

* `Pendiente`
* `En progreso`
* `Completada`
* `Bloqueada`

Una fase sólo puede marcarse como completada después de cumplir sus criterios
de aceptación, revisar el diff y confirmar sus cambios en Git.

---

### Fase 3 — Trasladar Gemini al backend

#### Objetivo

Eliminar toda exposición de la API key y hacer que el frontend se comunique
con Gemini exclusivamente mediante el backend Express.

#### Archivos previstos

* `backend/server.js`
* `backend/.env.example`
* `backend/services/gemini.js`
* `js/llm-client.js`
* `index.html`
* posiblemente `js/main.js`

Codex debe justificar cualquier archivo adicional antes de modificarlo.

#### Incluye

* lectura de `GEMINI_API_KEY` únicamente desde `backend/.env`;
* variable configurable `GEMINI_MODEL`;
* servicio backend dedicado para Gemini;
* endpoint backend para solicitudes del frontend;
* validación básica de entradas;
* manejo controlado de errores;
* eliminación del modal de API key;
* eliminación de claves almacenadas en `localStorage`;
* conversión de `js/llm-client.js` en cliente de la API propia;
* conservación del fallback local cuando Gemini no esté configurado;
* creación de `backend/.env.example` sin secretos.

#### No incluye

* preguntas diagnósticas definitivas;
* extracción o análisis nuevo de PDF;
* contenido de Refuerza;
* flashcards;
* Demuestra;
* migraciones SQLite;
* cambios en el modelo de sesiones;
* dependencias nuevas sin autorización.

#### Criterios de aceptación

* ninguna clave aparece en HTML o JavaScript del frontend;
* ninguna clave se guarda en `localStorage` o `sessionStorage`;
* el frontend no llama directamente a los servidores de Gemini;
* las solicitudes de IA pasan por el backend;
* la ausencia de `GEMINI_API_KEY` activa un fallback controlado;
* los errores del proveedor no bloquean la interfaz;
* no se imprimen secretos en terminal, logs o respuestas HTTP;
* no se añaden dependencias sin autorización;
* el código modificado pasa las verificaciones aplicables.

---

### Fase 4 — Migraciones y sesiones SQLite

Crear migraciones aditivas y versionadas para sesiones, progreso por etapa,
subtemas, intentos, preguntas, respuestas, flashcards y revisiones, sin
eliminar las tablas o datos anteriores.

---


### Fase 5 — Completar Diagnostica

#### Objetivo

Consolidar el flujo ya implementado sin reescribir las partes funcionales.

#### Incluye

* temas arbitrarios mediante Gemini;
* fallback local honesto;
* tema escrito;
* PDF;
* detección de dos a cuatro subtemas;
* confirmación editable;
* cuatro preguntas;
* clave de respuesta protegida en backend;
* evaluación backend;
* perfil estructurado;
* persistencia;
* reanudación;
* desbloqueo de Refuerza.

#### Criterios de aceptación

* un tema arbitrario funciona con Gemini;
* un tema fuera del catálogo no finge funcionar sin Gemini;
* un PDF produce entre dos y cuatro subtemas útiles;
* se generan exactamente cuatro preguntas;
* la clave no aparece en la respuesta previa al envío;
* recargar a mitad del proceso restaura la pregunta y respuestas;
* no se crean sesiones duplicadas;
* Refuerza queda disponible;
* Demuestra permanece bloqueado.
* si fallan extracción e IA, el usuario puede pasar a entrada manual;
* no queda bloqueado en un estado de carga;
* ningún texto externo se inserta mediante `innerHTML`.
---

### Fase 6 — Nodos dinámicos de debilidades

#### Objetivo

Representar las debilidades activas alrededor de Refuerza.

#### Incluye

* lectura de debilidades persistidas;
* identificadores estables;
* posiciones deterministas;
* máximo visual razonable;
* alternativa DOM;
* apertura de Refuerza enfocada en el subtema;
* desaparición visual al resolver una debilidad.

#### Criterios de aceptación

* no se duplican al recargar;
* no cambian arbitrariamente de posición;
* son accesibles por teclado;
* no se eliminan del historial;
* no degradan la legibilidad de los tres nodos principales.

---

### Fase 7A — Refuerzo inicial

#### Objetivo

Crear contenido inicial focalizado en las debilidades diagnosticadas.

#### Incluye

* objetivo personalizado;
* teoría breve;
* ejemplo resuelto;
* error frecuente;
* persistencia del contenido;
* reutilización al recargar;
* generación mediante backend y fallback local controlado.

#### No incluye

* Demuestra;
* Refuerzo Delta;
* tutor global;
* voz.

---

### Fase 7B — Flashcards y práctica guiada

#### Incluye

* entre cinco y ocho flashcards;
* frente y reverso;
* `La sabía`, `Dudé`, `No la sabía`;
* repetición adaptativa;
* persistencia de confianza y revisiones;
* dos ejercicios guiados;
* pista;
* segundo intento;
* retroalimentación inmediata;
* requisitos de finalización de Refuerza.
* crear el store de estado efímero si todavía no existe;
* el estado de volteo de una tarjeta es efímero;
* confianza y revisiones son persistentes;
* cambiar de tarjeta no registra nuevos listeners;
* recargar recupera el progreso desde el backend.

#### Criterios de aceptación

Demuestra se desbloquea únicamente cuando se cumplen los requisitos mínimos de
Refuerza.

---

### Fase 8A — Demuestra

#### Objetivo

Implementar una evaluación final de cinco preguntas con corrección backend.

#### Incluye

* generación de cinco preguntas;
* cobertura de debilidades y subtemas;
* distractores basados en errores frecuentes;
* explicación interna por distractor;
* presentación de una pregunta por vez;
* ocultamiento de la clave;
* guardado de respuestas;
* corrección en backend;
* aprobación con cuatro de cinco.

---

### Fase 8B — Resultados y Refuerzo Delta

#### Incluye

* vista de resultados obligatoria;
* puntuación;
* fortalezas;
* conceptos fallados;
* explicación de la confusión;
* `Reportar pregunta confusa`;
* `Repasar errores en Refuerza`;
* creación de Tutoría de errores;
* preservación de la teoría inicial;
* nuevo intento;
* contador de fallos consecutivos;
* estado `support_recommended` después del tercer fallo;
* animación Demuestra → Refuerza compatible con reducción de movimiento.

#### Criterios de aceptación
* el tercer fallo no redirige automáticamente a Refuerza;
* `paused → support_recommended`;
* sólo una acción explícita produce `support_recommended → reinforcement_required`;
* iniciar otro tema crea una sesión nueva;
* el contador no se reinicia con Refuerzo Delta;
* reportar una pregunta no cambia automáticamente la puntuación.

---

### Fase 9 — Tutor contextual y voz

#### Incluye

* botón global `Tutor IA`;
* panel separado de los nodos;
* contexto de sesión y nodo activo;
* restricciones durante Demuestra;
* lectura mediante navegador;
* TTS remoto opcional mediante backend;
* dictado;
* detener lectura;
* detener dictado;
* estados accesibles;
* eliminación de controles técnicos visibles al estudiante.

---

### Fase 10 — Integración y evaluación

#### Incluye

* recorrido con tema escrito;
* recorrido con PDF;
* recorrido sin Gemini;
* aprobación;
* fallo y Refuerzo Delta;
* tres fallos consecutivos;
* reanudación;
* teclado;
* lector de pantalla;
* reducción de movimiento;
* móvil;
* errores de red;
* prevención de doble envío;
* auditoría de secretos;
* limpieza de código muerto;
* actualización de README e informe.
* doble fallo de PDF;
* pausa después del tercer fallo;
* reanudación hacia support_recommended;
* reintento explícito;
* creación de una sesión para otro tema;
* auditoría del store;
* detección de listeners duplicados;
* verificación de que contenido externo no utiliza innerHTML.