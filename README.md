# Aprende Fácil — Constelación 3D de Aprendizaje

**CC451 — Interacción Humano-Computador**

Aprende Fácil es una aplicación educativa experimental que organiza una ruta de aprendizaje adaptativa mediante una constelación tridimensional.

El flujo principal está compuesto por tres etapas:

```text
Diagnostica → Refuerza → Demuestra
```

La aplicación combina una interfaz construida con Three.js, un backend Express, persistencia SQLite, generación de contenido mediante Gemini y funciones opcionales de interacción por voz.

> El proyecto es un prototipo académico en desarrollo. No sustituye una evaluación psicométrica ni la orientación de un docente.

---

## Flujo de aprendizaje

### Diagnostica

* Recibe un tema escrito o contenido derivado de un PDF.
* Permite confirmar entre dos y cuatro subtemas.
* Genera cuatro preguntas diagnósticas.
* Estima fortalezas y conceptos que requieren refuerzo.
* Conserva las respuestas y el perfil inicial en SQLite.

### Refuerza

* Genera contenido adaptado para las debilidades detectadas.
* Presenta objetivos, teoría breve, ejemplos y errores frecuentes.
* Incluye entre cinco y ocho flashcards.
* Incluye dos ejercicios guiados.
* Conserva el progreso y permite continuar después de recargar.

### Demuestra

* Genera cinco preguntas de evaluación.
* Corrige las respuestas exclusivamente en el backend.
* Aprueba la ruta con cuatro o cinco respuestas correctas.
* Crea nuevos intentos sin borrar los anteriores.
* Genera una Tutoría de errores después de un intento fallido.
* Recomienda apoyo adicional después de tres fallos consecutivos.

```text
4 de 5 respuestas = 80 % → ruta aprobada
5 de 5 respuestas = 100 % → ruta aprobada con puntuación perfecta
```

---

## Capturas de la aplicación

### Diagnostica

<p align="center">
  <img
    src="imagenes/diagnostica.png"
    alt="Etapa Diagnostica de Aprende Fácil"
    width="72%"
  >
</p>

### Refuerza

<p align="center">
  <img
    src="imagenes/refuerza1.png"
    alt="Contenido adaptado de la etapa Refuerza"
    width="48%"
  >
  <img
    src="imagenes/refuerza2.png"
    alt="Flashcards y práctica guiada de la etapa Refuerza"
    width="48%"
  >
</p>

### Demuestra

<p align="center">
  <img
    src="imagenes/demuestra.png"
    alt="Evaluación de la etapa Demuestra"
    width="72%"
  >
</p>

### Tutor IA

<p align="center">
  <img
    src="imagenes/tutor-IA.png"
    alt="Tutor IA contextual de Aprende Fácil"
    width="72%"
  >
</p>

---

## Funcionalidades principales

* Constelación 3D desarrollada con Three.js.
* Navegación mediante mouse y alternativa DOM para teclado.
* Flujo Diagnostica–Refuerza–Demuestra.
* Sesiones de aprendizaje persistentes.
* Carga y análisis derivado de archivos PDF.
* Fortalezas y debilidades por subtema.
* Refuerzo inicial persistente.
* Flashcards adaptativas.
* Ejercicios guiados con pista y segundo intento.
* Evaluaciones de cinco preguntas.
* Intentos múltiples.
* Tutoría de errores o Refuerzo Delta.
* Apoyo recomendado después de fallos consecutivos.
* Tutor IA contextual.
* Lectura mediante Web Speech API.
* Dictado según compatibilidad del navegador.
* ElevenLabs como proveedor TTS opcional.
* Migraciones SQLite versionadas.
* Pruebas automatizadas del backend.

---

## Arquitectura resumida

```text
Navegador
├── HTML, CSS y JavaScript modular
├── Three.js
├── PDF.js
├── Web Speech API
├── Store de estado efímero
└── Cliente HTTP
        │
        │ HTTP / JSON
        ▼
Backend Express
├── Servicios de Diagnostica
├── Servicios de Refuerza
├── Servicios de Demuestra
├── Tutor contextual
├── Gemini
├── TTS opcional
└── Repositorios
        │
        ▼
SQLite
```

El frontend no se conecta directamente con Gemini ni con SQLite.

Las claves privadas y la corrección de evaluaciones permanecen en el backend.

---

## Tecnologías

### Frontend

* HTML5.
* CSS3.
* JavaScript con módulos ES.
* Three.js.
* PDF.js.
* Web Speech API.

### Backend

* Node.js 24.
* Express 5.
* SQLite.
* `better-sqlite3`.
* Gemini API.
* `dotenv`.
* `cors`.

### Persistencia y pruebas

* Migraciones mediante `PRAGMA user_version`.
* Pruebas con `node:test`.
* Bases temporales para pruebas aisladas.
* Validación de claves foráneas.

---

## Requisitos rápidos

* Git.
* Node.js 24.x.
* npm.
* Python 3.
* Chrome o Edge recomendados.
* Clave de Gemini para generar contenido de temas arbitrarios.

El repositorio incluye `.nvmrc` con la versión principal recomendada de Node.

---

## Inicio rápido

### 1. Clonar el repositorio

```bash
git clone https://github.com/AlanEspinozaH/IHC-Labo6-AprendeFacil.git
cd IHC-Labo6-AprendeFacil
```

### 2. Instalar dependencias

```bash
npm --prefix backend ci
```

### 3. Crear la configuración privada

Ubuntu:

```bash
cp backend/.env.example backend/.env
```

Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
```

Variables principales:

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash-lite
APRENDE_FACIL_DB_PATH=
```

`backend/.env` no debe añadirse a Git.

### 4. Iniciar el backend

Desde la raíz:

```bash
npm --prefix backend run dev
```

Salida esperada:

```text
Backend Aprende Fácil activo en http://localhost:3001
```

### 5. Iniciar el frontend

Ubuntu:

```bash
python3 -m http.server 5500 --bind 127.0.0.1
```

Windows:

```powershell
py -m http.server 5500 --bind 127.0.0.1
```

Abrir:

```text
http://127.0.0.1:5500
```

El proyecto no tiene un `package.json` en la raíz. Por ello, el comando correcto para iniciar Node desde la raíz es:

```bash
npm --prefix backend run dev
```

---

## Comprobar el backend

```bash
curl -i http://localhost:3001/api/ai/status
```

Con Gemini configurado:

```json
{"ok":true,"configured":true}
```

El valor `configured: true` sólo confirma que existe una clave. No garantiza cuota, permisos, disponibilidad del modelo ni que una respuesta generada cumpla el contrato esperado.

---

## Ejecutar pruebas

Desde la raíz:

```bash
node --test backend/tests/*.test.js
```

Validaciones de sintaxis principales:

```bash
node --check backend/server.js
node --check backend/db.js
node --check backend/services/gemini.js
node --input-type=module --check < js/main.js
git diff --check
```

---

## Documentación

| Documento                                                | Contenido                                                              |
| -------------------------------------------------------- | ---------------------------------------------------------------------- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)           | Arquitectura, componentes, persistencia, estados y decisiones técnicas |
| [`docs/INSTALLATION_TESTING.md`](docs/INSTALLATION_TESTING.md) | Instalación en Ubuntu y Windows 11, configuración, ejecución y pruebas |
| [`docs/Interaction-Human-C.md`](docs/Interaction-Human-C.md)                             | Usabilidad, accesibilidad, VUI, evaluación y principios de interacción |
| [`docs/REDESIGN_PLAN.md`](docs/REDESIGN_PLAN.md)         | Fases, alcance y criterios de aceptación                               |
| [`AGENTS.md`](AGENTS.md)                                 | Reglas operativas para asistentes de desarrollo                        |

---

## Seguridad

* La clave de Gemini sólo debe existir en `backend/.env`.
* El frontend no debe llamar directamente a Gemini.
* Las respuestas correctas de Demuestra permanecen en el backend.
* No deben versionarse archivos `.env`, bases SQLite, `node_modules` ni cachés de audio.
* El contenido externo debe renderizarse mediante mecanismos seguros.
* Las migraciones deben preservar datos existentes.

---

## Limitaciones conocidas

* Los temas arbitrarios requieren que Gemini esté disponible.
* El fallback local sólo cubre contenidos de demostración controlados.
* Algunas solicitudes de generación pueden requerir reintento ante errores temporales del proveedor.
* El reconocimiento de voz depende del navegador.
* La calidad de las voces locales depende del sistema operativo.
* La reducción completa de movimiento todavía requiere revisión.
* La ruta de consolidación cuando Diagnostica no detecta debilidades sigue en revisión.
* El prototipo utiliza actualmente un estudiante de demostración.
* No existe autenticación multiusuario.
* Las pruebas automatizadas de interfaz siguen pendientes.

---

## Prototipo de diseño

[Ver prototipo de Aprende Fácil en Figma](https://www.figma.com/design/zF6fiMKpdjCsF3Wj7RTFZV/proyecto-de-ihc?node-id=98-48&t=5kSstqriQlQlm46X-1)

---

## Estado del proyecto

| Área                     | Estado                 |
| ------------------------ | ---------------------- |
| Constelación Three.js    | Implementada           |
| Diagnostica              | Implementada           |
| Refuerza inicial         | Implementado           |
| Flashcards y práctica    | Implementadas          |
| Demuestra                | Implementado           |
| Intentos múltiples       | Implementados          |
| Tutoría de errores       | Implementada           |
| Apoyo recomendado        | Implementado           |
| Persistencia SQLite      | Implementada           |
| Tutor IA                 | Implementado           |
| Lectura con navegador    | Implementada           |
| TTS remoto               | Opcional               |
| Evaluación con usuarios  | Pendiente o en proceso |
| Despliegue de producción | Pendiente              |

---

## Licencia

Consulta el archivo `LICENSE` incluido en el repositorio.
