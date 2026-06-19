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
