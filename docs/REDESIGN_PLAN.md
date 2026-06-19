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

## Estados de una sesión

- `diagnostic_pending`
- `diagnostic_in_progress`
- `reinforcement_available`
- `reinforcement_in_progress`
- `assessment_available`
- `assessment_in_progress`
- `reinforcement_required`
- `completed`

## Transiciones

1. Nueva sesión:
   `diagnostic_pending`

2. El usuario inicia Diagnostica:
   `diagnostic_in_progress`

3. Responde cuatro preguntas:
   `reinforcement_available`

4. Completa los requisitos mínimos de Refuerza:
   `assessment_available`

5. Inicia Demuestra:
   `assessment_in_progress`

6. Obtiene 80 % o más:
   `completed`

7. Obtiene menos de 80 %:
   `reinforcement_required`

8. Completa el nuevo refuerzo:
   `assessment_available`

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


## Fases inmediatas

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
* Diagnóstico;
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

1. Diagnóstico.
2. Refuerza.
3. Demuestra.

Los identificadores internos serán:

* `diagnostic`
* `reinforcement`
* `assessment`

#### Disposición

Los nodos se mostrarán horizontalmente:

`Diagnóstico → Refuerza → Demuestra`

Colores:

* Diagnóstico: ámbar;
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
* PDF dentro de Diagnóstico;
* preguntas diagnósticas;
* teoría personalizada;
* flashcards;
* ejercicios;
* evaluación final;
* persistencia nueva;
* modificaciones funcionales del backend.

#### Criterios de aceptación

* únicamente se muestran los tres nodos principales;
* Diagnóstico puede seleccionarse mediante mouse y teclado;
* Refuerza y Demuestra comunican que están bloqueados;
* el dialog abre, cierra y restaura correctamente el foco;
* los paneles conservan el color correspondiente al nodo;
* no aparecen errores nuevos en consola;
* no se añaden dependencias;
* el backend permanece sin cambios funcionales.
