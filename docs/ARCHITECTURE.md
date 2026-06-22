# Arquitectura de Aprende Fácil

## 1. Propósito

Este documento describe la arquitectura técnica de **Aprende Fácil**, una aplicación educativa adaptativa que utiliza una constelación tridimensional como mecanismo principal de navegación.

El flujo pedagógico se organiza en tres etapas:

```text
Diagnostica → Refuerza → Demuestra
```

La aplicación combina:

* una interfaz web basada en HTML, CSS, JavaScript modular y Three.js;
* un backend Express;
* persistencia local mediante SQLite;
* generación de contenido educativo mediante Gemini;
* mecanismos locales de demostración cuando el proveedor de IA no está disponible;
* interacción mediante texto, lectura en voz alta y dictado.

Este documento cubre:

* componentes del sistema;
* responsabilidades de frontend y backend;
* comunicación entre capas;
* persistencia y migraciones;
* flujo de sesiones;
* integración con IA;
* seguridad;
* decisiones arquitectónicas;
* limitaciones conocidas.

La instalación, configuración y ejecución de pruebas se documentarán en `SETUP_AND_TESTING.md`. Los principios de interacción, usabilidad, accesibilidad y voz se documentarán en `IHC.md`.

---

## 2. Objetivos arquitectónicos

La arquitectura de Aprende Fácil busca cumplir los siguientes objetivos:

1. Mantener una interfaz visual diferenciada mediante Three.js sin depender de la escena 3D para la accesibilidad.
2. Mantener las claves y llamadas a proveedores externos fuera del navegador.
3. Utilizar SQLite como fuente de verdad para sesiones, respuestas, progreso y contenido generado.
4. Conservar el historial de aprendizaje entre recargas.
5. Evitar la regeneración innecesaria de contenido y el consumo repetido de la API.
6. Corregir evaluaciones exclusivamente en el backend.
7. Permitir que los componentes de Diagnostica, Refuerza, Demuestra y Tutor evolucionen de manera independiente.
8. Preservar los datos mediante migraciones aditivas.
9. Proporcionar estados de error y mecanismos de reintento cuando la IA no esté disponible.
10. Mantener una implementación académica comprensible, sin introducir frameworks innecesarios.

---

## 3. Vista general del sistema

```mermaid
flowchart LR
    U[Estudiante] --> UI[Frontend web]

    subgraph Browser[Navegador]
        UI --> Scene[Constelación Three.js]
        UI --> Dialogs[Dialogs y controles DOM]
        UI --> Store[Store de estado efímero]
        UI --> Client[Cliente HTTP]
        UI --> Voice[Web Speech API]
        UI --> PDF[PDF.js]
    end

    Client -->|HTTP / JSON| API[Backend Express]

    subgraph Backend[Backend Node.js]
        API --> SessionService[Servicios de sesión]
        API --> DiagnosticService[Servicio de Diagnostica]
        API --> ReinforcementService[Servicio de Refuerza]
        API --> AssessmentService[Servicio de Demuestra]
        API --> TutorService[Tutor contextual]
        API --> TTSService[Servicio TTS]

        DiagnosticService --> GeminiService[Cliente Gemini]
        ReinforcementService --> GeminiService
        AssessmentService --> GeminiService
        TutorService --> GeminiService

        SessionService --> Repositories[Repositorios]
        DiagnosticService --> Repositories
        ReinforcementService --> Repositories
        AssessmentService --> Repositories
    end

    Repositories --> DB[(SQLite)]
    GeminiService --> Gemini[Google Gemini]
    TTSService --> ElevenLabs[ElevenLabs opcional]
```

---

## 4. Estilo arquitectónico

Aprende Fácil utiliza una arquitectura cliente-servidor local con separación por capas.

### 4.1. Capa de presentación

Se ejecuta en el navegador y contiene:

* escena Three.js;
* controles HTML;
* dialogs accesibles;
* formularios;
* navegación por teclado;
* controles de voz;
* renderizado del progreso;
* estado efímero de interfaz.

### 4.2. Capa de aplicación

Se ejecuta en Express y contiene:

* rutas HTTP;
* validación de solicitudes;
* reglas de transición entre etapas;
* coordinación de servicios;
* manejo de errores;
* saneamiento de respuestas.

### 4.3. Capa de dominio

Contiene la lógica asociada a:

* sesiones de aprendizaje;
* diagnóstico;
* refuerzo inicial;
* Refuerzo Delta;
* intentos de evaluación;
* tutoría contextual;
* reportes de preguntas;
* progreso y dominio por subtema.

### 4.4. Capa de persistencia

Utiliza repositorios que encapsulan las operaciones sobre SQLite.

El frontend no accede directamente a la base de datos.

### 4.5. Integraciones externas

La comunicación con Gemini y proveedores TTS se realiza exclusivamente desde el backend.

---

## 5. Estructura principal del repositorio

```text
ihc-aprende-facil/
├── index.html
├── css/
│   └── styles.css
├── js/
│   ├── main.js
│   ├── data.js
│   ├── llm-client.js
│   ├── state/
│   │   └── store.js
│   └── scene/
│       └── constellation.js
├── backend/
│   ├── server.js
│   ├── db.js
│   ├── schema.sql
│   ├── package.json
│   ├── migrations/
│   │   ├── 001_structured_sessions.sql
│   │   ├── 002_reinforcement_cycles.sql
│   │   ├── 003_post_assessment.sql
│   │   └── 004_repair_assessment_failure_streak.js
│   ├── repositories/
│   │   ├── sessions.js
│   │   ├── reinforcement.js
│   │   └── assessment.js
│   ├── services/
│   │   ├── gemini.js
│   │   ├── diagnostic.js
│   │   ├── reinforcement.js
│   │   ├── assessment.js
│   │   └── tutor.js
│   └── tests/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SETUP_AND_TESTING.md
│   ├── IHC.md
│   └── REDESIGN_PLAN.md
├── AGENTS.md
├── README.md
└── .nvmrc
```

La lista representa los componentes arquitectónicos principales. Algunos archivos auxiliares pueden variar durante el desarrollo.

---

## 6. Arquitectura del frontend

### 6.1. `index.html`

Define la estructura semántica base de la aplicación:

* contenedor de la escena;
* navegación alternativa de los nodos;
* dialogs;
* formularios de Diagnostica;
* paneles de Refuerza y Demuestra;
* Tutor IA;
* regiones `aria-live`;
* controles de voz.

El HTML conserva elementos navegables mediante teclado independientemente de la escena 3D.

### 6.2. `css/styles.css`

Centraliza:

* diseño visual;
* colores de cada etapa;
* layouts responsivos;
* estilos de dialogs;
* estados de error, éxito y carga;
* estilos de foco;
* reducción de movimiento;
* tarjetas, ejercicios y resultados.

Los colores no constituyen el único medio para expresar estado. Se complementan con etiquetas textuales como:

* Disponible;
* En progreso;
* Completado;
* Bloqueado;
* Apoyo recomendado.

### 6.3. `js/scene/constellation.js`

Encapsula la escena Three.js.

Sus responsabilidades incluyen:

* creación de la escena;
* renderizado de nodos;
* interacción mediante puntero;
* movimiento de cámara;
* conexiones entre etapas;
* nodos secundarios de debilidades;
* actualización visual de estados;
* animación de rutas;
* adaptación a reducción de movimiento.

La escena no contiene reglas de negocio ni decide el progreso del estudiante.

### 6.4. `js/main.js`

Actúa como controlador principal de la interfaz.

Coordina:

* apertura y cierre de dialogs;
* flujo de Diagnostica;
* carga y renderizado de Refuerza;
* flashcards y ejercicios;
* intentos de Demuestra;
* Refuerzo Delta;
* Tutor IA;
* lectura y dictado;
* sincronización con el backend;
* actualización de la escena;
* restauración de sesiones.

Aunque actualmente concentra gran parte de la orquestación, la lógica de negocio persistente permanece en el backend.

### 6.5. `js/llm-client.js`

Funciona como cliente de la API propia.

No se conecta directamente con Gemini.

Sus responsabilidades incluyen:

* construir solicitudes HTTP;
* enviar datos JSON;
* interpretar errores;
* exponer métodos de dominio;
* mantener separado el código de red del renderizado.

Ejemplos de operaciones:

* crear o recuperar sesiones;
* iniciar Diagnostica;
* responder preguntas;
* generar Refuerzo;
* registrar flashcards;
* iniciar Demuestra;
* responder evaluaciones;
* consultar al Tutor.

### 6.6. `js/state/store.js`

Mantiene estado efímero de interfaz.

Ejemplos:

* alternativa seleccionada;
* solicitud pendiente;
* flashcard visible;
* tarjeta volteada;
* paneles abiertos;
* estado de lectura;
* estado de dictado;
* mensajes del Tutor.

El store no reemplaza a SQLite.

Una recarga debe recuperar el estado persistente desde el backend.

---

## 7. Arquitectura del backend

### 7.1. `backend/server.js`

Es el punto de entrada de Express.

Sus responsabilidades principales son:

* configurar middlewares;
* habilitar comunicación local mediante CORS;
* validar parámetros básicos;
* publicar rutas bajo `/api`;
* transformar errores de dominio en respuestas HTTP;
* conectar rutas con servicios y repositorios.

El servidor no debe contener prompts extensos ni consultas SQL complejas.

### 7.2. Servicios

Los servicios contienen reglas de aplicación y coordinación.

#### Servicio de Diagnostica

Gestiona:

* análisis del tema;
* análisis derivado de PDF;
* normalización de subtemas;
* generación de cuatro preguntas;
* validación de respuestas del modelo;
* generación de fortalezas y debilidades;
* transición hacia Refuerza.

#### Servicio de Refuerza

Gestiona:

* Refuerzo inicial;
* teoría breve;
* ejemplos resueltos;
* flashcards;
* ejercicios guiados;
* requisitos de finalización;
* persistencia de actividades;
* Refuerzo Delta.

#### Servicio de Demuestra

Gestiona:

* creación de intentos;
* generación de cinco preguntas;
* cobertura de debilidades;
* corrección en backend;
* resultados;
* puntuación;
* umbral de aprobación;
* contador de fallos;
* soporte recomendado;
* reportes de preguntas.

#### Servicio de Tutor

Gestiona:

* contexto de la sesión;
* etapa actual;
* debilidades;
* contenido visible;
* historial resumido;
* restricciones durante Demuestra.

Durante una evaluación en progreso, el Tutor no puede revelar la respuesta correcta ni proporcionar pistas específicas sobre la alternativa válida.

#### Servicio Gemini

Gestiona:

* clave privada;
* modelo configurable;
* timeout;
* envío de prompts;
* JSON estructurado;
* errores del proveedor;
* fallback controlado.

### 7.3. Repositorios

Los repositorios encapsulan SQL y persistencia.

Sus responsabilidades incluyen:

* insertar y consultar sesiones;
* actualizar estados;
* conservar intentos;
* guardar respuestas;
* almacenar preguntas;
* guardar ciclos de Refuerzo;
* evitar duplicados;
* recuperar contenido persistido;
* registrar reportes.

Los servicios no deben depender de detalles internos del esquema más allá de la interfaz proporcionada por los repositorios.

---

## 8. Persistencia SQLite

SQLite constituye la fuente de verdad del sistema.

La base predeterminada se almacena en:

```text
backend/aprende_facil.sqlite
```

La ruta puede reemplazarse mediante:

```text
APRENDE_FACIL_DB_PATH
```

### 8.1. Entidades principales

La persistencia estructurada incluye, entre otras, las siguientes entidades:

* estudiantes;
* sesiones de aprendizaje;
* progreso por etapa;
* dominio por subtema;
* intentos de evaluación;
* preguntas;
* respuestas;
* ciclos de Refuerzo;
* contenido de Refuerzo;
* flashcards;
* revisiones;
* reportes de preguntas.

### 8.2. Sesiones

Cada tema se gestiona dentro de una sesión independiente.

Una sesión conserva:

* estudiante;
* tema;
* fuente;
* estado;
* subtemas;
* progreso;
* intentos;
* debilidades;
* contenido generado;
* fecha de creación y actualización.

Estudiar otro tema debe crear una sesión nueva. No debe sobrescribir el historial de una sesión anterior.

### 8.3. Migraciones

Las migraciones utilizan:

```sql
PRAGMA user_version;
```

Versiones actuales:

| Versión | Propósito                                                  |
| ------: | ---------------------------------------------------------- |
|       1 | Sesiones y progreso estructurado                           |
|       2 | Ciclos y contenido de Refuerza                             |
|       3 | Evaluación posterior, soporte y reportes                   |
|       4 | Reparación aditiva de `assessment_attempts.failure_streak` |

Las migraciones deben:

* ejecutarse en orden;
* preservar registros;
* utilizar transacciones;
* evitar recreaciones destructivas innecesarias;
* validar claves foráneas;
* ser idempotentes frente a bases ya actualizadas.

La migración 004 existe para reparar bases marcadas como versión 3 que no contenían la columna `failure_streak`.

---

## 9. Máquina de estados de aprendizaje

Los estados persistentes de una sesión son:

```text
diagnostic_pending
diagnostic_in_progress
reinforcement_available
reinforcement_in_progress
assessment_available
assessment_in_progress
reinforcement_required
support_recommended
paused
completed
```

```mermaid
stateDiagram-v2
    [*] --> diagnostic_pending

    diagnostic_pending --> diagnostic_in_progress
    diagnostic_in_progress --> reinforcement_available

    reinforcement_available --> reinforcement_in_progress
    reinforcement_in_progress --> assessment_available

    assessment_available --> assessment_in_progress

    assessment_in_progress --> completed: puntuación >= 80 %
    assessment_in_progress --> reinforcement_required: fallo 1 o 2
    assessment_in_progress --> support_recommended: tercer fallo consecutivo

    reinforcement_required --> reinforcement_in_progress
    reinforcement_in_progress --> assessment_available

    support_recommended --> paused: decisión del estudiante
    paused --> support_recommended: reanudar
    support_recommended --> reinforcement_required: intentar nuevamente
```

### 9.1. Reglas principales

* Diagnostica se ejecuta una vez como evidencia inicial de la sesión.
* Refuerzo inicial no se elimina después de un intento fallido.
* Cada fallo genera una Tutoría de errores asociada a su intento.
* Demuestra se aprueba con cuatro o cinco respuestas correctas.
* Los intentos anteriores se conservan.
* El contador de fallos se reinicia únicamente al aprobar.
* Después del tercer fallo se muestra apoyo recomendado.
* No se regresa automáticamente a Diagnostica.
* Un nuevo tema crea una sesión nueva.

---

## 10. Flujo de Diagnostica

```mermaid
sequenceDiagram
    participant U as Estudiante
    participant F as Frontend
    participant B as Backend
    participant G as Gemini
    participant D as SQLite

    U->>F: Escribe tema o selecciona PDF
    F->>F: Extrae texto y metadatos del PDF
    F->>B: Envía tema y contexto seleccionado
    B->>G: Solicita tema y subtemas
    G-->>B: JSON estructurado
    B->>B: Valida y normaliza
    B-->>F: Propuesta editable
    U->>F: Confirma subtemas
    F->>B: Inicia Diagnostica
    B->>G: Solicita cuatro preguntas
    G-->>B: Preguntas y claves internas
    B->>D: Guarda preguntas y respuestas correctas
    B-->>F: Envía preguntas saneadas
    U->>F: Responde
    F->>B: Envía alternativa
    B->>D: Guarda respuesta y calcula perfil
    B-->>F: Devuelve progreso
```

El archivo PDF completo no se guarda en SQLite. Se conservan únicamente:

* nombre;
* tamaño;
* hash;
* título detectado;
* encabezados;
* fragmentos derivados.

---

## 11. Flujo de Refuerza

Refuerza tiene dos tipos de contenido.

### 11.1. Refuerzo inicial

Se genera después de Diagnostica y contiene:

* objetivo;
* explicación breve;
* ejemplo resuelto;
* error frecuente;
* motivo de recomendación;
* entre cinco y ocho flashcards;
* dos ejercicios guiados.

Para completar la etapa se requiere:

* abrir la teoría;
* revisar el ejemplo;
* responder al menos cinco flashcards;
* completar dos ejercicios.

### 11.2. Refuerzo Delta

Se crea después de un intento fallido de Demuestra.

Cada ciclo Delta:

* referencia el intento que lo originó;
* cubre conceptos fallados;
* describe la confusión detectada;
* usa un ejemplo diferente;
* añade flashcards focalizadas;
* añade ejercicios focalizados;
* no sobrescribe el Refuerzo inicial.

---

## 12. Flujo de Demuestra

Demuestra utiliza exactamente cinco preguntas.

El backend:

1. crea o recupera el intento activo;
2. selecciona debilidades y subtemas;
3. solicita preguntas estructuradas;
4. almacena claves y distractores;
5. entrega al navegador una versión saneada;
6. recibe las respuestas;
7. calcula la puntuación;
8. actualiza el estado de la sesión.

### 12.1. Aprobación

```text
4 de 5 = 80 % → aprobado
5 de 5 = 100 % → aprobado
```

Al aprobar:

* la sesión cambia a `completed`;
* se reinicia la racha de fallos;
* se conserva el intento;
* se muestran fortalezas;
* se ofrece estudiar otro tema.

### 12.2. Desaprobación

Primer o segundo fallo:

```text
assessment_in_progress
→ reinforcement_required
→ Refuerzo Delta
→ assessment_available
```

Tercer fallo:

```text
assessment_in_progress
→ support_recommended
```

El estudiante puede pausar, copiar un resumen, comenzar otro tema o elegir explícitamente volver a intentarlo.

---

## 13. Integración con inteligencia artificial

### 13.1. Proveedor

Gemini se utiliza para:

* analizar temas;
* proponer subtemas;
* crear preguntas;
* crear contenido de Refuerza;
* generar flashcards;
* generar ejercicios;
* crear Refuerzo Delta;
* responder como Tutor contextual.

### 13.2. Seguridad de la clave

La clave se lee únicamente desde:

```text
backend/.env
```

Variable:

```text
GEMINI_API_KEY
```

El navegador no recibe la clave.

### 13.3. Respuestas estructuradas

Las operaciones educativas solicitan:

```text
responseMimeType: application/json
```

Las respuestas se validan antes de persistirse o entregarse al frontend.

Una respuesta del modelo puede rechazarse si:

* no es JSON válido;
* tiene una cantidad incorrecta de preguntas;
* contiene opciones duplicadas;
* omite subtemas;
* incluye identificadores inexistentes;
* contiene índices inválidos;
* no cumple longitudes mínimas;
* está incompleta.

### 13.4. Fallback local

El fallback local no pretende simular generación universal.

Cuando Gemini no está disponible:

* se pueden recuperar datos ya persistidos;
* se pueden usar temas del catálogo local;
* se puede guardar un borrador;
* se puede reintentar;
* no se transforma silenciosamente un tema arbitrario en otro.

Para temas fuera del catálogo, la interfaz comunica que la IA no está disponible.

---

## 14. Voz y Tutor contextual

### 14.1. Tutor

El Tutor es transversal y no constituye una cuarta etapa.

Recibe contexto limitado:

* tema;
* etapa;
* debilidades;
* contenido visible;
* historial resumido.

El Tutor no modifica el progreso salvo una acción explícita.

### 14.2. Lectura

La lectura puede utilizar:

* Web Speech API;
* ElevenLabs mediante backend.

La última respuesta del Tutor tiene prioridad como contenido de lectura.

### 14.3. Dictado

El dictado utiliza las capacidades del navegador.

La disponibilidad depende del navegador y del sistema operativo.

### 14.4. Estado efímero

El frontend mantiene temporalmente:

* lectura activa;
* dictado activo;
* audio actual;
* proveedor seleccionado;
* mensajes visibles.

Estos estados no necesitan persistirse en SQLite.

---

## 15. Seguridad

### 15.1. Secretos

No deben incluirse en Git:

* `backend/.env`;
* claves;
* tokens;
* bases SQLite;
* audio temporal;
* `node_modules`.

### 15.2. Corrección de evaluaciones

El frontend nunca recibe antes de finalizar:

* índice correcto;
* respuesta correcta;
* justificación completa de distractores;
* claves internas.

La corrección ocurre en backend.

### 15.3. Contenido externo

El contenido procedente de:

* usuarios;
* PDFs;
* Gemini;
* SQLite;

debe insertarse mediante `textContent` y creación segura de elementos.

`innerHTML` debe limitarse a plantillas controladas por el proyecto.

### 15.4. Validación

El backend valida:

* identificadores;
* estados;
* transiciones;
* cantidades;
* estructura JSON;
* opciones;
* intentos;
* propiedad de recursos.

---

## 16. Decisiones arquitectónicas

### DA-01: conservar Three.js como navegación principal

**Decisión:** mantener la constelación 3D.

**Motivo:** representa visualmente el recorrido y constituye el elemento distintivo del proyecto.

**Consecuencia:** debe existir una alternativa DOM para teclado y tecnologías de asistencia.

---

### DA-02: no utilizar React ni otro framework

**Decisión:** utilizar JavaScript modular.

**Motivo:** el alcance académico no requiere un framework y la base existente ya utiliza módulos ES.

**Consecuencia:** se debe controlar cuidadosamente el estado y evitar listeners duplicados.

---

### DA-03: backend obligatorio para IA

**Decisión:** toda llamada a Gemini se realiza desde Express.

**Motivo:** proteger la clave, centralizar prompts y validar respuestas.

**Consecuencia:** el frontend depende de que el backend esté activo.

---

### DA-04: SQLite como fuente de verdad

**Decisión:** sesiones y progreso persistente se almacenan en SQLite.

**Motivo:** permitir recuperación, trazabilidad e intentos múltiples.

**Consecuencia:** el estado del navegador debe considerarse efímero.

---

### DA-05: corrección exclusiva en backend

**Decisión:** las claves no se envían durante el intento.

**Motivo:** preservar integridad académica.

**Consecuencia:** cada respuesta requiere comunicación con la API.

---

### DA-06: migraciones aditivas

**Decisión:** evolucionar el esquema mediante versiones.

**Motivo:** preservar información existente.

**Consecuencia:** las migraciones ya aplicadas no deben editarse retroactivamente.

---

### DA-07: Refuerzo inicial y Delta separados

**Decisión:** no sobrescribir el contenido inicial.

**Motivo:** conservar trazabilidad y distinguir diagnóstico inicial de errores posteriores.

**Consecuencia:** cada Delta se vincula con un intento.

---

### DA-08: límite de ciclo automático

**Decisión:** detener la redirección automática tras tres fallos.

**Motivo:** evitar un bucle frustrante y sugerir apoyo humano.

**Consecuencia:** nuevos intentos requieren una acción explícita.

---

### DA-09: fallback controlado

**Decisión:** no generar contenido ficticio para temas arbitrarios sin IA.

**Motivo:** evitar presentar material no fundamentado.

**Consecuencia:** algunos flujos requieren reintento o selección de un tema local.

---

### DA-10: Tutor restringido durante Demuestra

**Decisión:** limitar las respuestas del Tutor durante evaluaciones.

**Motivo:** evitar asistencia que invalide la medición.

**Consecuencia:** sólo se permiten aclaraciones de instrucciones y vocabulario.

---

## 17. Propiedades no funcionales

### Accesibilidad

* navegación mediante teclado;
* foco administrado en dialogs;
* cierre mediante `Escape`;
* restauración del foco;
* etiquetas de estado;
* regiones `aria-live`;
* reducción de movimiento;
* alternativa DOM a Three.js.

### Rendimiento

* reutilización de contenido persistido;
* prevención de llamadas duplicadas;
* carga parcial de regiones;
* límite de caracteres y páginas de PDF;
* timeout para proveedores externos.

### Confiabilidad

* transacciones SQLite;
* claves foráneas;
* idempotencia;
* identificadores de solicitud;
* recuperación de intentos;
* validación de respuestas del modelo.

### Mantenibilidad

* separación entre escena, red, servicios y repositorios;
* módulos ES;
* migraciones versionadas;
* pruebas automatizadas;
* documentación por responsabilidad.

---

## 18. Limitaciones conocidas

1. La calidad y disponibilidad para temas arbitrarios depende de Gemini.
2. El reconocimiento de voz depende del navegador.
3. El frontend todavía concentra demasiada orquestación en `main.js`.
4. Algunos endpoints y estructuras heredadas permanecen por compatibilidad.
5. La aplicación utiliza un estudiante de demostración.
6. El sistema no implementa autenticación multiusuario.
7. La estimación diagnóstica no constituye una medición psicométrica validada.
8. La aplicación no sustituye la orientación de un docente.
9. El modo local sólo cubre temas predefinidos.
10. El despliegue actual está orientado a ejecución local.

---

## 19. Evolución recomendada

Prioridades arquitectónicas futuras:

1. dividir `main.js` por etapas;
2. retirar código legado no utilizado;
3. reemplazar el endpoint genérico de IA por operaciones de dominio;
4. introducir reintentos controlados para errores temporales del proveedor;
5. mejorar observabilidad sin registrar secretos;
6. incorporar pruebas de interfaz;
7. añadir autenticación si se amplía a múltiples usuarios;
8. documentar formalmente la API;
9. evaluar un proveedor TTS local;
10. desplegar frontend y backend en un entorno reproducible.

---

## 20. Documentos relacionados

* `README.md`: presentación e inicio rápido.
* `docs/SETUP_AND_TESTING.md`: instalación, configuración, ejecución y pruebas.
* `docs/IHC.md`: usabilidad, accesibilidad, interacción y voz.
* `docs/REDESIGN_PLAN.md`: fases y criterios de aceptación.
* `AGENTS.md`: reglas operativas para asistentes de desarrollo.
