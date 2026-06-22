# Diseño de Interacción Humano-Computador de Aprende Fácil

## 1. Propósito

Este documento describe las decisiones de Interacción Humano-Computador utilizadas en **Aprende Fácil**.

Incluye:

* usuarios objetivo;
* tareas principales;
* flujo de interacción;
* principios de usabilidad;
* accesibilidad;
* interacción por voz;
* retroalimentación;
* prevención y recuperación de errores;
* evaluación de usabilidad;
* limitaciones conocidas.

Aprende Fácil es un prototipo académico. No se presenta como una plataforma educativa validada psicométricamente ni como sustituto de un docente.

---

## 2. Usuarios objetivo

### 2.1. Usuario principal

Estudiante universitario que:

* desea aprender o reforzar un tema;
* puede tener conocimientos previos parciales;
* necesita identificar brechas;
* requiere explicaciones y práctica;
* utiliza computadora personal;
* puede abandonar y retomar una sesión.

### 2.2. Usuarios potenciales

* estudiantes con diferentes niveles de experiencia;
* estudiantes que prefieren interacción visual;
* estudiantes que utilizan teclado;
* estudiantes que se benefician de lectura en voz alta;
* docentes o tutores que reciben un resumen de dificultades.

### 2.3. Necesidades principales

* saber qué debe hacer a continuación;
* entender el estado de la ruta;
* recibir retroalimentación clara;
* conservar progreso;
* corregir errores sin reiniciar todo;
* solicitar ayuda;
* utilizar voz de manera opcional;
* reconocer cuándo la IA no está disponible.

---

## 3. Objetivo de experiencia

La experiencia busca que el estudiante comprenda siempre:

```text
Dónde está
Qué debe hacer
Qué ha completado
Qué necesita reforzar
Qué ocurrirá después
```

El flujo principal es:

```text
Diagnostica → Refuerza → Demuestra
```

El Tutor IA funciona como herramienta transversal y no como una etapa adicional.

---

## 4. Modelo conceptual

La constelación representa una ruta de aprendizaje.

Cada nodo tiene un significado estable:

| Nodo        | Función                                      |
| ----------- | -------------------------------------------- |
| Diagnostica | Identificar conocimientos iniciales          |
| Refuerza    | Trabajar brechas detectadas                  |
| Demuestra   | Comprobar dominio                            |
| Tutor IA    | Resolver dudas dentro del contexto permitido |

Los estados utilizan texto y color:

* Bloqueado;
* Disponible;
* En progreso;
* Completado;
* Apoyo recomendado;
* Pausado.

El color refuerza el significado, pero no constituye el único indicador.

---

## 5. Tareas principales

### Tarea 1: iniciar una ruta

1. Abrir Diagnostica.
2. Escribir un tema o seleccionar un PDF.
3. Revisar el tema y los subtemas detectados.
4. Confirmar o editar.
5. Iniciar preguntas.

### Tarea 2: completar Diagnostica

1. Responder cuatro preguntas.
2. Utilizar `No lo sé` cuando corresponda.
3. Revisar fortalezas.
4. Revisar debilidades.
5. Continuar a Refuerza.

### Tarea 3: completar Refuerza

1. Abrir teoría.
2. Revisar ejemplo.
3. Estudiar flashcards.
4. Resolver ejercicios.
5. Comprobar requisitos.
6. Avanzar a Demuestra.

### Tarea 4: completar Demuestra

1. Responder cinco preguntas.
2. Guardar cada respuesta.
3. Revisar resultado.
4. Aprobar con al menos 80 % o regresar a Refuerza.

### Tarea 5: corregir errores

1. Revisar conceptos fallados.
2. Abrir Tutoría de errores.
3. Revisar explicación.
4. Completar actividades focalizadas.
5. iniciar un nuevo intento.

### Tarea 6: consultar al Tutor

1. Abrir Tutor IA.
2. Escribir o dictar una pregunta.
3. Leer la respuesta.
4. Escucharla mediante TTS.
5. Volver a la etapa anterior.

---

## 6. Principios de usabilidad

## 6.1. Visibilidad del estado

La interfaz muestra:

* etapa actual;
* estado del nodo;
* pregunta actual;
* cantidad total de preguntas;
* solicitudes en curso;
* requisitos pendientes;
* errores;
* puntuación;
* número de intento;
* racha de fallos.

Ejemplos:

```text
Pregunta 2 de 5
Estado: En progreso
3 de 5 flashcards revisadas
Intento 2
```

## 6.2. Correspondencia con el mundo real

Se utilizan términos educativos comprensibles:

* Diagnostica;
* Refuerza;
* Demuestra;
* fortalezas;
* puntos por reforzar;
* Tutoría de errores;
* intento;
* ejemplo resuelto.

Se evita exponer términos internos como:

* identificadores SQL;
* estados técnicos;
* JSON;
* nombres de tablas.

## 6.3. Control y libertad del usuario

El estudiante puede:

* volver a editar un tema antes de iniciar;
* guardar un borrador;
* cerrar un dialog;
* detener lectura;
* detener dictado;
* pausar después de varios fallos;
* comenzar otro tema;
* reintentar solicitudes;
* decidir si vuelve a intentarlo después de apoyo recomendado.

No debe producirse una redirección automática después del tercer fallo.

## 6.4. Consistencia

Los nodos mantienen:

* nombre;
* color;
* posición;
* tipo de estado;
* botones principales;
* estructura visual.

Las acciones principales utilizan verbos:

* Generar;
* Continuar;
* Guardar;
* Reintentar;
* Revisar;
* Volver;
* Copiar.

## 6.5. Prevención de errores

La interfaz:

* deshabilita acciones durante solicitudes;
* requiere una alternativa antes de enviar;
* limita subtemas;
* valida PDF;
* evita llamadas duplicadas;
* conserva intentos;
* no muestra claves correctas durante la evaluación;
* exige confirmación antes de reiniciar.

## 6.6. Reconocimiento antes que recuerdo

El estudiante no necesita recordar todo el recorrido.

La interfaz muestra:

* ruta;
* estados;
* debilidades;
* requisitos;
* pregunta actual;
* conceptos afectados;
* resumen del intento.

## 6.7. Flexibilidad

Se admiten varias modalidades:

* selección mediante escena;
* botones DOM;
* teclado;
* texto;
* dictado;
* lectura en voz alta;
* tema escrito;
* PDF con texto.

## 6.8. Diseño minimalista

La escena principal utiliza tres nodos centrales.

La información extensa se presenta mediante:

* dialogs;
* tarjetas;
* apartados desplegables;
* revelación progresiva.

No se muestran simultáneamente todos los datos de la sesión.

## 6.9. Recuperación de errores

Los mensajes deben indicar:

1. qué ocurrió;
2. qué se conservó;
3. qué puede hacer el usuario.

Ejemplo adecuado:

```text
No se pudo generar el intento.
Tu progreso permanece guardado.
Puedes reintentar.
```

Ejemplo inadecuado:

```text
Error 500.
```

## 6.10. Ayuda contextual

El Tutor IA conoce:

* tema;
* etapa;
* contenido visible;
* debilidades;
* contexto autorizado.

Durante Demuestra se restringe para proteger la evaluación.

---

## 7. Revelación progresiva

Aprende Fácil utiliza elementos `<details>` para evitar saturación.

Ejemplos:

* explicación breve;
* explicación de una confusión;
* flashcards focalizadas;
* información secundaria.

Los apartados deben:

* abrirse y cerrarse voluntariamente;
* conservar su estado durante una actualización menor;
* limpiarse al cambiar de sesión o de Tutoría de errores;
* no cerrarse inmediatamente por un rerender.

El estado abierto o cerrado es efímero y no necesita persistirse en SQLite.

---

## 8. Retroalimentación

### 8.1. Retroalimentación inmediata

Se utiliza después de:

* guardar una respuesta;
* revisar una tarjeta;
* completar un ejercicio;
* copiar un resumen;
* iniciar lectura;
* detener dictado;
* fallar una solicitud.

### 8.2. Retroalimentación de progreso

Refuerza muestra:

* teoría abierta;
* ejemplo revisado;
* flashcards revisadas;
* ejercicios completados.

### 8.3. Retroalimentación final

Al aprobar con 80 % o más debe mostrarse una confirmación destacada.

Para 80–99 %:

```text
¡Felicitaciones! Completaste tu ruta de aprendizaje.
Alcanzaste el nivel requerido de dominio.
```

Para 100 %:

```text
¡Excelente trabajo! Completaste la ruta con puntuación perfecta.
Demostraste dominio en las cinco preguntas.
```

La confirmación debe aparecer dentro del resultado de Demuestra, no en un segundo modal.

---

## 9. Diseño de Diagnostica

### 9.1. Objetivo de interacción

Reducir la incertidumbre inicial y producir una ruta personalizada.

### 9.2. Decisiones

* cuatro preguntas;
* entre dos y cuatro subtemas;
* opción `No lo sé`;
* edición antes de confirmar;
* resultado explicado como estimación inicial;
* separación entre fortalezas y debilidades.

### 9.3. Limitación

Cuatro preguntas constituyen una muestra pequeña.

El resultado no debe presentarse como diagnóstico definitivo ni como evaluación psicométrica.

---

## 10. Diseño de Refuerza

### 10.1. Objetivo

Transformar debilidades detectadas en actividades concretas.

### 10.2. Secuencia

```text
Objetivo
→ teoría
→ ejemplo
→ flashcards
→ práctica
```

### 10.3. Requisitos de finalización

* abrir la explicación;
* revisar el ejemplo;
* revisar al menos cinco tarjetas;
* completar dos ejercicios.

### 10.4. Refuerzo Delta

Después de fallar Demuestra se presenta una Tutoría de errores.

El contenido inicial no se elimina.

El Delta:

* se vincula al intento;
* explica confusiones;
* utiliza ejemplos diferentes;
* ofrece actividades focalizadas.

---

## 11. Diseño de Demuestra

### 11.1. Objetivo

Comprobar dominio después del refuerzo.

### 11.2. Regla de aprobación

```text
4 de 5 = 80 %
5 de 5 = 100 %
```

Ambos resultados completan la ruta.

### 11.3. Ciclo de fallos

Primer y segundo fallo:

```text
Demuestra
→ Refuerzo Delta
→ nuevo intento
```

Tercer fallo:

```text
Demuestra
→ apoyo recomendado
```

Después del tercer fallo se ofrecen:

* pausar;
* volver a intentarlo;
* copiar resumen;
* comenzar otro tema.

### 11.4. Integridad académica

Durante un intento:

* el frontend no recibe claves;
* el Tutor no da soluciones específicas;
* la corrección ocurre en backend.

---

## 12. Accesibilidad

## 12.1. Alcance

El proyecto aplica prácticas de accesibilidad, pero no afirma una certificación formal de conformidad.

## 12.2. Navegación por teclado

Debe ser posible:

* recorrer controles con `Tab`;
* retroceder con `Shift+Tab`;
* activar botones con `Enter` o `Espacio`;
* cerrar dialogs con `Escape`;
* utilizar formularios sin mouse.

## 12.3. Alternativa a la escena 3D

La escena Three.js no puede ser el único mecanismo de navegación.

Los nodos principales deben tener botones DOM equivalentes.

## 12.4. Foco

Al abrir un dialog:

* el foco debe entrar en contenido útil;
* no debe perderse en la escena;
* al cerrar debe regresar al control que abrió el dialog.

Después de enviar una respuesta debe enfocarse:

* la siguiente alternativa;
* el resultado;
* el mensaje de error;
* el siguiente control relevante.

## 12.5. Color

El estado se comunica mediante:

* texto;
* borde;
* posición;
* etiquetas;
* color.

No debe depender únicamente de ámbar, azul o verde.

## 12.6. Regiones dinámicas

Mensajes importantes utilizan:

```html
role="status"
```

o:

```html
role="alert"
```

según prioridad.

No se debe abusar de `aria-live`, porque puede producir múltiples anuncios.

## 12.7. Movimiento

Cuando el sistema indica:

```css
prefers-reduced-motion: reduce
```

deben reducirse:

* pulsaciones;
* rotaciones;
* movimientos de cámara;
* transiciones no esenciales.

La aplicación debe continuar siendo completamente utilizable.

## 12.8. Texto

Se recomienda:

* contraste suficiente;
* tamaños legibles;
* líneas no excesivamente largas;
* separación visual;
* lenguaje directo;
* botones con etiquetas explícitas.

---

## 13. Interfaz de voz

## 13.1. Funciones

* dictar preguntas;
* leer la última respuesta;
* detener lectura;
* seleccionar perfil;
* usar navegador;
* usar proveedor remoto opcional.

## 13.2. Principios VUI

### Brevedad

Las respuestas para lectura deben evitar párrafos excesivos.

### Confirmación

La interfaz debe indicar:

* dictado activo;
* texto reconocido;
* lectura iniciada;
* lectura finalizada;
* proveedor alternativo utilizado.

### Recuperación

Si ElevenLabs falla:

```text
Proveedor remoto no disponible
→ utilizar voz local
```

### Control

El usuario debe poder detener la lectura.

### Contexto

La lectura del Tutor debe priorizar:

```text
última respuesta del asistente
```

y no todo el contenido visible del nodo.

## 13.3. Limitaciones

* dictado depende del navegador;
* voces cambian según el sistema;
* pronunciación técnica puede variar;
* el proveedor remoto puede tener cuota;
* el reconocimiento puede fallar con ruido.

---

## 14. Tutor IA

### 14.1. Función

El Tutor ofrece apoyo contextual sin modificar directamente la ruta.

### 14.2. Contexto permitido

* tema;
* etapa;
* contenido visible;
* debilidades;
* historial limitado.

### 14.3. Restricciones

Durante `assessment_in_progress` no debe:

* resolver la pregunta;
* identificar la alternativa correcta;
* proporcionar una pista específica;
* recibir claves internas.

Puede:

* explicar vocabulario general;
* aclarar instrucciones;
* explicar cómo utilizar la interfaz.

---

## 15. Errores y mensajes

### 15.1. Clasificación

#### Error recuperable

Ejemplos:

* timeout;
* respuesta inválida;
* error temporal del proveedor.

Acción:

```text
Reintentar
```

#### Error de configuración

Ejemplos:

* clave ausente;
* modelo sin permiso.

Acción:

```text
Revisar backend/.env
```

#### Error de datos

Ejemplos:

* sesión inexistente;
* transición inválida.

Acción:

```text
Recuperar sesión o iniciar una nueva
```

### 15.2. Redacción

Los mensajes deben evitar culpar al usuario.

Preferible:

```text
No se pudo generar el contenido.
Tu progreso permanece guardado.
```

No preferible:

```text
La operación falló porque ingresaste datos incorrectos.
```

---

## 16. Evaluación de usabilidad

## 16.1. Objetivos

La evaluación debe responder:

1. ¿El usuario comprende el flujo Diagnostica–Refuerza–Demuestra?
2. ¿Puede identificar la etapa disponible?
3. ¿Comprende por qué recibe cierto refuerzo?
4. ¿Puede completar actividades sin ayuda externa?
5. ¿Comprende qué hacer después de fallar?
6. ¿Puede utilizar Tutor, lectura y dictado?
7. ¿Puede recuperar una sesión?
8. ¿Interpreta correctamente los mensajes de IA no disponible?

## 16.2. Participantes

Usuarios potenciales:

* estudiantes universitarios;
* personas con experiencia básica en aplicaciones web;
* estudiantes con distintos niveles del tema seleccionado.

Para una evaluación formativa académica pueden utilizarse entre cinco y ocho participantes.

## 16.3. Tareas sugeridas

1. Iniciar una ruta para un tema.
2. Completar Diagnostica.
3. Identificar una debilidad.
4. Completar Refuerza.
5. Realizar Demuestra.
6. Fallar un intento deliberadamente.
7. Completar Tutoría de errores.
8. Repetir Demuestra.
9. Consultar al Tutor.
10. Copiar un resumen.

## 16.4. Métricas

### Eficacia

* tareas completadas;
* errores;
* abandonos;
* bloqueos.

### Eficiencia

* tiempo por tarea;
* cantidad de clics;
* cantidad de reintentos;
* solicitudes de ayuda.

### Satisfacción

* facilidad percibida;
* claridad;
* confianza;
* utilidad del Tutor;
* utilidad de voz.

### Accesibilidad

* navegación por teclado;
* pérdida de foco;
* anuncios comprensibles;
* uso sin escena 3D;
* reducción de movimiento.

## 16.5. Escala de severidad

| Nivel | Definición          |
| ----: | ------------------- |
|     0 | No es un problema   |
|     1 | Problema cosmético  |
|     2 | Problema menor      |
|     3 | Problema importante |
|     4 | Bloquea la tarea    |

## 16.6. Evidencias

La evaluación puede recoger:

* observaciones;
* tiempos;
* respuestas;
* comentarios;
* capturas;
* errores;
* encuesta final.

No deben registrarse:

* claves;
* datos personales innecesarios;
* contenido sensible sin consentimiento.

---

## 17. Estado actual de implementación

| Elemento                          | Estado                    |
| --------------------------------- | ------------------------- |
| Tres nodos principales            | Implementado              |
| Navegación alternativa DOM        | Implementada              |
| Dialogs                           | Implementados             |
| Diagnostica                       | Implementada              |
| Refuerza inicial                  | Implementado              |
| Flashcards y práctica             | Implementadas             |
| Demuestra                         | Implementado              |
| Intentos múltiples                | Implementados             |
| Refuerzo Delta                    | Implementado              |
| Apoyo recomendado                 | Implementado              |
| Tutor contextual                  | Implementado              |
| Lectura con navegador             | Implementada              |
| ElevenLabs opcional               | Implementación parcial    |
| Dictado                           | Dependiente del navegador |
| Reducción completa de movimiento  | Requiere revisión         |
| Pruebas de interfaz automatizadas | Pendientes                |
| Evaluación con usuarios           | Pendiente o en proceso    |

---

## 18. Limitaciones de IHC

1. La constelación puede distraer a algunos usuarios.
2. La carga mediante IA puede generar esperas.
3. Algunos errores del proveedor requieren reintento.
4. La calidad del contenido depende del modelo.
5. La interacción por voz no es uniforme entre navegadores.
6. Cuatro preguntas diagnósticas ofrecen evidencia limitada.
7. El umbral de 80 % es una decisión del prototipo, no una validación pedagógica universal.
8. La interfaz todavía contiene bastante lógica centralizada.
9. Las evaluaciones con usuarios deben validar las decisiones actuales.
10. El sistema no sustituye la intervención docente.

---

## 19. Criterios de aceptación de IHC

Una versión es aceptable cuando:

* se comprende el flujo principal sin explicación externa;
* todos los nodos tienen estado textual;
* las tareas críticas pueden completarse con teclado;
* el foco se conserva;
* los errores muestran recuperación;
* las solicitudes no se duplican;
* la voz es opcional;
* el Tutor respeta restricciones;
* los intentos se conservan;
* un fallo no obliga a reiniciar Diagnostica;
* la finalización con 80 % o más queda claramente comunicada;
* el tercer fallo presenta apoyo en lugar de un bucle automático.
