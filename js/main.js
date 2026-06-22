// ============================================
// Aprende Fácil - MVP PC03: Ruta lineal + Sqlite3 
// ============================================

import { LLMClient } from './llm-client.js';
import { learningData, MAIN_FLOW_NODE_IDS } from './data.js';
import { ConstellationScene } from './scene/constellation.js';
import { createStore } from './state/store.js';

import * as pdfjsLib from 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';

const CONFIG = {
    storageKey: 'aprende_facil_pc02_progress_v1',
    camera: {
        fov: 60,
        near: 0.1,
        far: 1000,
        linePos: [0, 8, 42],
        spiralPos: [0, 22, 82]
    },
    colors: {
        concepto: 0x3498db,
        interfaz: 0x2ecc71,
        evaluacion: 0xf39c12,
        accesibilidad: 0x9b59b6,
        gamificacion: 0xe74c3c,
        completed: 0x2ecc71,
        current: 0xfff176,
        default: 0xffffff,
        connection: 0x88ccff,
        background: 0x0a0e27
    }
};

const API_BASE_URL = 'http://localhost:3001/api';
const STUDENT_ID = 'demo-student';
const ACTIVE_SESSION_KEY = 'aprende_facil_active_session_v1';
const DIAGNOSTIC_PDF_LIMITS = Object.freeze({
    maxFileSize: 20_000_000,
    maxPages: 80,
    maxTextLength: 36_000,
    maxPageLength: 5_000,
    maxHeadings: 16,
    maxFragments: 6,
    maxFragmentLength: 700
});

const PRIMARY_NODES = [
    {
        id: 'diagnostic',
        nombre: 'Diagnostica',
        descripcion: 'Identifica el tema y los conocimientos iniciales del estudiante.',
        estado: 'Disponible',
        locked: false,
        color: 0xf59e0b,
        position: [-14, 0, 0],
        conexiones: ['reinforcement']
    },
    {
        id: 'reinforcement',
        nombre: 'Refuerza',
        descripcion: 'Presentará contenido adaptado para trabajar los puntos que requieren refuerzo.',
        estado: 'Bloqueado',
        locked: true,
        color: 0x3b82f6,
        position: [0, 0, 0],
        conexiones: ['assessment']
    },
    {
        id: 'assessment',
        nombre: 'Demuestra',
        descripcion: 'Permitirá comprobar el dominio alcanzado al finalizar el refuerzo.',
        estado: 'Bloqueado',
        locked: true,
        color: 0x22c55e,
        position: [14, 0, 0],
        conexiones: []
    }
];

const PRIMARY_NODE_IDS = PRIMARY_NODES.map(node => node.id);
const WEAKNESS_NODE_GROUP = 'active-weaknesses';
const MAX_VISIBLE_WEAKNESS_NODES = 6;
const REINFORCEMENT_COLOR = 0x3b82f6;
const WEAKNESS_POSITION_SLOTS = Object.freeze([
    [5.9, 2.5, -0.8],
    [3.6, 5.2, 0.7],
    [0, 6.4, -0.2],
    [-3.6, 5.2, 0.9],
    [-5.9, 2.5, -0.6],
    [-5.9, -2.5, 0.8],
    [-3.6, -5.2, -0.9],
    [0, -6.4, 0.3],
    [3.6, -5.2, 0.9],
    [5.9, -2.5, -0.7]
]);

const SUBJECT_QUIZZES = {
    derivadas: {
        'diagnostico-inicial': {
            question: 'Si quieres aprender derivadas y ya conoces límites, ¿qué idea conviene repasar primero?',
            options: [
                'La pendiente de una recta tangente y la tasa de cambio',
                'El diseño visual de la plataforma',
                'La configuración del servidor de IA',
                'La diferencia entre frontend y backend'
            ],
            correctIndex: 0,
            success: 'Correcto. La derivada se entiende mejor conectando límites con pendiente instantánea o tasa de cambio.',
            error: 'No exactamente. Para empezar derivadas, lo más importante es conectar límites con pendiente y tasa de cambio.'
        },
        'ruta-sugerida': {
            question: '¿Cuál sería una ruta razonable para empezar derivadas?',
            options: [
                'Reglas avanzadas → aplicaciones → definición',
                'Definición intuitiva → límite del cociente incremental → reglas básicas',
                'Solo memorizar fórmulas',
                'Empezar por integrales impropias'
            ],
            correctIndex: 1,
            success: 'Correcto. Primero conviene entender la idea, luego la definición formal y después las reglas.',
            error: 'La ruta más defendible es: intuición, definición con límites y reglas básicas.'
        },
        'aprendizaje-adaptativo': {
            question: 'En derivadas, ¿qué representa intuitivamente f’(x)?',
            options: [
                'El área acumulada bajo la curva',
                'La pendiente de la recta tangente o tasa de cambio instantánea',
                'El valor máximo absoluto de la función',
                'La distancia entre dos puntos cualesquiera'
            ],
            correctIndex: 1,
            success: 'Correcto. f’(x) representa la pendiente instantánea o tasa de cambio en un punto.',
            error: 'Revisa la idea central: la derivada mide cambio instantáneo, no área acumulada.'
        },
        'practica-guiada': {
            question: 'Si f(x) = x², ¿cuál es su derivada básica?',
            options: [
                'f’(x) = x',
                'f’(x) = 2x',
                'f’(x) = x³',
                'f’(x) = 2'
            ],
            correctIndex: 1,
            success: 'Correcto. Por la regla de la potencia, la derivada de x² es 2x.',
            error: 'Usa la regla de la potencia: si f(x)=xⁿ, entonces f’(x)=n·xⁿ⁻¹.'
        },
        'evaluacion-quiz': {
            question: '¿Qué conocimiento previo ayuda más a comprender la definición formal de derivada?',
            options: [
                'Límites',
                'Diagramas UML',
                'HTML semántico',
                'Protocolos de red'
            ],
            correctIndex: 0,
            success: 'Correcto. La definición formal de derivada se basa directamente en límites.',
            error: 'La definición formal de derivada depende del límite del cociente incremental.'
        },
        'retroalimentacion-refuerzo': {
            question: 'Si fallas ejercicios de derivadas básicas, ¿qué refuerzo conviene primero?',
            options: [
                'Saltar directamente a integrales',
                'Repasar la regla de la potencia y practicar ejemplos simples',
                'Ignorar la definición',
                'Cambiar el tema sin revisar errores'
            ],
            correctIndex: 1,
            success: 'Correcto. Primero conviene reforzar reglas básicas con ejemplos cortos.',
            error: 'Lo más útil es reforzar reglas básicas y practicar antes de avanzar.'
        }
    }
};

class LearningConstellationsApp {
    constructor() {
        this.llm = new LLMClient(API_BASE_URL);
        this.currentAgent = null;
        this.constellation = null;
        this.currentView = 'line';
        this.showAllConnections = false;
        this.selectedNode = null;
        this.currentTemperature = 0.5;
        this.llm.setTemperature(this.currentTemperature);
        this.lastAgentResponse = '';
        this.isListening = false;
        this.speechRecognition = null;
        this.tutorDialogTrigger = null;
        this.currentVoiceProfile = 'tutor';
        this.currentAudio = null;
        this.ttsAbortController = null;
        this.autoSpeak = false;
        this.currentTtsProvider = 'browser';
        this.voiceProfiles = [];
        this.progress = this.createEmptyProgress();
        this.currentPdfText = '';
        this.currentDiagnosticPdfContext = null;
        this.currentPdfMetadata = null;
        this.currentSession = null;
        this.sessionRestorePromise = null;
        this.detectedAnalysis = null;
        this.diagnosticBusy = false;
        this.preparingNewTopic = false;
        this.dialogTrigger = null;
        this.selectedDialogData = null;
        this.initialReinforcement = null;
        this.initialReinforcementLoaded = false;
        this.reinforcementBusy = false;
        this.reinforcementError = '';
        this.reinforcementActivities = null;
        this.reinforcementActivitiesLoaded = false;
        this.assessment = null;
        this.assessmentLoaded = false;
        this.assessmentError = '';
        this.assessmentRouteAnnouncement = '';
        this.assessmentReportMessages = new Map();
        this.deltaReinforcement = null;
        this.deltaReinforcementLoaded = false;
        this.deltaReinforcementError = '';
        this.openDeltaTheoryIds = new Set();
        this.uiStore = createStore();

        this.uiStore.subscribe((state, action) => {
            if (action.type.startsWith('reinforcement/')) {
                this.refreshReinforcementActivitiesRegion();
                this.syncReinforcementRequirementControls();
                this.syncDeltaReinforcementControls();
            }
            if (action.type === 'assessment/select-option') {
                this.syncAssessmentSubmitControl();
            } else if (action.type.startsWith('assessment/')) {
                this.refreshAssessmentRegion();
            }

            if (action.type.startsWith('tutor/')) {
                this.syncTutorUi(state.tutor, action);
            }
        });

        this.init();
    }

    init() {
        this.setupScene();
        this.loadData();
        this.setupInteraction();
        this.setupUI();
        this.applySessionState();
        this.constellation.start();
        this.sessionRestorePromise = this.restoreSession();
    }

    async loadProgressFromApi() {
        try {
            const response = await fetch(`${API_BASE_URL}/progress/${STUDENT_ID}`);
            if (!response.ok) throw new Error('No se pudo cargar progreso');
            this.progress = await response.json();
        } catch (error) {
            console.warn('Usando progreso local vacío por error de backend:', error);
            this.progress = this.createEmptyProgress();
        }
    }

    async loadVoiceProfilesFromApi() {
        try {
            const response = await fetch(`${API_BASE_URL}/voice-profiles`);
            if (!response.ok) throw new Error('No se pudieron cargar perfiles de voz');

            this.voiceProfiles = await response.json();
        } catch (error) {
            console.warn('Usando perfiles VUI locales por error de backend:', error);
            this.voiceProfiles = [];
        }
    }

    populateVoiceProfileSelect() {
        const select = document.getElementById('voice-profile-select');
        if (!select || !this.voiceProfiles.length) return;

        select.innerHTML = this.voiceProfiles.map(profile => `
            <option value="${this.escapeHtml(profile.code)}">
                ${this.escapeHtml(profile.name)}
            </option>
        `).join('');

        select.value = this.currentVoiceProfile;
    }

    async saveProgress() {
        this.progress.lastUpdated = new Date().toISOString();

        try {
            await fetch(`${API_BASE_URL}/progress/${STUDENT_ID}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(this.progress)
            });
        } catch (error) {
            console.error('No se pudo guardar progreso en SQLite:', error);
        }
    }

    extractLearningGoal(text) {
        const lower = text.toLowerCase();

        const patterns = [
            /quiero aprender(?: sobre)? ([^.]+)/i,
            /quiero estudiar(?: sobre)? ([^.]+)/i,
            /necesito aprender(?: sobre)? ([^.]+)/i,
            /me interesa aprender(?: sobre)? ([^.]+)/i
        ];

        for (const pattern of patterns) {
            const match = text.match(pattern);
            if (match?.[1]) return match[1].trim();
        }

        if (lower.includes('deriv')) return 'derivadas de Cálculo I';
        if (lower.includes('integr')) return 'integrales';
        if (lower.includes('límite') || lower.includes('limite')) return 'límites';
        if (lower.includes('funcion')) return 'funciones';
        if (lower.includes('continuidad')) return 'continuidad de funciones';

        return this.progress.learningGoal || 'tema declarado por el estudiante';
    }

    updateLearnerModelFromChat(text) {
        const lower = text.toLowerCase();

        const mentionsLearningGoal =
            lower.includes('quiero aprender') ||
            lower.includes('quiero estudiar') ||
            lower.includes('necesito aprender') ||
            lower.includes('me interesa aprender');

        const mentionsPriorKnowledge =
            lower.includes('he visto') ||
            lower.includes('sé ') ||
            lower.includes('se ') ||
            lower.includes('conozco') ||
            lower.includes('ya llevé') ||
            lower.includes('ya estudie') ||
            lower.includes('ya estudié');

        if (mentionsLearningGoal) {
            this.progress.learningGoal = this.extractLearningGoal(text);
            this.progress.diagnosticLevel = 'tema objetivo registrado';
        }

        if (mentionsPriorKnowledge) {
            this.progress.priorKnowledge = text;
            this.progress.diagnosticLevel = 'base previa identificada';
        }

        if (this.currentAgent?.id === 'diagnostico-inicial') {
            this.progress.diagnosticNote = [
                this.progress.diagnosticNote,
                text
            ].filter(Boolean).join('\n');

            this.progress.completed['diagnostico-inicial'] = true;
        }

        this.saveProgress();
        this.updateProgressUI();
        this.updateAllNodeStates();
    }

    setupScene() {
        const container = document.getElementById('canvas-container');
        this.constellation = new ConstellationScene({
            container,
            config: CONFIG,
            mainFlowNodeIds: PRIMARY_NODE_IDS
        }).initialize();
    }

    loadData() {
        this.constellation.loadNodes(PRIMARY_NODES);
    }

    getCategoryColor(category) {
        return this.constellation.getCategoryColor(category);
    }

    createEmptyProgress() {
        return {
            learningGoal: '',
            priorKnowledge: '',
            diagnosticNote: '',
            completed: {},
            quizScores: {},
            quizHistory: [],
            strengths: [],
            weaknesses: [],
            diagnosticLevel: 'pendiente',
            sharedCount: 0,
            lastUpdated: null
        };
    }

    setupInteraction() {
        this.constellation.setupInteraction({
            onNodeHover: (node, event) => this.showNodeTooltip(node, event),
            onNodeLeave: () => this.hideNodeTooltip(),
            onNodeVisualReset: (node) => this.constellation.restoreNodeAppearance(node),
            onNodeSelect: (node) => this.selectNode(
                node,
                this.constellation.getInteractionElement()
            ),
            onCanvasDeselect: () => this.hideNodeTooltip()
        });
    }

    showNodeTooltip(node, event) {
        const data = node.userData;
        const tooltip = document.getElementById("tooltip");

        tooltip.classList.remove("hidden");
        tooltip.innerHTML = `
            <div class="tooltip-name">${this.escapeHtml(data.nombre)}</div>
            <div class="tooltip-year">Estado: ${this.escapeHtml(data.estado)}</div>
            <div class="tooltip-summary">${this.escapeHtml(data.descripcion)}</div>
        `;
        tooltip.style.left = `${event.clientX + 15}px`;
        tooltip.style.top = `${event.clientY + 15}px`;
        this.constellation.setCursor("pointer");
    }

    hideNodeTooltip() {
        document.getElementById("tooltip").classList.add("hidden");
        this.constellation.setCursor("default");
    }

    selectNode(node, trigger = null) {
        const data = node.userData;
        if (data.nodeType === 'weakness') {
            this.selectWeakness(data.subtopicId, trigger, node);
            return;
        }
        if (data.nodeType === 'weakness-group') {
            this.selectWeaknessGroup(data.subtopicIds, trigger, node);
            return;
        }
        this.openNodeDialog(node, data, trigger);
    }

    selectWeakness(subtopicId, trigger = null, sceneNode = null) {
        const subtopic = this.getActiveWeaknesses().find(
            item => item.id === subtopicId
        );
        const reinforcementNode = this.constellation.findNodeById('reinforcement');
        if (!subtopic || !reinforcementNode) return;

        const stage = this.getStage('reinforcement');
        this.openNodeDialog(sceneNode || reinforcementNode, {
            id: 'reinforcement',
            dialogMode: 'weakness',
            focusedSubtopic: subtopic,
            nombre: `Refuerza: ${subtopic.name}`,
            descripcion: 'Refuerzo enfocado en un punto débil activo del perfil diagnóstico.',
            estado: this.getStageLabel(stage.status),
            locked: stage.status === 'locked',
            color: REINFORCEMENT_COLOR
        }, trigger);
    }

    selectWeaknessGroup(subtopicIds, trigger = null, sceneNode = null) {
        const requestedIds = new Set(subtopicIds || []);
        const subtopics = this.getActiveWeaknesses().filter(
            item => requestedIds.has(item.id)
        );
        const reinforcementNode = this.constellation.findNodeById('reinforcement');
        if (!subtopics.length || !reinforcementNode) return;

        const stage = this.getStage('reinforcement');
        this.openNodeDialog(sceneNode || reinforcementNode, {
            id: 'reinforcement',
            dialogMode: 'weakness-group',
            groupedSubtopics: subtopics,
            nombre: 'Refuerza: más puntos débiles',
            descripcion: 'Selecciona el subtema que deseas trabajar primero.',
            estado: this.getStageLabel(stage.status),
            locked: stage.status === 'locked',
            color: REINFORCEMENT_COLOR
        }, trigger);
    }

    openNodeDialog(node, data, trigger = null) {
        this.selectedNode = node;
        this.selectedDialogData = data;
        this.hideNodeTooltip();
        this.constellation.clearHover();
        const dialog = document.getElementById('node-dialog');
        const interactionElement = trigger || document.activeElement;

        if (interactionElement === this.constellation.getInteractionElement()) {
            interactionElement.focus({ preventScroll: true });
        }

        this.dialogTrigger = interactionElement;
        dialog.style.setProperty(
            '--node-color',
            `#${data.color.toString(16).padStart(6, '0')}`
        );
        dialog.classList.toggle('is-locked', data.locked);
        document.getElementById('dialog-node-title').textContent = data.nombre;
        document.getElementById('dialog-node-description').textContent = data.descripcion;
        document.getElementById('dialog-node-state').textContent = `Estado: ${data.estado}`;
        this.renderNodeDialog(data);

        this.constellation.focusCameraOnNode(node);
        if (!dialog.open) dialog.showModal();
        this.focusDialogContent(data.id);
    }

    deselectNode() {
        this.selectedNode = null;
        this.selectedDialogData = null;
        const dialog = document.getElementById('node-dialog');
        if (dialog.open) dialog.close();
    }

    setupUI() {
        document.getElementById('btn-reset').addEventListener('click', () => {
            this.resetCamera();
        });
        document.getElementById('btn-route-reset').addEventListener('click', () => {
            this.resetActiveRoute();
        });
        document.getElementById('btn-new-topic').addEventListener('click', () => {
            this.prepareNewTopic();
        });
        document.getElementById('btn-tutor').addEventListener('click', event => {
            this.openTutor(event.currentTarget);
        });
        document.getElementById('dialog-tutor').addEventListener('click', event => {
            this.openTutor(event.currentTarget);
        });

        document.querySelectorAll('[data-node-id]').forEach(button => {
            button.addEventListener('click', () => {
                const node = this.constellation.findNodeById(button.dataset.nodeId);
                if (node) this.selectNode(node, button);
            });
        });

        const handleWeaknessSelection = event => {
            const action = event.target.closest('[data-reinforcement-action]');
            if (action) {
                this.handleReinforcementAction(action);
                return;
            }

            const assessmentAction = event.target.closest(
                '[data-assessment-action]'
            );
            if (assessmentAction) {
                this.handleAssessmentAction(assessmentAction);
                return;
            }
            const button = event.target.closest('[data-weakness-subtopic-id]');
            if (!button) return;
            this.selectWeakness(button.dataset.weaknessSubtopicId, button);
        };
        document.getElementById('weakness-navigation-list')
            .addEventListener('click', handleWeaknessSelection);
        document.getElementById('stage-placeholder')
            .addEventListener('click', handleWeaknessSelection);
        document.getElementById('stage-placeholder')
            .addEventListener('submit', event => {
                const deltaExercise = event.target.closest(
                    '[data-delta-exercise-id]'
                );
                if (deltaExercise) {
                    this.handleDeltaExerciseSubmit(event, deltaExercise);
                    return;
                }
                const reportForm = event.target.closest(
                    '[data-assessment-report-question-id]'
                );
                if (reportForm) {
                    this.handleAssessmentReportSubmit(event, reportForm);
                    return;
                }
                const form = event.target.closest('[data-guided-exercise-id]');
                if (form) {
                    this.handleGuidedExerciseSubmit(event, form);
                    return;
                }
                const assessmentForm = event.target.closest(
                    '[data-assessment-question-id]'
                );
                if (assessmentForm) {
                    this.handleAssessmentSubmit(event, assessmentForm);
                }
            });
        document.getElementById('stage-placeholder')
            .addEventListener('change', event => {
                if (event.target.matches('input[name="assessment-option"]')) {
                    this.uiStore.dispatch({
                        type: 'assessment/select-option',
                        optionId: event.target.value
                    });
                }
            });

        document.getElementById('stage-placeholder')
            .addEventListener('toggle', event => {
                if (
                    event.target.matches('[data-reinforcement-theory]') &&
                    event.target.open
                ) {
                    this.markReinforcementRequirement('theory_opened');
                }

                if (event.target.matches('[data-delta-theory]')) {
                    const subtopicId = event.target.dataset.deltaTheory;

                    if (event.target.open) {
                        this.openDeltaTheoryIds.add(subtopicId);

                        if (
                            !this.deltaReinforcement
                                ?.requirements
                                ?.theoryOpened
                        ) {
                            this.markDeltaRequirement('theory_opened');
                        }
                    } else {
                        this.openDeltaTheoryIds.delete(subtopicId);
                    }
                }
            }, true);

        document.getElementById('diagnostic-source-form')
            .addEventListener('submit', event => this.handleDiagnosticAnalyze(event));
        document.getElementById('diagnostic-pdf')
            .addEventListener('change', event => this.handleDiagnosticPdfUpload(event));
        document.getElementById('diagnostic-confirm-form')
            .addEventListener('submit', event => this.handleDiagnosticConfirm(event));
        document.getElementById('diagnostic-back').addEventListener('click', () => {
            this.showDiagnosticSection('diagnostic-source-form');
            document.getElementById('diagnostic-topic').focus();
        });
        document.getElementById('diagnostic-save-draft')
            .addEventListener('click', () => this.saveDiagnosticDraft());
        document.getElementById('diagnostic-demo-topic')
            .addEventListener('click', () => this.chooseDiagnosticDemoTopic());
        document.getElementById('diagnostic-confirmed-topic')
            .addEventListener('input', () => this.markDiagnosticAnalysisManual(true));
        document.getElementById('diagnostic-subtopics')
            .addEventListener('input', () => this.markDiagnosticAnalysisManual(false));
        document.getElementById('diagnostic-question-form')
            .addEventListener('submit', event => this.handleDiagnosticAnswer(event, false));
        document.getElementById('diagnostic-unknown').addEventListener('click', event => {
            this.handleDiagnosticAnswer(event, true);
        });
        document.getElementById('diagnostic-continue').addEventListener('click', event => {
            const node = this.constellation.findNodeById('reinforcement');
            if (node) this.selectNode(node, event.currentTarget);
        });

        const dialog = document.getElementById('node-dialog');
        document.getElementById('dialog-close').addEventListener('click', () => {
            dialog.close();
        });
        dialog.addEventListener('close', () => {
            this.selectedNode = null;
            this.selectedDialogData = null;
            const trigger = this.dialogTrigger;
            this.dialogTrigger = null;
            if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        });

        const tutorDialog = document.getElementById('tutor-dialog');
        document.getElementById('tutor-close').addEventListener('click', () => {
            tutorDialog.close();
        });
        document.getElementById('tutor-form').addEventListener(
            'submit',
            event => this.sendTutorMessage(event)
        );
        document.getElementById('tutor-read').addEventListener('click', () => {
            this.readTutorContent();
        });
        document.getElementById('tutor-stop-read').addEventListener('click', () => {
            this.stopTutorReading();
        });
        document.getElementById('tutor-dictate').addEventListener('click', () => {
            this.startTutorDictation();
        });
        document.getElementById('tutor-stop-dictate')
            .addEventListener('click', () => this.stopTutorDictation());
        tutorDialog.addEventListener('close', () => {
            this.stopTutorReading();
            this.stopTutorDictation();
            const trigger = this.tutorDialogTrigger;
            this.tutorDialogTrigger = null;
            if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        });
    }

    async restoreSession() {
        const storedSessionId = localStorage.getItem(ACTIVE_SESSION_KEY);

        try {
            let session = null;
            if (storedSessionId) {
                try {
                    session = await this.llm.getSession(storedSessionId);
                } catch {
                    localStorage.removeItem(ACTIVE_SESSION_KEY);
                }
            }
            if (!session) {
                session = await this.llm.getLatestSession(STUDENT_ID);
            }
            if (session) this.setCurrentSession(session);
        } catch (error) {
            console.warn('No se pudo restaurar la sesión estructurada:', error);
        }
    }


    setCurrentSession(session) {
        const previousSessionId = this.currentSession?.id || null;
        const previousStatus = this.currentSession?.status || null;

        const sessionChanged = previousSessionId !== session?.id;

        const enteredAssessmentAvailable =
            !sessionChanged &&
            previousStatus !== 'assessment_available' &&
            session?.status === 'assessment_available';

        this.currentSession = session;

        if (sessionChanged || session?.status === 'diagnostic_pending') {
            this.resetInitialReinforcementState();
            this.resetAssessmentState();
        } else if (enteredAssessmentAvailable) {
            /*
            * La misma sesión terminó Refuerza o Refuerzo Delta.
            * Se descarta únicamente el intento mostrado en memoria para que
            * Demuestra solicite al backend un nuevo intento.
            *
            * El intento anterior continúa preservado en SQLite.
            */
            this.resetAssessmentState();
        }

        if (sessionChanged) {
            this.uiStore.dispatch({ type: 'tutor/reset' });
        }

        if (session?.id) {
            localStorage.setItem(ACTIVE_SESSION_KEY, session.id);
        }

        this.applySessionState();

        if (this.selectedNode?.userData?.id === 'diagnostic') {
            this.renderDiagnosticWorkflow();
        }
    }



    resetInitialReinforcementState() {
        this.initialReinforcement = null;
        this.deltaReinforcement = null;
        this.deltaReinforcementLoaded = false;
        this.deltaReinforcementError = '';
        this.openDeltaTheoryIds.clear();
        this.initialReinforcementLoaded = false;
        this.reinforcementBusy = false;
        this.reinforcementError = '';
        this.reinforcementActivities = null;
        this.reinforcementActivitiesLoaded = false;
        this.uiStore.dispatch({ type: 'reinforcement/reset' });
    }

    resetAssessmentState() {
        this.assessment = null;
        this.assessmentLoaded = false;
        this.assessmentError = '';
        this.assessmentRouteAnnouncement = '';
        this.assessmentReportMessages.clear();
        this.uiStore.dispatch({ type: 'assessment/reset' });
    }

    getStage(stageId) {
        if (this.preparingNewTopic) {
            return {
                id: stageId,
                status: stageId === 'diagnostic' ? 'available' : 'locked',
                progress: {}
            };
        }

        return this.currentSession?.stages?.find(stage => stage.id === stageId)
            || {
                id: stageId,
                status: stageId === 'diagnostic' ? 'available' : 'locked',
                progress: {}
            };
    }

    getStageLabel(status) {
        return {
            locked: 'Bloqueado',
            available: 'Disponible',
            in_progress: 'En progreso',
            completed: 'Completado'
        }[status] || 'Bloqueado';
    }

    getActiveWeaknesses() {
        if (this.preparingNewTopic) return [];

        const uniqueSubtopics = new Map();
        for (const subtopic of this.currentSession?.subtopics || []) {
            if (!subtopic?.id || !subtopic.active ||
                subtopic.classification !== 'weakness') continue;
            if (!uniqueSubtopics.has(subtopic.id)) {
                uniqueSubtopics.set(subtopic.id, subtopic);
            }
        }

        return [...uniqueSubtopics.values()].sort((left, right) => {
            const createdOrder = String(left.createdAt || '')
                .localeCompare(String(right.createdAt || ''));
            if (createdOrder) return createdOrder;
            return String(left.conceptId || left.id)
                .localeCompare(String(right.conceptId || right.id));
        });
    }

    hashStableIdentifier(value) {
        let hash = 2166136261;
        for (const character of String(value)) {
            hash ^= character.codePointAt(0);
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    }

    assignWeaknessPositions(items) {
        const occupiedSlots = new Set();
        return items.map(item => {
            const preferredSlot = this.hashStableIdentifier(item.stableId)
                % WEAKNESS_POSITION_SLOTS.length;
            let slot = preferredSlot;
            for (let offset = 0; offset < WEAKNESS_POSITION_SLOTS.length; offset += 1) {
                const candidate = (preferredSlot + offset)
                    % WEAKNESS_POSITION_SLOTS.length;
                if (!occupiedSlots.has(candidate)) {
                    slot = candidate;
                    break;
                }
            }
            occupiedSlots.add(slot);
            return { ...item, position: WEAKNESS_POSITION_SLOTS[slot] };
        });
    }

    buildWeaknessNodeData(activeWeaknesses) {
        const grouped = activeWeaknesses.length > MAX_VISIBLE_WEAKNESS_NODES;
        const individualLimit = grouped
            ? MAX_VISIBLE_WEAKNESS_NODES - 1
            : MAX_VISIBLE_WEAKNESS_NODES;
        const visibleSubtopics = activeWeaknesses.slice(0, individualLimit);
        const overflowSubtopics = activeWeaknesses.slice(individualLimit);
        const items = visibleSubtopics.map(subtopic => ({
            stableId: subtopic.id,
            subtopic
        }));

        if (overflowSubtopics.length) {
            items.push({
                stableId: `group:${this.currentSession.id}`,
                overflowSubtopics
            });
        }

        return this.assignWeaknessPositions(items).map(item => {
            if (item.subtopic) {
                const subtopic = item.subtopic;
                return {
                    id: `weakness:${subtopic.id}`,
                    nodeType: 'weakness',
                    subtopicId: subtopic.id,
                    conceptId: subtopic.conceptId,
                    nombre: subtopic.name,
                    descripcion: `Punto débil activo: ${subtopic.name}.`,
                    estado: 'Reforzar',
                    locked: false,
                    color: REINFORCEMENT_COLOR,
                    position: item.position,
                    conexiones: ['reinforcement'],
                    radius: 0.72,
                    labelScale: [5.4, 1.55]
                };
            }

            const count = item.overflowSubtopics.length;
            return {
                id: `weakness-group:${this.currentSession.id}`,
                nodeType: 'weakness-group',
                subtopicIds: item.overflowSubtopics.map(subtopic => subtopic.id),
                nombre: `+${count} por reforzar`,
                descripcion: `${count} puntos débiles activos adicionales.`,
                estado: 'Ver grupo',
                locked: false,
                color: REINFORCEMENT_COLOR,
                position: item.position,
                conexiones: ['reinforcement'],
                radius: 0.82,
                labelScale: [5.4, 1.55]
            };
        });
    }

    syncActiveWeaknesses() {
        const activeWeaknesses = this.getActiveWeaknesses();
        const nodeData = this.buildWeaknessNodeData(activeWeaknesses);
        this.constellation.syncNodeGroup(WEAKNESS_NODE_GROUP, nodeData);
        this.renderWeaknessNavigation(activeWeaknesses);
    }

    renderWeaknessNavigation(activeWeaknesses) {
        const navigation = document.getElementById('weakness-navigation');
        const status = document.getElementById('weakness-navigation-status');
        const list = document.getElementById('weakness-navigation-list');
        list.replaceChildren();

        navigation.classList.toggle('hidden', !activeWeaknesses.length);
        if (!activeWeaknesses.length) {
            status.textContent = '';
            return;
        }

        status.textContent = activeWeaknesses.length > MAX_VISIBLE_WEAKNESS_NODES
            ? `${activeWeaknesses.length} activos. La constelación agrupa los adicionales; todos pueden seleccionarse aquí.`
            : `${activeWeaknesses.length} activo${activeWeaknesses.length === 1 ? '' : 's'}. Selecciona uno para abrir Refuerza con ese enfoque.`;

        for (const subtopic of activeWeaknesses) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'weakness-button';
            button.dataset.weaknessSubtopicId = subtopic.id;
            button.textContent = `Reforzar ${subtopic.name}`;
            list.appendChild(button);
        }
    }

    applySessionState() {
        for (const nodeId of PRIMARY_NODE_IDS) {
            const stage = this.getStage(nodeId);
            const node = this.constellation.findNodeById(nodeId);
            const button = document.querySelector(`[data-node-id="${nodeId}"]`);
            const label = this.getStageLabel(stage.status);
            const locked = stage.status === 'locked';

            if (node && (
                node.userData.estado !== label ||
                node.userData.locked !== locked
            )) {
                this.constellation.updateNodeMetadata(node, {
                    estado: label,
                    locked
                });
            }

            if (button) {
                button.setAttribute('aria-disabled', String(locked));
                button.querySelector('.stage-button-state').textContent = label;
            }
        }

        this.syncActiveWeaknesses();

        if (this.selectedNode) {
            const data = this.selectedDialogData || this.selectedNode.userData;
            if (PRIMARY_NODE_IDS.includes(data.id)) {
                const stage = this.getStage(data.id);
                data.estado = this.getStageLabel(stage.status);
                data.locked = stage.status === 'locked';
            }
            const dialog = document.getElementById('node-dialog');
            dialog.classList.toggle('is-locked', data.locked);
            document.getElementById('dialog-node-state').textContent =
                `Estado: ${data.estado}`;
        }

        this.updateAllNodeStates();
    }

    renderNodeDialog(data) {
        document.getElementById('diagnostic-workflow').classList.add('hidden');
        const placeholder = document.getElementById('stage-placeholder');
        placeholder.classList.add('hidden');
        placeholder.replaceChildren();

        if (data.id === 'diagnostic') {
            document.getElementById('diagnostic-workflow').classList.remove('hidden');
            this.renderDiagnosticWorkflow();
            return;
        }

        placeholder.classList.remove('hidden');
        if (data.id === 'reinforcement' && !data.locked) {
            this.renderReinforcementPlaceholder(placeholder, data);
        } else if (data.id === 'assessment' && !data.locked) {
            this.renderAssessment(placeholder);
        } else if (data.id === 'assessment') {
            placeholder.textContent =
                'Demuestra permanece bloqueado hasta completar Refuerza. No se puede omitir esa etapa.';
        } else {
            placeholder.textContent =
                'Completa Diagnostica para desbloquear esta etapa.';
        }
    }

    renderReinforcementPlaceholder(container, data) {
        const content = document.createElement('section');
        content.className = 'reinforcement-focus';

        if (data.dialogMode === 'weakness') {
            const focusLabel = document.createElement('p');
            focusLabel.className = 'reinforcement-focus-note';
            focusLabel.textContent = 'Enfoque seleccionado';
            const focusName = document.createElement('h3');
            focusName.className = 'reinforcement-focus-name';
            focusName.textContent = data.focusedSubtopic.name;
            content.append(focusLabel, focusName);
        } else if (data.dialogMode === 'weakness-group') {
            const title = document.createElement('h3');
            title.textContent = 'Selecciona un punto débil';
            const list = document.createElement('div');
            list.className = 'reinforcement-focus-list';
            for (const subtopic of data.groupedSubtopics) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'reinforcement-focus-button';
                button.dataset.weaknessSubtopicId = subtopic.id;
                button.textContent = subtopic.name;
                list.appendChild(button);
            }
            content.append(title, list);
        }

        if (this.reinforcementBusy) {
            const status = document.createElement('p');
            status.className = 'reinforcement-status';
            status.setAttribute('role', 'status');
            status.textContent = this.initialReinforcementLoaded
                ? 'Generando y guardando Refuerzo inicial…'
                : 'Consultando Refuerzo inicial guardado…';
            content.appendChild(status);
            container.appendChild(content);
            return;
        }

        if (!this.initialReinforcementLoaded) {
            const status = document.createElement('p');
            status.className = 'reinforcement-status';
            status.setAttribute('role', 'status');
            status.textContent = 'Consultando Refuerzo inicial guardado…';
            content.appendChild(status);
            container.appendChild(content);
            queueMicrotask(() => this.loadInitialReinforcement());
            return;
        }

        if (this.reinforcementError && !this.initialReinforcement) {
            const error = document.createElement('p');
            error.className = 'reinforcement-error';
            error.setAttribute('role', 'alert');
            error.textContent = this.reinforcementError;
            content.appendChild(error);
        }

        if (!this.initialReinforcement) {
            const description = document.createElement('p');
            description.textContent =
                'Genera una explicación inicial separada para cada debilidad activa. El contenido se guardará y se reutilizará al recargar.';
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'reinforcement-primary';
            button.dataset.reinforcementAction = 'generate';
            button.textContent = this.reinforcementError
                ? 'Reintentar generación'
                : 'Generar Refuerzo inicial';
            content.append(description, button);
            container.appendChild(content);
            return;
        }

        const meta = document.createElement('p');
        meta.className = 'reinforcement-generation-meta';
        meta.textContent = this.initialReinforcement.generationMode === 'gemini'
            ? 'Contenido generado con Gemini y guardado en la sesión.'
            : 'Contenido del catálogo local de demostración, guardado en la sesión.';
        content.appendChild(meta);

        const selectedContents = this.getVisibleInitialReinforcementContents(
            data
        );
        if (!selectedContents.length) {
            const empty = document.createElement('p');
            empty.className = 'reinforcement-status';
            empty.textContent =
                'El Refuerzo inicial persistido no contiene este subtema. No se regeneró para proteger el contenido existente.';
            content.appendChild(empty);
        }

        for (const item of selectedContents) {
            const article = document.createElement('article');
            article.className = 'reinforcement-content-card';
            const title = document.createElement('h3');
            title.textContent = item.subtopicName;
            article.appendChild(title);
            this.appendReinforcementField(
                article,
                'Objetivo',
                item.objective
            );
            this.appendReinforcementTheory(article, item);
            this.appendReinforcementExample(article, item);
            this.appendReinforcementField(
                article,
                'Error frecuente',
                item.commonError
            );
            this.appendReinforcementField(
                article,
                'Por qué fue recomendado',
                item.recommendationReason
            );
            content.appendChild(article);
        }

        this.renderReinforcementActivities(content);
        this.renderDeltaReinforcement(content);
        container.appendChild(content);
    }

    appendReinforcementField(container, label, value) {
        const section = document.createElement('section');
        section.className = 'reinforcement-content-section';
        const title = document.createElement('h4');
        title.textContent = label;
        const paragraph = document.createElement('p');
        paragraph.textContent = value;
        section.append(title, paragraph);
        container.appendChild(section);
    }

    appendReinforcementTheory(container, item) {
        const details = document.createElement('details');
        details.className = 'reinforcement-content-section reinforcement-theory';
        details.dataset.reinforcementTheory = item.subtopicId;
        const summary = document.createElement('summary');
        summary.textContent = 'Abrir explicación breve';
        const paragraph = document.createElement('p');
        paragraph.textContent = item.explanation;
        details.append(summary, paragraph);
        container.appendChild(details);
    }

    appendReinforcementExample(container, item) {
        const section = document.createElement('section');
        section.className = 'reinforcement-content-section';
        const title = document.createElement('h4');
        title.textContent = 'Ejemplo resuelto';
        const paragraph = document.createElement('p');
        paragraph.textContent = item.workedExample;
        const reviewed = Boolean(
            this.reinforcementActivities?.requirements?.exampleReviewed
        );
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'reinforcement-secondary';
        button.dataset.reinforcementAction = 'example-reviewed';
        const pending = Boolean(
            this.uiStore.getState().reinforcement.pendingAction
        );
        button.disabled = reviewed || pending;
        button.textContent = this.getReinforcementExampleButtonLabel(
            reviewed,
            pending
        );
        section.append(title, paragraph, button);
        container.appendChild(section);
    }

    renderReinforcementActivities(container) {
        const section = document.createElement('section');
        section.className = 'reinforcement-activities';
        const title = document.createElement('h3');
        title.textContent = 'Flashcards y práctica guiada';
        section.appendChild(title);

        if (this.reinforcementError) {
            const error = document.createElement('p');
            error.className = 'reinforcement-error';
            error.setAttribute('role', 'alert');
            error.textContent = this.reinforcementError;
            section.appendChild(error);
        }

        if (!this.reinforcementActivitiesLoaded) {
            const status = document.createElement('p');
            status.className = 'reinforcement-status';
            status.setAttribute('role', 'status');
            status.textContent = 'Recuperando actividades guardadas…';
            section.appendChild(status);
            container.appendChild(section);
            queueMicrotask(() => this.loadReinforcementActivities());
            return;
        }

        if (!this.reinforcementActivities?.generated) {
            const description = document.createElement('p');
            description.textContent =
                'Genera entre cinco y ocho flashcards y exactamente dos ejercicios. Se guardarán para continuar después.';
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'reinforcement-primary';
            button.dataset.reinforcementAction = 'generate-activities';
            button.textContent = 'Generar flashcards y práctica';
            button.disabled = Boolean(
                this.uiStore.getState().reinforcement.pendingAction
            );
            section.append(description, button);
            container.appendChild(section);
            return;
        }

        this.appendReinforcementRequirements(section);
        this.appendAdaptiveFlashcards(section);
        this.appendGuidedExercises(section);
        container.appendChild(section);
    }

    appendReinforcementRequirements(container) {
        const requirements = this.reinforcementActivities.requirements;
        const list = document.createElement('ul');
        list.className = 'reinforcement-requirements';
        const values = [
            [requirements.theoryOpened, 'Explicación abierta'],
            [requirements.exampleReviewed, 'Ejemplo revisado'],
            [
                requirements.reviewedFlashcards >= requirements.requiredFlashcards,
                `${requirements.reviewedFlashcards} de ${requirements.requiredFlashcards} flashcards distintas revisadas`
            ],
            [
                requirements.completedExercises === requirements.requiredExercises,
                `${requirements.completedExercises} de ${requirements.requiredExercises} ejercicios completados`
            ]
        ];
        for (const [completed, label] of values) {
            const item = document.createElement('li');
            item.classList.toggle('is-complete', completed);
            item.textContent = `${completed ? 'Completado:' : 'Pendiente:'} ${label}`;
            list.appendChild(item);
        }
        container.appendChild(list);

        if (requirements.allComplete) {
            const status = document.createElement('p');
            status.className = 'reinforcement-complete';
            status.setAttribute('role', 'status');
            status.textContent = 'Refuerza completado. Demuestra está disponible.';
            container.appendChild(status);
        }
    }

    appendAdaptiveFlashcards(container) {
        const cards = this.reinforcementActivities.flashcards || [];
        const state = this.uiStore.getState().reinforcement;
        let card = cards.find(item => item.id === state.currentFlashcardId);
        if (!card) {
            card = cards.find(item => item.id ===
                this.reinforcementActivities.nextFlashcardId) || cards[0];
            if (card) {
                queueMicrotask(() => this.uiStore.dispatch({
                    type: 'reinforcement/select-flashcard',
                    cardId: card.id
                }));
            }
        }
        if (!card) return;

        const region = document.createElement('section');
        region.className = 'reinforcement-flashcards';
        const title = document.createElement('h4');
        title.textContent = `Flashcard prioritaria · ${card.subtopicName}`;
        const cardButton = document.createElement('button');
        cardButton.type = 'button';
        cardButton.className = 'reinforcement-flashcard';
        cardButton.dataset.reinforcementAction = 'flip-card';
        cardButton.dataset.flashcardId = card.id;
        const flipped = state.flippedFlashcardId === card.id;
        cardButton.setAttribute('aria-pressed', String(flipped));
        cardButton.textContent = flipped ? card.back : card.front;
        const instruction = document.createElement('p');
        instruction.className = 'reinforcement-card-meta';
        instruction.textContent = flipped
            ? 'Indica cuánto recordabas.'
            : 'Activa la tarjeta para mostrar el reverso.';
        region.append(title, cardButton, instruction);

        if (flipped) {
            const actions = document.createElement('div');
            actions.className = 'reinforcement-confidence-actions';
            const options = [
                [5, 'La sabía'],
                [3, 'Dudé'],
                [1, 'No la sabía']
            ];
            for (const [confidence, label] of options) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'reinforcement-secondary';
                button.dataset.reinforcementAction = 'review-card';
                button.dataset.flashcardId = card.id;
                button.dataset.confidence = String(confidence);
                button.textContent = label;
                button.disabled = Boolean(state.pendingAction);
                actions.appendChild(button);
            }
            region.appendChild(actions);
        }

        if (card.reviewCount) {
            const review = document.createElement('p');
            review.className = 'reinforcement-card-meta';
            const reviewedAt = card.lastReviewedAt
                ? new Date(card.lastReviewedAt).toLocaleString('es-PE')
                : 'sin fecha';
            const confidence = {
                5: 'La sabía',
                3: 'Dudé',
                1: 'No la sabía'
            }[card.latestConfidence] || 'Sin registrar';
            review.textContent =
                `Confianza: ${confidence}. Revisiones: ${card.reviewCount}. Última: ${reviewedAt}.`;
            region.appendChild(review);
        }
        container.appendChild(region);
    }

    appendGuidedExercises(container) {
        const heading = document.createElement('h4');
        heading.textContent = 'Dos ejercicios guiados';
        container.appendChild(heading);
        const state = this.uiStore.getState().reinforcement;

        for (const [index, exercise] of
            this.reinforcementActivities.exercises.entries()) {
            const form = document.createElement('form');
            form.className = 'reinforcement-exercise';
            form.dataset.guidedExerciseId = exercise.id;
            const fieldset = document.createElement('fieldset');
            fieldset.disabled = exercise.completed || Boolean(state.pendingAction);
            const legend = document.createElement('legend');
            legend.textContent = `Ejercicio ${index + 1}: ${exercise.prompt}`;
            fieldset.appendChild(legend);

            exercise.options.forEach((option, optionIndex) => {
                const label = document.createElement('label');
                label.className = 'reinforcement-exercise-option';
                const input = document.createElement('input');
                input.type = 'radio';
                input.name = `exercise-${exercise.id}`;
                input.value = String(optionIndex);
                input.required = true;
                label.append(input, document.createTextNode(option));
                fieldset.appendChild(label);
            });
            const actions = document.createElement('div');
            actions.className = 'reinforcement-exercise-actions';
            const hintButton = document.createElement('button');
            hintButton.type = 'button';
            hintButton.className = 'reinforcement-secondary';
            hintButton.dataset.reinforcementAction = 'toggle-hint';
            hintButton.dataset.exerciseId = exercise.id;
            hintButton.textContent = 'Pista';
            hintButton.disabled = exercise.completed;
            const submit = document.createElement('button');
            submit.type = 'submit';
            submit.className = 'reinforcement-primary';
            submit.textContent = exercise.canRetry
                ? 'Enviar segundo intento'
                : 'Enviar respuesta';
            actions.append(hintButton, submit);
            fieldset.appendChild(actions);
            form.appendChild(fieldset);

            if (state.visibleHintExerciseIds.includes(exercise.id)) {
                const hint = document.createElement('p');
                hint.className = 'reinforcement-hint';
                hint.textContent = exercise.hint;
                form.appendChild(hint);
            }
            if (exercise.feedback) {
                const feedback = document.createElement('p');
                feedback.className = exercise.latestResult?.isCorrect
                    ? 'reinforcement-feedback is-correct'
                    : 'reinforcement-feedback is-error';
                feedback.setAttribute('role', 'status');
                feedback.textContent = exercise.feedback;
                form.appendChild(feedback);
            }
            const attempt = document.createElement('p');
            attempt.className = 'reinforcement-card-meta';
            attempt.textContent = exercise.completed
                ? `Completado en ${exercise.attemptCount} intento(s).`
                : `Intentos usados: ${exercise.attemptCount} de 2.`;
            form.appendChild(attempt);
            container.appendChild(form);
        }
    }

    getVisibleInitialReinforcementContents(data) {
        const contents = this.initialReinforcement?.contents || [];
        if (data.dialogMode === 'weakness') {
            return contents.filter(
                item => item.subtopicId === data.focusedSubtopic.id
            );
        }
        if (data.dialogMode === 'weakness-group') {
            const ids = new Set(
                data.groupedSubtopics.map(item => item.id)
            );
            return contents.filter(item => ids.has(item.subtopicId));
        }
        return contents;
    }

    refreshReinforcementDialog() {
        if (this.selectedDialogData?.id !== 'reinforcement') return;
        this.renderNodeDialog(this.selectedDialogData);
    }

    refreshReinforcementActivitiesRegion() {
        if (this.selectedDialogData?.id !== 'reinforcement') return;
        const current = document.querySelector(
            '#stage-placeholder .reinforcement-activities'
        );
        if (!current) {
            this.refreshReinforcementDialog();
            return;
        }

        const container = document.createElement('div');
        this.renderReinforcementActivities(container);
        const replacement = container.firstElementChild;
        if (replacement) current.replaceWith(replacement);
    }

    getReinforcementExampleButtonLabel(reviewed, pending) {
        if (reviewed) return 'Ejemplo revisado';
        return pending ? 'Guardando progreso…' : 'Marcar ejemplo como revisado';
    }

    syncReinforcementRequirementControls() {
        if (this.selectedDialogData?.id !== 'reinforcement') return;
        const reviewed = Boolean(
            this.reinforcementActivities?.requirements?.exampleReviewed
        );
        const pending = Boolean(
            this.uiStore.getState().reinforcement.pendingAction
        );
        document.querySelectorAll(
            '#stage-placeholder [data-reinforcement-action="example-reviewed"]'
        ).forEach(button => {
            button.disabled = reviewed || pending;
            button.textContent = this.getReinforcementExampleButtonLabel(
                reviewed,
                pending
            );
        });
    }

    syncDeltaReinforcementControls() {
        if (this.selectedDialogData?.id !== 'reinforcement') {
            return;
        }

        const root = document.querySelector(
            '#stage-placeholder .reinforcement-delta'
        );

        if (!root) {
            return;
        }

        const pending = Boolean(
            this.uiStore.getState().reinforcement.pendingAction
        );

        const retryButton = root.querySelector(
            '[data-reinforcement-action="generate-delta"]'
        );

        if (retryButton) {
            retryButton.disabled = pending;
        }

        const exampleButton = root.querySelector(
            '[data-reinforcement-action="delta-example-reviewed"]'
        );

        if (exampleButton) {
            exampleButton.disabled =
                pending ||
                Boolean(
                    this.deltaReinforcement
                        ?.requirements
                        ?.exampleReviewed
                );
        }

        root.querySelectorAll(
            '[data-reinforcement-action="review-delta-card"]'
        ).forEach(button => {
            const card = this.deltaReinforcement
                ?.activities
                ?.flashcards
                ?.find(item =>
                    item.id === button.dataset.flashcardId
                );

            button.disabled = pending || Boolean(card?.reviewed);
        });

        root.querySelectorAll('[data-delta-exercise-id]')
            .forEach(form => {
                const exercise = this.deltaReinforcement
                    ?.activities
                    ?.exercises
                    ?.find(item =>
                        item.id === form.dataset.deltaExerciseId
                    );

                const fieldset = form.querySelector('fieldset');

                if (fieldset) {
                    fieldset.disabled =
                        pending || Boolean(exercise?.completed);
                }
            });

        const assessmentButton = root.querySelector(
            '[data-reinforcement-action="open-assessment"]'
        );

        if (assessmentButton) {
            assessmentButton.disabled = pending;
        }
    }



    async loadInitialReinforcement() {
        if (this.reinforcementBusy || this.initialReinforcementLoaded ||
            !this.currentSession?.id) return;

        this.reinforcementBusy = true;
        this.reinforcementError = '';
        this.refreshReinforcementDialog();
        try {
            this.initialReinforcement =
                await this.llm.getInitialReinforcement(this.currentSession.id);
        } catch (error) {
            this.reinforcementError = error.message;
        } finally {
            this.initialReinforcementLoaded = true;
            this.reinforcementBusy = false;
            this.refreshReinforcementDialog();
        }
    }

    async generateInitialReinforcement() {
        if (this.reinforcementBusy || !this.currentSession?.id) return;

        this.reinforcementBusy = true;
        this.reinforcementError = '';
        this.refreshReinforcementDialog();
        try {
            const result = await this.llm.generateInitialReinforcement(
                this.currentSession.id
            );
            this.initialReinforcement = result.reinforcement;
            this.initialReinforcementLoaded = true;
            const session = await this.llm.getSession(this.currentSession.id);
            this.setCurrentSession(session);
        } catch (error) {
            this.reinforcementError = error.message;
            this.initialReinforcementLoaded = true;
        } finally {
            this.reinforcementBusy = false;
            this.refreshReinforcementDialog();
        }
    }

    handleReinforcementAction(element) {
        const action = element.dataset.reinforcementAction;
        if (action === 'generate') {
            this.generateInitialReinforcement();
        } else if (action === 'generate-activities') {
            this.generateReinforcementActivities();
        } else if (action === 'example-reviewed') {
            this.markReinforcementRequirement('example_reviewed');
        } else if (action === 'flip-card') {
            this.uiStore.dispatch({
                type: 'reinforcement/flip-flashcard',
                cardId: element.dataset.flashcardId
            });
        } else if (action === 'review-card') {
            this.reviewReinforcementFlashcard(
                element.dataset.flashcardId,
                Number(element.dataset.confidence)
            );
        } else if (action === 'toggle-hint') {
            this.uiStore.dispatch({
                type: 'reinforcement/toggle-hint',
                exerciseId: element.dataset.exerciseId
            });
        } else if (action === 'generate-delta') {
            this.generateDeltaReinforcement(element.dataset.attemptId);
        } else if (action === 'delta-example-reviewed') {
            this.markDeltaRequirement('example_reviewed');
        } else if (action === 'review-delta-card') {
            this.reviewDeltaFlashcard(element.dataset.flashcardId);   
        } else if (action === 'open-assessment') {
            /*
            * Protección adicional: si todavía quedó en memoria el resultado del
            * intento anterior, se limpia antes de abrir Demuestra.
            */
            if (
                this.currentSession?.status === 'assessment_available' &&
                this.assessment?.completed
            ) {
                this.resetAssessmentState();
            }

            const node = this.constellation.findNodeById('assessment');

            if (node) {
                this.selectNode(node, element);
            }
        }
    }

    beginReinforcementRequest(actionId) {
        const state = this.uiStore.getState().reinforcement;
        if (state.pendingAction) return false;
        this.reinforcementError = '';
        this.uiStore.dispatch({
            type: 'reinforcement/request-started',
            actionId
        });
        return true;
    }

    finishReinforcementRequest() {
        this.uiStore.dispatch({ type: 'reinforcement/request-finished' });
        if (this.selectedDialogData?.id === 'reinforcement' &&
            !this.deltaReinforcementLoaded &&
            this.getLatestFailedAssessmentAttemptId()) {
            queueMicrotask(() => this.refreshReinforcementDialog());
        }
    }

    createRequestId() {
        return globalThis.crypto?.randomUUID
            ? globalThis.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }

    applyReinforcementActivityResult(result, previousCardId = null) {
        this.reinforcementActivities = result.activities;
        this.reinforcementActivitiesLoaded = true;
        if (result.session) this.setCurrentSession(result.session);

        const cards = result.activities?.flashcards || [];
        const nextCard = cards.find(item => item.id !== previousCardId) ||
            cards[0] || null;
        this.uiStore.dispatch({
            type: 'reinforcement/select-flashcard',
            cardId: nextCard?.id || null
        });
    }

    async loadReinforcementActivities() {
        if (this.reinforcementActivitiesLoaded || !this.currentSession?.id ||
            !this.beginReinforcementRequest('load-activities')) return;
        try {
            const result = await this.llm.getReinforcementActivities(
                this.currentSession.id
            );
            this.applyReinforcementActivityResult(result);
        } catch (error) {
            this.reinforcementError = error.message;
            this.reinforcementActivitiesLoaded = true;
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async generateReinforcementActivities() {
        if (!this.currentSession?.id ||
            !this.beginReinforcementRequest('generate-activities')) return;
        try {
            const result = await this.llm.generateReinforcementActivities(
                this.currentSession.id
            );
            this.applyReinforcementActivityResult(result);
        } catch (error) {
            this.reinforcementError = error.message;
            this.reinforcementActivitiesLoaded = true;
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async markReinforcementRequirement(action) {
        const requirements = this.reinforcementActivities?.requirements;
        if ((action === 'theory_opened' && requirements?.theoryOpened) ||
            (action === 'example_reviewed' && requirements?.exampleReviewed)) {
            return;
        }
        if (!this.currentSession?.id ||
            !this.beginReinforcementRequest(`requirement-${action}`)) return;
        try {
            const result = await this.llm.markReinforcementRequirement(
                this.currentSession.id,
                action
            );
            this.applyReinforcementActivityResult(result);
        } catch (error) {
            this.reinforcementError = error.message;
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async reviewReinforcementFlashcard(flashcardId, confidence) {
        if (!flashcardId || ![1, 3, 5].includes(confidence) ||
            !this.currentSession?.id ||
            !this.beginReinforcementRequest(`review-${flashcardId}`)) return;
        try {
            const result = await this.llm.reviewFlashcard(
                this.currentSession.id,
                flashcardId,
                confidence,
                this.createRequestId()
            );
            this.applyReinforcementActivityResult(result, flashcardId);
        } catch (error) {
            this.reinforcementError = error.message;
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async handleGuidedExerciseSubmit(event, form) {
        event.preventDefault();
        const exerciseId = form.dataset.guidedExerciseId;
        const selected = form.querySelector('input[type="radio"]:checked');
        if (!selected) return;
        if (!this.currentSession?.id ||
            !this.beginReinforcementRequest(`exercise-${exerciseId}`)) return;
        try {
            const result = await this.llm.answerGuidedExercise(
                this.currentSession.id,
                exerciseId,
                Number(selected.value),
                this.createRequestId()
            );
            this.applyReinforcementActivityResult(result);
        } catch (error) {
            this.reinforcementError = error.message;
        } finally {
            this.finishReinforcementRequest();
        }
    }

    getLatestFailedAssessmentAttemptId() {
        const attempts = (this.currentSession?.attempts || [])
            .filter(item => item.type === 'assessment' && item.passed === false)
            .sort((left, right) => right.attemptNumber - left.attemptNumber);
        return this.assessment?.completed && !this.assessment.result?.passed
            ? this.assessment.attemptId
            : attempts[0]?.id || null;
    }

    renderDeltaReinforcement(container) {
        const attemptId = this.deltaReinforcement?.sourceAttemptId ||
            this.getLatestFailedAssessmentAttemptId();
        if (!attemptId) return;

        const section = document.createElement('section');
        section.className = 'reinforcement-delta';
        const title = document.createElement('h3');
        title.textContent = 'Tutoría de errores';
        section.appendChild(title);

        if (this.deltaReinforcementError) {
            const error = document.createElement('p');
            error.className = 'reinforcement-error';
            error.setAttribute('role', 'alert');
            error.textContent = this.deltaReinforcementError;
            section.appendChild(error);
        }

        if (!this.deltaReinforcementLoaded) {
            const status = document.createElement('p');
            status.className = 'reinforcement-status';
            status.textContent = 'Recuperando la Tutoría de errores guardada…';
            section.appendChild(status);
            container.appendChild(section);
            queueMicrotask(() => this.loadDeltaReinforcement(attemptId));
            return;
        }

        const delta = this.deltaReinforcement;
        if (!delta) {
            const description = document.createElement('p');
            description.textContent =
                'El intento permanece guardado, pero la Tutoría de errores todavía no pudo generarse.';
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'reinforcement-primary';
            retry.dataset.reinforcementAction = 'generate-delta';
            retry.dataset.attemptId = attemptId;
            retry.textContent = 'Reintentar crear Tutoría de errores';
            retry.disabled = Boolean(
                this.uiStore.getState().reinforcement.pendingAction
            );
            section.append(description, retry);
            container.appendChild(section);
            return;
        }

        const meta = document.createElement('p');
        meta.className = 'reinforcement-generation-meta';
        meta.textContent =
            `Contenido delta vinculado al intento ${delta.sourceAttemptId}. El refuerzo inicial se conserva sin cambios.`;
        section.appendChild(meta);

        for (const item of delta.contents || []) {
            const article = document.createElement('article');
            article.className = 'reinforcement-content-card is-delta';
            const heading = document.createElement('h4');
            heading.textContent = item.subtopicName;
            article.appendChild(heading);
            this.appendReinforcementField(article, 'Objetivo focalizado', item.objective);

            const theory = document.createElement('details');
            theory.className = 'reinforcement-content-section reinforcement-theory';
            theory.dataset.deltaTheory = item.subtopicId;
            theory.open = this.openDeltaTheoryIds.has(
                item.subtopicId
            );
            const summary = document.createElement('summary');
            summary.textContent = 'Abrir explicación de la confusión';
            const explanation = document.createElement('p');
            explanation.textContent = item.explanation;
            theory.append(summary, explanation);
            article.appendChild(theory);

            this.appendReinforcementField(article, 'Ejemplo diferente', item.workedExample);
            this.appendReinforcementField(article, 'Confusión detectada', item.commonError);
            article.appendChild(this.createDeltaExampleReviewButton(delta));
            section.appendChild(article);
        }

        this.appendDeltaRequirements(section, delta);
        this.appendDeltaFlashcards(section, delta);
        this.appendDeltaExercises(section, delta);
        if (delta.requirements?.allComplete) {
            const complete = document.createElement('p');
            complete.className = 'reinforcement-complete';
            complete.setAttribute('role', 'status');
            complete.textContent =
                'Tutoría de errores completada. Demuestra está disponible para un nuevo intento.';
            const assessmentButton = document.createElement('button');
            assessmentButton.type = 'button';
            assessmentButton.className = 'reinforcement-primary';
            assessmentButton.dataset.reinforcementAction = 'open-assessment';
            assessmentButton.textContent = 'Volver a Demuestra';
            section.append(complete, assessmentButton);
        }
        container.appendChild(section);
    }

    createDeltaExampleReviewButton(delta) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'reinforcement-secondary';
        button.dataset.reinforcementAction = 'delta-example-reviewed';
        const reviewed = Boolean(delta.requirements?.exampleReviewed);
        button.disabled = reviewed || Boolean(
            this.uiStore.getState().reinforcement.pendingAction
        );
        button.textContent = reviewed
            ? 'Ejemplo delta revisado'
            : 'Marcar ejemplo delta como revisado';
        return button;
    }

    appendDeltaRequirements(container, delta) {
        const requirements = delta.requirements;
        const list = document.createElement('ul');
        list.className = 'reinforcement-requirements';
        const values = [
            [requirements.theoryOpened, 'Explicación focalizada abierta'],
            [requirements.exampleReviewed, 'Ejemplo diferente revisado'],
            [
                requirements.reviewedFlashcards >= requirements.requiredFlashcards,
                `${requirements.reviewedFlashcards} de ${requirements.requiredFlashcards} flashcards delta revisadas`
            ],
            [
                requirements.completedExercises === requirements.requiredExercises,
                `${requirements.completedExercises} de ${requirements.requiredExercises} ejercicios delta completados`
            ]
        ];
        for (const [completed, label] of values) {
            const item = document.createElement('li');
            item.classList.toggle('is-complete', completed);
            item.textContent = `${completed ? 'Completado:' : 'Pendiente:'} ${label}`;
            list.appendChild(item);
        }
        container.appendChild(list);
    }

    appendDeltaFlashcards(container, delta) {
        const heading = document.createElement('h4');
        heading.textContent = 'Flashcards focalizadas';
        container.appendChild(heading);
        for (const card of delta.activities?.flashcards || []) {
            const details = document.createElement('details');
            details.className = 'reinforcement-delta-card';
            const summary = document.createElement('summary');
            summary.textContent = card.front;
            const answer = document.createElement('p');
            answer.textContent = card.back;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'reinforcement-secondary';
            button.dataset.reinforcementAction = 'review-delta-card';
            button.dataset.flashcardId = card.id;
            button.disabled = card.reviewed || Boolean(
                this.uiStore.getState().reinforcement.pendingAction
            );
            button.textContent = card.reviewed
                ? 'Revisada'
                : 'Marcar como revisada';
            details.append(summary, answer, button);
            container.appendChild(details);
        }
    }

    appendDeltaExercises(container, delta) {
        const heading = document.createElement('h4');
        heading.textContent = 'Ejercicios focalizados';
        container.appendChild(heading);
        for (const [index, exercise] of
            (delta.activities?.exercises || []).entries()) {
            const form = document.createElement('form');
            form.className = 'reinforcement-exercise is-delta';
            form.dataset.deltaExerciseId = exercise.id;
            const fieldset = document.createElement('fieldset');
            fieldset.disabled = exercise.completed || Boolean(
                this.uiStore.getState().reinforcement.pendingAction
            );
            const legend = document.createElement('legend');
            legend.textContent = `Ejercicio delta ${index + 1}: ${exercise.prompt}`;
            fieldset.appendChild(legend);
            exercise.options.forEach((option, optionIndex) => {
                const label = document.createElement('label');
                label.className = 'reinforcement-exercise-option';
                const input = document.createElement('input');
                input.type = 'radio';
                input.name = `delta-exercise-${exercise.id}`;
                input.value = String(optionIndex);
                input.required = true;
                label.append(input, document.createTextNode(option));
                fieldset.appendChild(label);
            });
            const hint = document.createElement('p');
            hint.className = 'reinforcement-hint';
            hint.textContent = exercise.hint;
            const submit = document.createElement('button');
            submit.type = 'submit';
            submit.className = 'reinforcement-primary';
            submit.textContent = exercise.canRetry
                ? 'Enviar segundo intento'
                : 'Enviar respuesta';
            fieldset.append(hint, submit);
            form.appendChild(fieldset);
            if (exercise.feedback) {
                const feedback = document.createElement('p');
                feedback.className = exercise.latestResult?.isCorrect
                    ? 'reinforcement-feedback is-correct'
                    : 'reinforcement-feedback is-error';
                feedback.setAttribute('role', 'status');
                feedback.textContent = exercise.feedback;
                form.appendChild(feedback);
            }
            container.appendChild(form);
        }
    }

    refreshDeltaReinforcementRegion() {
        if (this.selectedDialogData?.id !== 'reinforcement') return;
        const current = document.querySelector(
            '#stage-placeholder .reinforcement-delta'
        );
        if (!current) {
            this.refreshReinforcementDialog();
            return;
        }
        const holder = document.createElement('div');
        this.renderDeltaReinforcement(holder);
        const replacement = holder.firstElementChild;
        if (replacement) current.replaceWith(replacement);
    }

    applyDeltaResult(result) {
        this.setDeltaReinforcement(result.delta);
        this.deltaReinforcementLoaded = true;
        this.deltaReinforcementError = '';
        if (result.session) this.setCurrentSession(result.session);
        this.refreshDeltaReinforcementRegion();
    }

    setDeltaReinforcement(delta) {
        const previousAttemptId =
            this.deltaReinforcement?.sourceAttemptId || null;

        const nextAttemptId =
            delta?.sourceAttemptId || null;

        if (
            previousAttemptId &&
            nextAttemptId &&
            previousAttemptId !== nextAttemptId
        ) {
            this.openDeltaTheoryIds.clear();
        }

        this.deltaReinforcement = delta || null;
    }

    async loadDeltaReinforcement(attemptId) {
        if (!this.currentSession?.id || this.deltaReinforcementLoaded ||
            !this.beginReinforcementRequest('load-delta')) return;
        try {
            const result = await this.llm.getDeltaReinforcement(
                this.currentSession.id,
                attemptId
            );
            this.applyDeltaResult(result);
        } catch (error) {
            this.deltaReinforcementLoaded = true;
            this.deltaReinforcementError = error.message;
            this.refreshDeltaReinforcementRegion();
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async generateDeltaReinforcement(attemptId) {
        if (!this.currentSession?.id || !attemptId ||
            !this.beginReinforcementRequest('generate-delta')) return;
        try {
            const result = await this.llm.generateDeltaReinforcement(
                this.currentSession.id,
                attemptId
            );
            this.applyDeltaResult(result);
        } catch (error) {
            this.deltaReinforcementLoaded = true;
            this.deltaReinforcementError = error.message;
            this.refreshDeltaReinforcementRegion();
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async markDeltaRequirement(action) {
        const attemptId = this.deltaReinforcement?.sourceAttemptId;
        if (!attemptId || !this.currentSession?.id ||
            !this.beginReinforcementRequest(`delta-${action}`)) return;
        try {
            const result = await this.llm.markDeltaRequirement(
                this.currentSession.id,
                attemptId,
                action
            );
            this.applyDeltaResult(result);
        } catch (error) {
            this.deltaReinforcementError = error.message;
            this.refreshDeltaReinforcementRegion();
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async reviewDeltaFlashcard(flashcardId) {
        const attemptId = this.deltaReinforcement?.sourceAttemptId;
        if (!attemptId || !flashcardId || !this.currentSession?.id ||
            !this.beginReinforcementRequest(`delta-card-${flashcardId}`)) return;
        try {
            const result = await this.llm.reviewDeltaFlashcard(
                this.currentSession.id,
                attemptId,
                flashcardId,
                3,
                this.createRequestId()
            );
            this.applyDeltaResult(result);
        } catch (error) {
            this.deltaReinforcementError = error.message;
            this.refreshDeltaReinforcementRegion();
        } finally {
            this.finishReinforcementRequest();
        }
    }

    async handleDeltaExerciseSubmit(event, form) {
        event.preventDefault();
        const selected = form.querySelector('input[type="radio"]:checked');
        const attemptId = this.deltaReinforcement?.sourceAttemptId;
        if (!selected || !attemptId || !this.currentSession?.id ||
            !this.beginReinforcementRequest(
                `delta-exercise-${form.dataset.deltaExerciseId}`
            )) return;
        try {
            const result = await this.llm.answerDeltaExercise(
                this.currentSession.id,
                attemptId,
                form.dataset.deltaExerciseId,
                Number(selected.value),
                this.createRequestId()
            );
            this.applyDeltaResult(result);
        } catch (error) {
            this.deltaReinforcementError = error.message;
            this.refreshDeltaReinforcementRegion();
        } finally {
            this.finishReinforcementRequest();
        }
    }

    renderAssessment(container) {
        const section = document.createElement('section');
        section.className = 'assessment-workflow';
        const title = document.createElement('h3');
        title.textContent = 'Demuestra lo aprendido';
        section.appendChild(title);

        if (this.assessmentError) {
            const error = document.createElement('p');
            error.className = 'assessment-error';
            error.setAttribute('role', 'alert');
            error.textContent = this.assessmentError;
            section.appendChild(error);
        }

        if (!this.assessmentLoaded) {
            const status = document.createElement('p');
            status.className = 'assessment-status';
            status.setAttribute('role', 'status');
            status.textContent = 'Preparando o recuperando tu intento guardado…';
            section.appendChild(status);
            container.appendChild(section);
            queueMicrotask(() => this.startAssessment());
            return;
        }

        if (!this.assessment) {
            const status = document.createElement('p');
            status.className = 'assessment-status';
            status.textContent =
                'No se pudo recuperar el intento. Puedes reintentar sin perder el progreso guardado.';
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'assessment-primary';
            retry.dataset.assessmentAction = 'retry-start';
            retry.textContent = 'Reintentar';
            retry.disabled = Boolean(
                this.uiStore.getState().assessment.pendingAction
            );
            section.append(status, retry);
            container.appendChild(section);
            return;
        }

        if (this.assessment.completed) {
            this.appendAssessmentResult(section);
        } else {
            this.appendAssessmentQuestion(section);
        }
        container.appendChild(section);
    }

    appendAssessmentQuestion(container) {
        const assessment = this.assessment;
        const question = assessment.currentQuestion;
        if (!question) {
            const status = document.createElement('p');
            status.className = 'assessment-status';
            status.textContent = 'Recuperando la siguiente pregunta…';
            container.appendChild(status);
            return;
        }

        const progress = document.createElement('p');
        progress.className = 'assessment-progress';
        progress.textContent =
            `Pregunta ${question.position} de ${assessment.totalQuestions}`;
        const subtopic = document.createElement('p');
        subtopic.className = 'assessment-subtopic';
        subtopic.textContent = `Subtema: ${question.subtopicName}`;
        const form = document.createElement('form');
        form.className = 'assessment-question';
        form.dataset.assessmentQuestionId = question.id;
        const fieldset = document.createElement('fieldset');
        const pending = Boolean(
            this.uiStore.getState().assessment.pendingAction
        );
        fieldset.disabled = pending;
        const legend = document.createElement('legend');
        legend.textContent = question.text;
        fieldset.appendChild(legend);

        const selectedOptionId =
            this.uiStore.getState().assessment.selectedOptionId;
        for (const option of question.options) {
            const label = document.createElement('label');
            label.className = 'assessment-option';
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'assessment-option';
            input.value = option.id;
            input.checked = selectedOptionId === option.id;
            const optionId = document.createElement('span');
            optionId.className = 'assessment-option-id';
            optionId.textContent = option.id;
            const text = document.createElement('span');
            text.textContent = option.text;
            label.append(input, optionId, text);
            fieldset.appendChild(label);
        }

        const submit = document.createElement('button');
        submit.type = 'submit';
        submit.className = 'assessment-primary';
        submit.textContent = pending ? 'Guardando…' : 'Guardar respuesta';
        submit.disabled = pending || !selectedOptionId;
        fieldset.appendChild(submit);
        form.appendChild(fieldset);
        container.append(progress, subtopic, form);
    }

    appendAssessmentResult(container) {
        const result = this.assessment.result;
        const resultSection = document.createElement('section');
        resultSection.className = result.passed
            ? 'assessment-result is-passed'
            : 'assessment-result is-failed';
        resultSection.tabIndex = -1;

        const title = document.createElement('h4');
        title.textContent = result.passed
            ? 'Demuestra completado'
            : result.supportRecommended
                ? 'Se recomienda apoyo adicional'
                : 'Intento finalizado';
        const score = document.createElement('p');
        score.className = 'assessment-score';
        score.textContent =
            `${result.correctCount} de ${this.assessment.totalQuestions} respuestas correctas · ${result.score} %`;
        const status = document.createElement('p');
        status.textContent = result.passed
            ? 'Aprobaste al alcanzar al menos cuatro respuestas correctas. La sesión quedó completada.'
            : `El intento ${this.assessment.attemptNumber} quedó guardado. Fallos consecutivos: ${result.failureCount}.`;
        resultSection.append(title, score, status);

        const announcement = document.createElement('p');
        announcement.className = 'assessment-route-announcement';
        announcement.setAttribute('role', 'status');
        announcement.textContent = this.assessmentRouteAnnouncement ||
            (result.supportRecommended
                ? 'La sesión permanece en Demuestra y no redirige automáticamente.'
                : result.passed
                    ? 'La ruta de aprendizaje está completada.'
                    : 'Refuerza está disponible para revisar únicamente los errores de este intento.');
        resultSection.appendChild(announcement);

        if (result.passed) {
            const completion = document.createElement('section');
            completion.className = 'assessment-completion';
            completion.setAttribute('role', 'status');
            completion.setAttribute('aria-live', 'polite');

            const completionTitle = document.createElement('h5');
            completionTitle.textContent = result.score === 100
                ? '¡Excelente trabajo! Completaste la ruta con puntuación perfecta.'
                : '¡Felicitaciones! Completaste tu ruta de aprendizaje.';

            const completionText = document.createElement('p');
            completionText.textContent = result.score === 100
                ? 'Demostraste dominio en las cinco preguntas de esta evaluación.'
                : 'Alcanzaste el nivel requerido de dominio y superaste Demuestra.';

            const newTopicButton = document.createElement('button');
            newTopicButton.type = 'button';
            newTopicButton.className = 'assessment-primary';
            newTopicButton.dataset.assessmentAction = 'new-topic';
            newTopicButton.textContent = 'Estudiar otro tema';

            completion.append(
                completionTitle,
                completionText,
                newTopicButton
            );

            resultSection.appendChild(completion);

            this.appendAssessmentStrengths(
                resultSection,
                result.strengths
            );
        } else {
            this.appendAssessmentAffectedConcepts(
                resultSection,
                result.affectedConcepts
            );
            if (this.deltaReinforcementError) {
                const deltaError = document.createElement('p');
                deltaError.className = 'assessment-error';
                deltaError.textContent = this.deltaReinforcementError;
                resultSection.appendChild(deltaError);
            }
            if (result.supportRecommended ||
                this.currentSession?.status === 'paused') {
                this.appendAssessmentSupportActions(resultSection);
            } else {
                const review = document.createElement('button');
                review.type = 'button';
                review.className = 'assessment-primary';
                review.dataset.assessmentAction = 'review-errors';
                review.textContent = 'Repasar errores en Refuerza';
                review.disabled = Boolean(
                    this.uiStore.getState().assessment.pendingAction
                );
                resultSection.appendChild(review);
            }
        }

        this.appendAssessmentQuestionReview(
            resultSection,
            result.questionReview || []
        );
        container.appendChild(resultSection);
    }

    appendAssessmentStrengths(container, strengths) {
        const section = document.createElement('section');
        section.className = 'assessment-result-section';
        const title = document.createElement('h5');
        title.textContent = 'Fortalezas demostradas';
        const list = document.createElement('ul');
        for (const strength of strengths || []) {
            const item = document.createElement('li');
            item.textContent = strength.name;
            list.appendChild(item);
        }
        if (!list.children.length) {
            const item = document.createElement('li');
            item.textContent = 'El puntaje de aprobación quedó registrado.';
            list.appendChild(item);
        }
        section.append(title, list);
        container.appendChild(section);
    }

    appendAssessmentAffectedConcepts(container, concepts) {
        const section = document.createElement('section');
        section.className = 'assessment-result-section';
        const title = document.createElement('h5');
        title.textContent = 'Conceptos que requieren refuerzo';
        section.appendChild(title);
        for (const concept of concepts || []) {
            const article = document.createElement('article');
            article.className = 'assessment-concept';
            const heading = document.createElement('h6');
            heading.textContent = concept.name;
            const list = document.createElement('ul');
            for (const confusion of concept.confusions || []) {
                const item = document.createElement('li');
                item.textContent = confusion.description;
                list.appendChild(item);
            }
            article.append(heading, list);
            section.appendChild(article);
        }
        container.appendChild(section);
    }

    appendAssessmentSupportActions(container) {
        const actions = document.createElement('div');
        actions.className = 'assessment-support-actions';
        const pending = Boolean(this.uiStore.getState().assessment.pendingAction);
        const paused = this.currentSession?.status === 'paused';
        const definitions = paused
            ? [
                ['resume-support', 'Reanudar pantalla de soporte'],
                ['new-topic', 'Comenzar otro tema']
            ]
            : [
                ['pause-support', 'Pausar sesión'],
                ['retry-support', 'Intentar nuevamente'],
                ['copy-summary', 'Copiar resumen para docente'],
                ['new-topic', 'Comenzar otro tema']
            ];
        for (const [action, label] of definitions) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = action === 'retry-support'
                ? 'assessment-primary'
                : 'assessment-secondary';
            button.dataset.assessmentAction = action;
            button.textContent = label;
            button.disabled = pending;
            actions.appendChild(button);
        }
        container.appendChild(actions);
    }

    appendAssessmentQuestionReview(container, questions) {
        const section = document.createElement('section');
        section.className = 'assessment-question-review';
        const title = document.createElement('h5');
        title.textContent = 'Revisión del intento';
        const clarification = document.createElement('p');
        clarification.className = 'assessment-limitation';
        clarification.textContent =
            'Se muestra la retroalimentación de tu alternativa. No se presenta una tabla completa de claves correctas.';
        section.append(title, clarification);

        for (const question of questions) {
            const article = document.createElement('article');
            article.className = question.outcome === 'correct'
                ? 'assessment-review-item is-correct'
                : 'assessment-review-item is-error';
            const heading = document.createElement('h6');
            heading.textContent = `Pregunta ${question.position} · ${question.subtopicName}`;
            const prompt = document.createElement('p');
            prompt.textContent = question.questionText;
            const selected = document.createElement('p');
            selected.textContent =
                `Tu alternativa: ${question.selectedOptionId}. ${question.selectedOptionText}`;
            const feedback = document.createElement('p');
            feedback.textContent = question.outcome === 'correct'
                ? `Evidencia favorable: ${question.feedback}`
                : `Confusión detectada: ${question.confusion}`;
            article.append(heading, prompt, selected, feedback);

            const form = document.createElement('form');
            form.className = 'assessment-report-form';
            form.dataset.assessmentReportQuestionId = question.questionId;
            form.dataset.selectedOptionId = question.selectedOptionId;
            const label = document.createElement('label');
            const textareaId = `assessment-report-${question.questionId}`;
            label.htmlFor = textareaId;
            label.textContent = 'Comentario opcional';
            const textarea = document.createElement('textarea');
            textarea.id = textareaId;
            textarea.name = 'comment';
            textarea.maxLength = 1000;
            textarea.rows = 2;
            textarea.disabled = question.reported;
            const button = document.createElement('button');
            button.type = 'submit';
            button.className = 'assessment-secondary';
            button.textContent = question.reported
                ? 'Pregunta reportada'
                : 'Reportar pregunta confusa';
            button.disabled = question.reported || Boolean(
                this.uiStore.getState().assessment.pendingAction
            );
            form.append(label, textarea, button);
            const message = document.createElement('p');
            message.className = 'assessment-report-status';
            message.setAttribute('role', 'status');
            message.textContent = this.assessmentReportMessages.get(
                question.questionId
            ) || '';
            form.appendChild(message);
            article.appendChild(form);
            section.appendChild(article);
        }
        container.appendChild(section);
    }

    buildTeacherSummary() {
        const result = this.assessment?.result;
        const concepts = (result?.affectedConcepts || []).map(concept => {
            const confusions = concept.confusions
                .map(item => item.description)
                .join(' ');
            return `- ${concept.name}: ${confusions}`;
        }).join('\n');
        return [
            `Tema: ${this.currentSession?.topic || 'Sin tema'}`,
            `Intento: ${this.assessment?.attemptNumber || ''}`,
            `Puntuación: ${result?.score ?? 0} %`,
            `Fallos consecutivos: ${result?.failureCount ?? 0}`,
            'Conceptos afectados:',
            concepts || '- Sin detalle disponible.'
        ].join('\n');
    }

    async handleAssessmentReportSubmit(event, form) {
        event.preventDefault();
        const questionId = form.dataset.assessmentReportQuestionId;
        if (!questionId || !this.assessment?.attemptId ||
            !this.currentSession?.id ||
            !this.beginAssessmentRequest(`report-${questionId}`)) return;
        try {
            const result = await this.llm.reportAssessmentQuestion(
                this.currentSession.id,
                {
                    attemptId: this.assessment.attemptId,
                    questionId,
                    selectedOptionId: form.dataset.selectedOptionId,
                    comment: form.elements.comment.value.trim(),
                    requestId: this.createRequestId()
                }
            );
            this.assessmentReportMessages.set(
                questionId,
                'Reporte guardado. La puntuación no fue modificada.'
            );
            this.applyAssessmentResult(result);
        } catch (error) {
            this.assessmentReportMessages.set(questionId, error.message);
        } finally {
            this.finishAssessmentRequest();
            this.focusAssessmentContent();
        }
    }

    refreshAssessmentRegion() {
        if (this.selectedDialogData?.id !== 'assessment') return;
        const current = document.querySelector(
            '#stage-placeholder .assessment-workflow'
        );
        if (!current) {
            this.renderNodeDialog(this.selectedDialogData);
            return;
        }
        const holder = document.createElement('div');
        this.renderAssessment(holder);
        const replacement = holder.firstElementChild;
        if (replacement) current.replaceWith(replacement);
    }

    syncAssessmentSubmitControl() {
        if (this.selectedDialogData?.id !== 'assessment') return;
        const submit = document.querySelector(
            '#stage-placeholder [data-assessment-question-id] button[type="submit"]'
        );
        if (!submit) return;
        const state = this.uiStore.getState().assessment;
        submit.disabled = Boolean(state.pendingAction) ||
            !state.selectedOptionId;
    }

    beginAssessmentRequest(actionId) {
        const state = this.uiStore.getState().assessment;
        if (state.pendingAction) return false;
        this.assessmentError = '';
        this.uiStore.dispatch({
            type: 'assessment/request-started',
            actionId
        });
        return true;
    }

    finishAssessmentRequest() {
        this.uiStore.dispatch({ type: 'assessment/request-finished' });
    }

    applyAssessmentResult(result) {
        const previousAssessment = this.assessment;
        this.assessment = result.assessment;
        this.assessmentLoaded = true;
        this.assessmentError = '';
        if (Object.hasOwn(result, 'delta')) {
            this.setDeltaReinforcement(result.delta);
            this.deltaReinforcementLoaded = true;
            this.deltaReinforcementError = '';
        }

        if (result.deltaGenerationError) {
            this.deltaReinforcement = null;
            this.deltaReinforcementError =
                result.deltaGenerationError.message;
            this.deltaReinforcementLoaded = true;
        }
        if (result.session) this.setCurrentSession(result.session);
        this.uiStore.dispatch({
            type: 'assessment/select-option',
            optionId: null
        });

        const justFailed = !previousAssessment?.completed &&
            this.assessment?.completed &&
            !this.assessment.result?.passed;
        if (justFailed) {
            if (this.assessment.result.supportRecommended) {
                this.assessmentRouteAnnouncement =
                    'Se alcanzó el tercer fallo consecutivo. La sesión permanece en Demuestra y recomienda apoyo adicional.';
            } else {
                this.assessmentRouteAnnouncement =
                    'Demuestra habilitó Refuerza para revisar los conceptos afectados. No se realizó una redirección automática.';
                this.constellation.highlightRoute(
                    'assessment',
                    'reinforcement',
                    {
                        reducedMotion: window.matchMedia(
                            '(prefers-reduced-motion: reduce)'
                        ).matches
                    }
                );
            }
        }
    }

    async startAssessment() {
        if (!this.currentSession?.id ||
            !this.beginAssessmentRequest('start')) return;
        try {
            const result = this.currentSession.status === 'assessment_available'
                ? await this.llm.startAssessment(this.currentSession.id)
                : await this.llm.getAssessment(this.currentSession.id);
            this.applyAssessmentResult(result);
        } catch (error) {
            this.assessment = null;
            this.assessmentLoaded = true;
            this.assessmentError = error.message;
        } finally {
            this.finishAssessmentRequest();
            this.focusAssessmentContent();
        }
    }

    async handleAssessmentAction(element) {
        const action = element.dataset.assessmentAction;
        if (action === 'retry-start') {
            this.assessmentLoaded = false;
            this.startAssessment();
            return;
        }
        if (action === 'review-errors') {
            const node = this.constellation.findNodeById('reinforcement');
            if (node) this.selectNode(node, element);
            return;
        }
        if (action === 'new-topic') {
            this.prepareNewTopic();
            return;
        }
        if (action === 'copy-summary') {
            try {
                await navigator.clipboard.writeText(this.buildTeacherSummary());
                this.assessmentRouteAnnouncement =
                    'Resumen copiado para compartir con un docente o tutor.';
            } catch {
                this.assessmentError =
                    'No se pudo copiar el resumen. Revisa el permiso del portapapeles.';
            }
            this.refreshAssessmentRegion();
            return;
        }
        const supportActions = {
            'pause-support': 'pause',
            'resume-support': 'resume',
            'retry-support': 'retry'
        };
        const supportAction = supportActions[action];
        if (!supportAction || !this.currentSession?.id ||
            !this.beginAssessmentRequest(action)) return;
        try {
            const result = await this.llm.transitionSupport(
                this.currentSession.id,
                supportAction
            );
            this.applyAssessmentResult(result);
            if (supportAction === 'retry') {
                const node = this.constellation.findNodeById('reinforcement');
                if (node) this.selectNode(node, element);
            }
        } catch (error) {
            this.assessmentError = error.message;
        } finally {
            this.finishAssessmentRequest();
            this.focusAssessmentContent();
        }
    }

    async handleAssessmentSubmit(event, form) {
        event.preventDefault();
        const question = this.assessment?.currentQuestion;
        const selectedOptionId =
            this.uiStore.getState().assessment.selectedOptionId;
        if (!question || form.dataset.assessmentQuestionId !== question.id ||
            !selectedOptionId || !this.currentSession?.id ||
            !this.beginAssessmentRequest(`answer-${question.id}`)) return;
        try {
            const result = await this.llm.answerAssessment(
                this.currentSession.id,
                this.assessment.attemptId,
                question.id,
                selectedOptionId,
                this.createRequestId()
            );
            this.applyAssessmentResult(result);
        } catch (error) {
            this.assessmentError = error.message;
        } finally {
            this.finishAssessmentRequest();
            this.focusAssessmentContent();
        }
    }

    focusAssessmentContent() {
        if (this.selectedDialogData?.id !== 'assessment') return;
        requestAnimationFrame(() => {
            const target = document.querySelector(
                '#stage-placeholder .assessment-option input:not([disabled])'
            ) || document.querySelector(
                '#stage-placeholder .assessment-result'
            );
            target?.focus();
        });
    }

    focusDialogContent(nodeId) {
        requestAnimationFrame(() => {
            if (nodeId !== 'diagnostic') {
                const target = document.querySelector(
                    '#stage-placeholder button:not([disabled])'
                ) || document.getElementById('dialog-close');
                target.focus();
                return;
            }

            const section = [
                'diagnostic-source-form',
                'diagnostic-confirm-form',
                'diagnostic-question-form',
                'diagnostic-summary'
            ].map(id => document.getElementById(id))
                .find(element => !element.classList.contains('hidden'));

            const target = section?.querySelector(
                'input:not([disabled]), textarea:not([disabled]), button:not([disabled])'
            ) || section;
            target?.focus();
        });
    }

    showDiagnosticSection(sectionId) {
        [
            'diagnostic-source-form',
            'diagnostic-confirm-form',
            'diagnostic-question-form',
            'diagnostic-summary'
        ].forEach(id => {
            document.getElementById(id).classList.toggle('hidden', id !== sectionId);
        });
        this.clearDiagnosticError();
    }

    renderDiagnosticWorkflow() {
        if (this.preparingNewTopic) {
            this.showDiagnosticSection('diagnostic-source-form');
            return;
        }

        const diagnosticStage = this.getStage('diagnostic');
        if (diagnosticStage.status === 'completed') {
            this.renderDiagnosticSummary();
            return;
        }
        if (this.currentSession?.status === 'diagnostic_in_progress') {
            this.renderDiagnosticQuestion();
            return;
        }
        if (this.detectedAnalysis) {
            this.renderDiagnosticConfirmation();
            return;
        }

        const draft = diagnosticStage.progress?.analysisDraft;
        if (this.currentSession?.status === 'diagnostic_pending' && draft) {
            this.detectedAnalysis = {
                documentTitle: draft.documentTitle || null,
                topic: draft.topic || this.currentSession.topic || '',
                subtopics: Array.isArray(draft.subtopics) ? draft.subtopics : [],
                analysisMode: draft.analysisMode || 'manual',
                generationMode: draft.generationMode || null,
                analysisWarnings: Array.isArray(draft.analysisWarnings)
                    ? draft.analysisWarnings
                    : [],
                sourceContext: Array.isArray(draft.sourceContext)
                    ? draft.sourceContext
                    : [],
                documentStructure: draft.documentStructure || {}
            };
            if (this.currentSession.source?.type === 'pdf') {
                this.currentPdfMetadata = this.currentSession.source;
                document.getElementById('diagnostic-pdf-status').textContent =
                    `PDF asociado: ${this.currentSession.source.name || 'documento PDF'}. ` +
                    'Se restauraron metadatos y fragmentos derivados.';
            }
            this.renderDiagnosticConfirmation();
            return;
        }

        const confirmedSubtopics = diagnosticStage.progress?.confirmedSubtopics;
        if (this.currentSession?.status === 'diagnostic_pending' &&
            Array.isArray(confirmedSubtopics) && confirmedSubtopics.length) {
            this.detectedAnalysis = {
                documentTitle: null,
                topic: this.currentSession.topic || '',
                subtopics: confirmedSubtopics,
                analysisMode: 'manual',
                generationMode: diagnosticStage.progress?.generationMode || null,
                analysisWarnings: [],
                sourceContext: []
            };
            this.renderDiagnosticConfirmation();
            return;
        }

        this.showDiagnosticSection('diagnostic-source-form');
        if (this.currentSession?.status === 'diagnostic_pending') {
            document.getElementById('diagnostic-topic').value =
                this.currentSession.topic || '';
        }
    }

    getAnalysisOriginLabel(mode) {
        if (mode === 'gemini') return 'Sugerido con IA';
        if (mode === 'local_headings') {
            return 'Sugerido mediante análisis del documento';
        }
        return 'Editado manualmente';
    }

    renderDiagnosticConfirmation() {
        if (!this.detectedAnalysis) return;
        const analysis = this.detectedAnalysis;
        document.getElementById('diagnostic-confirmed-topic').value =
            analysis.topic || '';
        document.getElementById('diagnostic-subtopics').value =
            (analysis.subtopics || []).map(item => item.name).join('\n');
        document.getElementById('diagnostic-subtopics-help').textContent =
            'Escribe un subtema por línea. Confirma entre dos y cuatro.';

        const titleGroup = document.getElementById(
            'diagnostic-document-title-group'
        );
        const title = document.getElementById('diagnostic-document-title');
        title.textContent = analysis.documentTitle || '';
        titleGroup.classList.toggle('hidden', !analysis.documentTitle);
        document.getElementById('diagnostic-analysis-origin').textContent =
            this.getAnalysisOriginLabel(analysis.analysisMode);

        const warnings = document.getElementById('diagnostic-analysis-warnings');
        warnings.replaceChildren();
        for (const warning of analysis.analysisWarnings || []) {
            const item = document.createElement('li');
            item.textContent = warning;
            warnings.appendChild(item);
        }
        warnings.classList.toggle('hidden', !warnings.children.length);
        document.getElementById('diagnostic-draft-status').textContent = '';
        this.applyDiagnosticGenerationAvailability();
        this.showDiagnosticSection('diagnostic-confirm-form');
    }

    applyDiagnosticGenerationAvailability() {
        const mode = this.detectedAnalysis?.generationMode || null;
        const warning = document.getElementById(
            'diagnostic-generation-warning'
        );
        const demoButton = document.getElementById('diagnostic-demo-topic');
        const confirmButton = document.getElementById('diagnostic-confirm');
        const unavailable = !mode;

        warning.textContent = unavailable
            ? 'La generación con IA no está disponible y este tema no pertenece al catálogo local. Puedes guardar el borrador, volver o elegir un tema de demostración.'
            : '';
        warning.classList.toggle('hidden', !unavailable);
        demoButton.classList.toggle('hidden', !unavailable);
        confirmButton.disabled = this.diagnosticBusy || unavailable;
    }

    markDiagnosticAnalysisManual(checkTopicCapability) {
        if (!this.detectedAnalysis) return;
        this.detectedAnalysis.analysisMode = 'manual';
        document.getElementById('diagnostic-analysis-origin').textContent =
            this.getAnalysisOriginLabel('manual');
        if (!checkTopicCapability) return;
        clearTimeout(this.diagnosticCapabilityTimer);
        this.diagnosticCapabilityTimer = setTimeout(() => {
            this.refreshDiagnosticCapabilities();
        }, 250);
    }

    async refreshDiagnosticCapabilities() {
        if (!this.detectedAnalysis) return;
        const topic = document.getElementById('diagnostic-confirmed-topic')
            .value.trim();
        if (!topic) {
            this.detectedAnalysis.generationMode = null;
            this.applyDiagnosticGenerationAvailability();
            return;
        }
        try {
            const capabilities = await this.llm.getDiagnosticCapabilities(topic);
            this.detectedAnalysis.generationMode = capabilities.aiGenerationAvailable
                ? 'gemini'
                : (capabilities.localCatalogAvailable ? 'local_curated' : null);
        } catch {
            this.detectedAnalysis.generationMode = null;
        }
        this.applyDiagnosticGenerationAvailability();
    }

    clearDiagnosticError() {
        const error = document.getElementById('diagnostic-error');
        error.textContent = '';
        error.classList.add('hidden');
    }

    showDiagnosticError(message) {
        const error = document.getElementById('diagnostic-error');
        error.textContent = message;
        error.classList.remove('hidden');
    }

    setDiagnosticBusy(busy) {
        this.diagnosticBusy = busy;
        [
            'diagnostic-analyze',
            'diagnostic-save-draft',
            'diagnostic-demo-topic',
            'diagnostic-answer',
            'diagnostic-unknown'
        ].forEach(id => {
            document.getElementById(id).disabled = busy;
        });
        this.applyDiagnosticGenerationAvailability();
    }

    async handleDiagnosticPdfUpload(event) {
        const file = event.target.files?.[0];
        const status = document.getElementById('diagnostic-pdf-status');
        this.currentDiagnosticPdfContext = null;
        this.currentPdfMetadata = null;

        if (!file) {
            status.textContent =
                'Se extraerá texto en el navegador. El archivo completo no se guardará.';
            return;
        }
        if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
            event.target.value = '';
            status.textContent = 'Archivo no válido. Selecciona un PDF.';
            return;
        }
        if (file.size > DIAGNOSTIC_PDF_LIMITS.maxFileSize) {
            event.target.value = '';
            status.textContent = 'El PDF excede el límite de 20 MB.';
            return;
        }

        status.textContent = 'Extrayendo texto del PDF...';
        try {
            const arrayBuffer = await file.arrayBuffer();
            const hash = await this.hashArrayBuffer(arrayBuffer);
            const pdf = await pdfjsLib.getDocument({
                data: arrayBuffer.slice(0)
            }).promise;
            const extractedPages = [];
            const processedPageCount = Math.min(
                pdf.numPages,
                DIAGNOSTIC_PDF_LIMITS.maxPages
            );
            let remainingCharacters = DIAGNOSTIC_PDF_LIMITS.maxTextLength;

            let actualProcessedPageCount = 0;
            for (let pageNumber = 1; pageNumber <= processedPageCount;
                pageNumber += 1) {
                if (remainingCharacters <= 0) break;
                const page = await pdf.getPage(pageNumber);
                actualProcessedPageCount += 1;
                const content = await page.getTextContent();
                const text = this.extractDiagnosticPdfPageText(content.items)
                    .slice(0, Math.min(
                        DIAGNOSTIC_PDF_LIMITS.maxPageLength,
                        remainingCharacters
                    ));
                if (text) extractedPages.push({ pageNumber, text });
                remainingCharacters -= text.length;
            }

            if (!extractedPages.length) {
                status.textContent =
                    'No se encontró texto seleccionable. Usa un PDF que no sea sólo una imagen.';
                return;
            }

            this.currentDiagnosticPdfContext = this.buildDiagnosticPdfContext(
                extractedPages,
                actualProcessedPageCount
            );
            this.currentPdfMetadata = {
                type: 'pdf',
                name: file.name,
                size: file.size,
                hash
            };
            status.textContent =
                `PDF listo: ${actualProcessedPageCount} página(s) procesada(s). Sólo se enviarán el título, los encabezados y fragmentos seleccionados.`;
        } catch (error) {
            console.error('No se pudo extraer el PDF:', error);
            status.textContent = 'No se pudo leer el PDF seleccionado.';
        }
    }

    extractDiagnosticPdfPageText(items) {
        let text = '';
        for (const item of items) {
            const value = String(item?.str || '').trim();
            if (value) text += `${value}${item.hasEOL ? '\n' : ' '}`;
            else if (item?.hasEOL) text += '\n';
        }
        return text
            .replace(/[ \t]+\n/g, '\n')
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    getDiagnosticPdfLines(page) {
        return page.text.split('\n')
            .map(line => line.replace(/\s+/g, ' ').trim())
            .filter(Boolean);
    }

    getDiagnosticPdfLineSignature(line) {
        return line
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+(?:p[aá]gina|page)?\s*\d+(?:\s*\/\s*\d+)?$/i, '')
            .replace(/[^a-zA-Z0-9]+/g, ' ')
            .trim()
            .toLowerCase();
    }

    cleanDiagnosticPdfPages(pages) {
        const marginCounts = new Map();
        for (const page of pages) {
            const lines = this.getDiagnosticPdfLines(page);
            const margins = new Set(
                [...lines.slice(0, 3), ...lines.slice(-3)]
                    .map(line => this.getDiagnosticPdfLineSignature(line))
                    .filter(signature => signature.length >= 4)
            );
            for (const signature of margins) {
                marginCounts.set(signature, (marginCounts.get(signature) || 0) + 1);
            }
        }
        const repeatedThreshold = Math.max(2, Math.ceil(pages.length * 0.2));
        const repeatedMargins = new Set(
            [...marginCounts.entries()]
                .filter(([, count]) => count >= repeatedThreshold)
                .map(([signature]) => signature)
        );

        return pages.map(page => ({
            pageNumber: page.pageNumber,
            text: this.getDiagnosticPdfLines(page)
                .filter(line => !/^(?:(?:p[aá]gina|page)\s*)?\d+(?:\s*\/\s*\d+)?$/i.test(line))
                .filter(line => !repeatedMargins.has(
                    this.getDiagnosticPdfLineSignature(line)
                ))
                .join('\n')
        })).filter(page => page.text);
    }

    isDiagnosticPdfHeading(line) {
        const cleaned = line
            .replace(/^[•·▪◦*-]\s*/, '')
            .replace(/^\d+(?:\.\d+)*[.)]?\s+/, '')
            .trim();
        if (cleaned.length < 3 || cleaned.length > 120 ||
            cleaned.split(/\s+/).length > 13 || /[.!?;:]$/.test(cleaned)) {
            return false;
        }
        if (/^(?:p[aá]gina|page|autor|autora|author|universidad|university)\b/i.test(cleaned)) {
            return false;
        }
        const letters = cleaned.match(/\p{L}/gu) || [];
        if (letters.length < 3) return false;
        const uppercase = cleaned.match(/\p{Lu}/gu) || [];
        return /^\d+(?:\.\d+)*[.)]?\s+/u.test(line) ||
            uppercase.length / letters.length >= 0.55 ||
            (/^[\p{Lu}¿¡]/u.test(cleaned) && cleaned.split(/\s+/).length <= 8);
    }

    extractDiagnosticPdfTitle(pages) {
        const candidates = this.getDiagnosticPdfLines(pages[0] || { text: '' })
            .slice(0, 12)
            .map((line, index) => ({
                line: line.replace(/^(?:t[ií]tulo|title)\s*[:\-]\s*/i, ''),
                index,
                words: line.split(/\s+/).length
            }))
            .filter(item => item.line.length >= 4 && item.line.length <= 160)
            .filter(item => !/@|https?:\/\/|www\.|\b(?:19|20)\d{2}\b/i.test(item.line))
            .filter(item => !/\b(?:universidad|university|facultad|faculty|instituto|institute)\b/i.test(item.line))
            .filter(item => !/^(?:índice|indice|contenido|contenidos|table of contents)$/i.test(item.line))
            .map(item => ({
                ...item,
                score: 80 - item.index * 7 +
                    (item.words >= 2 ? 10 : 0) -
                    (/[.!?]$/.test(item.line) ? 12 : 0) -
                    (item.words > 14 ? 25 : 0)
            }))
            .sort((left, right) => right.score - left.score);
        return candidates[0]?.line || null;
    }

    extractDiagnosticPdfHeadings(pages, documentTitle) {
        const seen = new Set();
        const titleSignature = this.getDiagnosticPdfLineSignature(
            documentTitle || ''
        );
        const headings = [];
        for (const page of pages) {
            for (const line of this.getDiagnosticPdfLines(page)) {
                if (!this.isDiagnosticPdfHeading(line)) continue;
                const title = line
                    .replace(/^[•·▪◦*-]\s*/, '')
                    .replace(/^\d+(?:\.\d+)*[.)]?\s+/, '')
                    .trim();
                const signature = this.getDiagnosticPdfLineSignature(title);
                if (!signature || signature === titleSignature || seen.has(signature)) {
                    continue;
                }
                seen.add(signature);
                headings.push({ page: page.pageNumber, title });
                if (headings.length === DIAGNOSTIC_PDF_LIMITS.maxHeadings) {
                    return headings;
                }
            }
        }
        return headings;
    }

    buildDiagnosticPdfFragments(pages, headings) {
        const fragments = [];
        const usedPages = new Set();
        for (const heading of headings) {
            if (fragments.length === DIAGNOSTIC_PDF_LIMITS.maxFragments) break;
            const page = pages.find(item => item.pageNumber === heading.page);
            if (!page) continue;
            const lines = this.getDiagnosticPdfLines(page);
            const headingSignature = this.getDiagnosticPdfLineSignature(heading.title);
            const start = lines.findIndex(line =>
                this.getDiagnosticPdfLineSignature(line).includes(headingSignature)
            );
            const selectedLines = [];
            for (const line of lines.slice(Math.max(0, start))) {
                if (selectedLines.length && this.isDiagnosticPdfHeading(line)) break;
                selectedLines.push(line);
            }
            const excerpt = selectedLines.join(' ')
                .slice(0, DIAGNOSTIC_PDF_LIMITS.maxFragmentLength)
                .trim();
            if (!excerpt) continue;
            fragments.push({
                page: page.pageNumber,
                heading: heading.title,
                excerpt
            });
            usedPages.add(page.pageNumber);
        }
        for (const page of pages) {
            if (fragments.length === DIAGNOSTIC_PDF_LIMITS.maxFragments) break;
            if (usedPages.has(page.pageNumber)) continue;
            const excerpt = page.text.replace(/\s+/g, ' ')
                .slice(0, DIAGNOSTIC_PDF_LIMITS.maxFragmentLength)
                .trim();
            if (excerpt) {
                fragments.push({ page: page.pageNumber, heading: null, excerpt });
            }
        }
        return fragments;
    }

    buildDiagnosticPdfContext(pages, pageCount) {
        const cleanedPages = this.cleanDiagnosticPdfPages(pages);
        const documentTitle = this.extractDiagnosticPdfTitle(cleanedPages);
        const headings = this.extractDiagnosticPdfHeadings(
            cleanedPages,
            documentTitle
        );
        return {
            documentTitle,
            headings,
            fragments: this.buildDiagnosticPdfFragments(cleanedPages, headings),
            pageCount
        };
    }

    async hashArrayBuffer(arrayBuffer) {
        if (!crypto?.subtle) return null;
        const digest = await crypto.subtle.digest('SHA-256', arrayBuffer.slice(0));
        return [...new Uint8Array(digest)]
            .map(byte => byte.toString(16).padStart(2, '0'))
            .join('');
    }

    async handleDiagnosticAnalyze(event) {
        event.preventDefault();
        if (this.diagnosticBusy) return;
        const topic = document.getElementById('diagnostic-topic').value.trim();
        await this.runDiagnosticAnalysis(topic);
    }

    async runDiagnosticAnalysis(topic) {
        if (!topic && !this.currentDiagnosticPdfContext) {
            this.showDiagnosticError('Escribe un tema o adjunta un PDF con texto.');
            return;
        }

        this.clearDiagnosticError();
        this.setDiagnosticBusy(true);
        try {
            this.detectedAnalysis = await this.llm.analyzeDiagnostic({
                topic,
                ...(this.currentDiagnosticPdfContext
                    ? { pdfContext: this.currentDiagnosticPdfContext }
                    : {})
            });
            this.renderDiagnosticConfirmation();
            await this.saveDiagnosticDraft({ silent: true, manageBusy: false });
            document.getElementById('diagnostic-confirmed-topic').focus();
        } catch (error) {
            this.showDiagnosticError(error.message);
        } finally {
            this.setDiagnosticBusy(false);
        }
    }

    getDiagnosticDraftSubtopics() {
        const seen = new Set();
        return document.getElementById('diagnostic-subtopics').value
            .split('\n')
            .map(value => value.trim())
            .filter(name => {
                const signature = name.toLocaleLowerCase('es');
                if (!name || seen.has(signature)) return false;
                seen.add(signature);
                return true;
            })
            .slice(0, 4)
            .map(name => ({ name }));
    }

    syncDiagnosticAnalysisFromForm() {
        if (!this.detectedAnalysis) return;
        this.detectedAnalysis.topic = document
            .getElementById('diagnostic-confirmed-topic').value.trim();
        this.detectedAnalysis.subtopics = this.getDiagnosticDraftSubtopics();
    }

    buildDiagnosticDraft() {
        this.syncDiagnosticAnalysisFromForm();
        const analysis = this.detectedAnalysis || {};
        return {
            documentTitle: analysis.documentTitle || null,
            topic: analysis.topic || '',
            subtopics: analysis.subtopics || [],
            analysisMode: analysis.analysisMode || 'manual',
            generationMode: analysis.generationMode || null,
            analysisWarnings: analysis.analysisWarnings || [],
            sourceContext: (analysis.sourceContext || []).slice(0, 6),
            documentStructure: {
                pageCount: analysis.documentStructure?.pageCount || 0,
                estimatedLanguage:
                    analysis.documentStructure?.estimatedLanguage || 'unknown',
                indexEntries:
                    (analysis.documentStructure?.indexEntries || []).slice(0, 16),
                headings:
                    (analysis.documentStructure?.headings || []).slice(0, 16)
            }
        };
    }

    async ensureDiagnosticDraftSession() {
        const draft = this.buildDiagnosticDraft();
        if (this.sessionRestorePromise) {
            await this.sessionRestorePromise;
        }
        const topic = draft.topic;
        if (!topic) throw new Error('Confirma el tema antes de guardar.');

        const sourceMetadata = this.currentPdfMetadata || { type: 'text' };
        let session = this.currentSession;
        if (this.preparingNewTopic || !session ||
            session.status !== 'diagnostic_pending') {
            session = await this.llm.createSession({
                studentId: STUDENT_ID,
                topic,
                source: sourceMetadata
            });
            this.preparingNewTopic = false;
        } else if (session.topic !== topic ||
            JSON.stringify(session.source) !== JSON.stringify(sourceMetadata)) {
            session = await this.llm.updateSession(session.id, {
                topic,
                source: sourceMetadata
            });
        }

        const stage = session.stages?.find(item => item.id === 'diagnostic');
        session = await this.llm.updateSession(session.id, {
            stage: {
                id: 'diagnostic',
                status: 'available',
                progress: {
                    ...(stage?.progress || {}),
                    analysisDraft: draft
                }
            }
        });
        this.setCurrentSession(session);
        return session;
    }

    async saveDiagnosticDraft({ silent = false, manageBusy = true } = {}) {
        if (!this.detectedAnalysis) return null;
        if (manageBusy) this.setDiagnosticBusy(true);
        try {
            const session = await this.ensureDiagnosticDraftSession();
            if (!silent) {
                document.getElementById('diagnostic-draft-status').textContent =
                    'Borrador guardado.';
            }
            return session;
        } catch (error) {
            if (!silent) this.showDiagnosticError(error.message);
            return null;
        } finally {
            if (manageBusy) this.setDiagnosticBusy(false);
        }
    }

    async chooseDiagnosticDemoTopic() {
        this.currentDiagnosticPdfContext = null;
        this.currentPdfMetadata = null;
        document.getElementById('diagnostic-pdf').value = '';
        document.getElementById('diagnostic-pdf-status').textContent =
            'Tema local de demostración seleccionado; el PDF anterior no se usará para generar preguntas.';
        document.getElementById('diagnostic-topic').value = 'Derivadas';
        await this.runDiagnosticAnalysis('Derivadas');
    }

    getConfirmedSubtopics() {
        const names = document.getElementById('diagnostic-subtopics').value
            .split('\n')
            .map(value => value.trim())
            .filter(Boolean);
        const uniqueNames = [...new Set(names)];
        if (uniqueNames.length < 2 || uniqueNames.length > 4) {
            throw new Error('Confirma entre dos y cuatro subtemas, uno por línea.');
        }
        return uniqueNames.map(name => ({ name }));
    }

    async handleDiagnosticConfirm(event) {
        event.preventDefault();
        if (this.diagnosticBusy) return;

        const topic = document.getElementById('diagnostic-confirmed-topic')
            .value.trim();
        if (!topic) {
            this.showDiagnosticError('Confirma el tema antes de continuar.');
            return;
        }

        let subtopics;
        try {
            subtopics = this.getConfirmedSubtopics();
        } catch (error) {
            this.showDiagnosticError(error.message);
            return;
        }

        this.syncDiagnosticAnalysisFromForm();
        await this.refreshDiagnosticCapabilities();
        if (!this.detectedAnalysis?.generationMode) {
            this.applyDiagnosticGenerationAvailability();
            document.getElementById('diagnostic-generation-warning').focus?.();
            return;
        }

        this.clearDiagnosticError();
        this.setDiagnosticBusy(true);
        try {
            let session = await this.ensureDiagnosticDraftSession();
            session = await this.llm.startDiagnostic(session.id, {
                subtopics,
                sourceContext: this.detectedAnalysis.sourceContext || []
            });
            this.detectedAnalysis = null;
            this.setCurrentSession(session);
            this.renderDiagnosticQuestion();
            this.focusDialogContent('diagnostic');
        } catch (error) {
            if (error.status === 422 && this.detectedAnalysis) {
                this.detectedAnalysis.generationMode = null;
                this.applyDiagnosticGenerationAvailability();
            }
            this.showDiagnosticError(error.message);
        } finally {
            this.setDiagnosticBusy(false);
        }
    }

    getCurrentDiagnosticQuestion() {
        return this.currentSession?.diagnostic?.questions
            ?.find(question => !question.answer) || null;
    }

    renderDiagnosticQuestion() {
        const question = this.getCurrentDiagnosticQuestion();
        if (!question) {
            if (this.getStage('diagnostic').status === 'completed') {
                this.renderDiagnosticSummary();
            }
            return;
        }

        this.showDiagnosticSection('diagnostic-question-form');
        const answered = this.currentSession.diagnostic.questions
            .filter(item => item.answer).length;
        document.getElementById('diagnostic-question-progress').textContent =
            `Pregunta ${answered + 1} de 4`;
        document.getElementById('diagnostic-question-source').textContent =
            this.getGenerationLabel(this.currentSession.diagnostic.generationMode);
        document.getElementById('diagnostic-question-subtopic').textContent =
            `Subtema: ${question.subtopicName}`;
        document.getElementById('diagnostic-question-text').textContent =
            question.text;

        const options = document.getElementById('diagnostic-options');
        options.replaceChildren();
        question.options.forEach((option, index) => {
            const label = document.createElement('label');
            label.className = 'diagnostic-option';

            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'diagnostic-option';
            input.value = String(index);

            const text = document.createElement('span');
            text.textContent = option;
            label.append(input, text);
            options.appendChild(label);
        });
    }

    async handleDiagnosticAnswer(event, unknown) {
        event.preventDefault();
        if (this.diagnosticBusy) return;

        const question = this.getCurrentDiagnosticQuestion();
        if (!question) return;

        const selected = document.querySelector(
            'input[name="diagnostic-option"]:checked'
        );
        if (!unknown && !selected) {
            this.showDiagnosticError('Selecciona una respuesta o usa “No lo sé”.');
            return;
        }

        this.clearDiagnosticError();
        this.setDiagnosticBusy(true);
        try {
            const session = await this.llm.answerDiagnostic(
                this.currentSession.id,
                {
                    questionId: question.id,
                    selectedIndex: unknown ? null : Number(selected.value),
                    unknown
                }
            );
            this.setCurrentSession(session);
            this.renderDiagnosticWorkflow();
            this.focusDialogContent('diagnostic');
        } catch (error) {
            this.showDiagnosticError(error.message);
        } finally {
            this.setDiagnosticBusy(false);
        }
    }

    getGenerationLabel(mode) {
        if (mode === 'gemini') return 'Preguntas generadas con IA';
        if (mode === 'local_curated') return 'Modo local de demostración';
        return '';
    }

    renderDiagnosticSummary() {
        this.showDiagnosticSection('diagnostic-summary');
        const diagnostic = this.currentSession?.diagnostic;
        const profile = diagnostic?.profile || {
            strengths: [],
            weaknesses: [],
            masteryBySubtopic: []
        };
        const questions = diagnostic?.questions || [];
        const correctAnswers = questions.filter(
            question => question.answer?.isCorrect
        ).length;

        document.getElementById('diagnostic-score').textContent =
            `Estimación inicial: ${correctAnswers} de 4 respuestas correctas.`;
        document.getElementById('diagnostic-summary-source').textContent =
            this.getGenerationLabel(diagnostic?.generationMode);
        this.renderTextList(
            'diagnostic-strengths',
            profile.strengths,
            'No se registraron respuestas correctas en esta muestra.'
        );

        const noGaps = document.getElementById('diagnostic-no-gaps');
        if (profile.weaknesses.length) {
            this.renderTextList('diagnostic-weaknesses', profile.weaknesses, null);
            noGaps.textContent = '';
            noGaps.classList.add('hidden');
        } else {
            this.renderTextList('diagnostic-weaknesses', [], null);
            noGaps.textContent =
                'No se detectaron brechas en esta muestra. Refuerza se orientará a consolidar y profundizar los conceptos.';
            noGaps.classList.remove('hidden');
        }

        const evidenceItems = profile.masteryBySubtopic.map(item => {
            const related = questions.filter(
                question => question.subtopicConceptId === item.conceptId
            );
            const correct = related.filter(
                question => question.answer?.isCorrect
            ).length;
            const label = correct === related.length && related.length
                ? 'evidencia inicial favorable'
                : 'evidencia inicial por reforzar';
            return `${item.name}: ${correct} de ${related.length} respuesta(s) correcta(s) · ${label}`;
        });
        this.renderTextList(
            'diagnostic-mastery',
            evidenceItems,
            'No hay evidencia inicial registrada.'
        );
    }

    renderTextList(elementId, values, emptyText) {
        const list = document.getElementById(elementId);
        list.replaceChildren();
        const items = values.length
            ? values
            : (emptyText ? [emptyText] : []);
        items.forEach(value => {
            const item = document.createElement('li');
            item.textContent = value;
            list.appendChild(item);
        });
    }

    setView(view, options = {}) {
        this.currentView = view;
        const isLine = view === "line";

        document.getElementById("btn-view-line").classList.toggle("active", isLine);
        document.getElementById("btn-view-line").setAttribute("aria-pressed", String(isLine));
        document.getElementById("btn-view-spiral").classList.toggle("active", !isLine);
        document.getElementById("btn-view-spiral").setAttribute("aria-pressed", String(!isLine));

        this.constellation.setView(view);
        this.applyVisibilityFilters();

        if (!options.skipCamera) this.resetCamera();
    }

    resetCamera() {
        this.constellation.resetCamera();
    }

    clearDiagnosticDraft() {
        this.detectedAnalysis = null;
        this.currentPdfText = '';
        this.currentDiagnosticPdfContext = null;
        this.currentPdfMetadata = null;
        this.diagnosticBusy = false;

        document.getElementById('diagnostic-source-form').reset();
        document.getElementById('diagnostic-confirm-form').reset();
        document.getElementById('diagnostic-question-form').reset();
        document.getElementById('diagnostic-pdf').value = '';
        document.getElementById('diagnostic-pdf-status').textContent =
            'Se extraerá texto en el navegador. El archivo completo no se guardará.';
        document.getElementById('diagnostic-subtopics-help').textContent =
            'Escribe un subtema por línea. Confirma entre dos y cuatro.';
        document.getElementById('diagnostic-draft-status').textContent = '';
        document.getElementById('diagnostic-analysis-warnings').replaceChildren();
        document.getElementById('diagnostic-generation-warning').textContent = '';
        document.getElementById('diagnostic-demo-topic').classList.add('hidden');
        this.clearDiagnosticError();
    }

    async resetActiveRoute() {
        if (!this.currentSession?.id) {
            this.prepareNewTopic();
            return;
        }
        if (!confirm('¿Reiniciar únicamente el progreso de esta ruta?')) return;

        try {
            const session = await this.llm.resetSessionProgress(
                this.currentSession.id
            );
            this.clearDiagnosticDraft();
            this.preparingNewTopic = false;
            this.setCurrentSession(session);
            const node = this.constellation.findNodeById('diagnostic');
            const trigger = document.getElementById('btn-route-reset');
            if (node) this.selectNode(node, trigger);
            this.showDiagnosticSection('diagnostic-source-form');
        } catch (error) {
            this.showDiagnosticError(error.message);
        }
    }

    prepareNewTopic() {
        this.clearDiagnosticDraft();
        this.preparingNewTopic = true;
        this.applySessionState();
        const node = this.constellation.findNodeById('diagnostic');
        const trigger = document.getElementById('btn-new-topic');
        if (node) this.selectNode(node, trigger);
        this.showDiagnosticSection('diagnostic-source-form');
    }

    applyVisibilityFilters() {
        const category = document.getElementById("filter-category").value;
        const query = document.getElementById("search-node").value.trim().toLowerCase();

        this.constellation.setNodeVisibility(data => {
            const categoryMatch = category === "all" || data.categoria === category;
            const queryMatch = !query ||
                data.nombre.toLowerCase().includes(query) ||
                data.categoria.toLowerCase().includes(query) ||
                data.resumen.toLowerCase().includes(query) ||
                String(data.orden).includes(query);
            return categoryMatch && queryMatch;
        });
    }

    markNodeCompleted(nodeId, { source = 'manual', correct = true } = {}) {
        this.progress.completed[nodeId] = true;
        if (nodeId === 'diagnostico-inicial') {
            this.progress.diagnosticLevel = correct ? 'base identificada' : 'requiere refuerzo';
        }
        if (source === 'quiz') {
            this.progress.quizScores[nodeId] = correct ? 20 : 5;
        }
        this.saveProgress();
        this.updateAllNodeStates();
        this.updateProgressUI();

        if (this.selectedNode?.userData?.id === nodeId) {
            const stateEl = document.getElementById('node-progress-state');
            if (stateEl) stateEl.textContent = 'Nodo completado';
        }
    }

    resetProgress() {
        const ok = confirm('¿Borrar el progreso local guardado en este navegador?');
        if (!ok) return;

        this.progress = {
            learningGoal: '',
            priorKnowledge: '',
            diagnosticNote: '',
            completed: {},
            quizScores: {},
            quizHistory: [],
            strengths: [],
            weaknesses: [],
            diagnosticLevel: 'pendiente',
            sharedCount: 0,
            lastUpdated: null
        };

        this.saveProgress();
        this.updateAllNodeStates();
        this.updateProgressUI();
        this.deselectNode();
    }

    getSubjectKey() {
        const goal = `${this.progress.learningGoal || ''} ${this.progress.priorKnowledge || ''}`.toLowerCase();
        if (goal.includes('deriv')) return 'derivadas';
        return null;
    }

    getContextualQuizForNode(data) {
        const subjectKey = this.getSubjectKey();

        if (subjectKey && SUBJECT_QUIZZES[subjectKey]?.[data.id]) {
            return SUBJECT_QUIZZES[subjectKey][data.id];
        }

        return data.quiz;
    }


    showQuizForNode(data) {
        const panel = document.getElementById('quiz-panel');
        const quiz = this.getContextualQuizForNode(data);

        panel.classList.remove('hidden');
        panel.innerHTML = '';

        const title = document.createElement('h4');
        title.textContent = this.getSubjectKey()
            ? `Mini quiz sobre ${this.progress.learningGoal}`
            : 'Mini quiz local';

        const question = document.createElement('p');
        question.textContent = quiz.question;

        panel.append(title, question);

        const list = document.createElement('div');
        list.className = 'quiz-options';

        quiz.options.forEach((option, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = option;
            btn.addEventListener('click', () => this.answerQuiz(data, quiz, index, panel));
            list.appendChild(btn);
        });

        panel.appendChild(list);
    }

    answerQuiz(data, quiz, selectedIndex, panel) {
        const correct = selectedIndex === quiz.correctIndex;

        const feedback = document.createElement('p');
        feedback.className = correct ? 'quiz-feedback ok' : 'quiz-feedback bad';
        feedback.textContent = correct ? quiz.success : quiz.error;

        panel.querySelectorAll('button').forEach(btn => {
        btn.disabled = true;
        });

        panel.appendChild(feedback);

        this.progress.quizHistory.push({
            nodeId: data.id,
            nodeName: data.nombre,
            learningGoal: this.progress.learningGoal || '',
            question: quiz.question,
            correct,
            selectedAnswer: quiz.options[selectedIndex],
            timestamp: new Date().toISOString()
        });

        if (correct) {
            this.progress.strengths.push(`Avance correcto en ${data.nombre}`);
        } else {
            this.progress.weaknesses.push(`Debe reforzar ${data.nombre}`);
        }

        this.progress.strengths = [...new Set(this.progress.strengths)].slice(-5);
        this.progress.weaknesses = [...new Set(this.progress.weaknesses)].slice(-5);

        this.markNodeCompleted(data.id, { source: 'quiz', correct });
    }

    shareProgress(data) {
        const completed = this.getCompletedCount();
        const percent = this.getProgressPercent();
        const score = this.getScore();
        const message = `Estoy usando Aprende Fácil. Avance: ${percent}% (${completed}/${MAIN_FLOW_NODE_IDS.length} nodos). Puntaje: ${score}. Último nodo revisado: ${data.nombre}. ¿Te animas a resolver este reto también?`;
        const output = document.getElementById('share-output');
        output.classList.remove('hidden');
        output.value = message;
        output.select();
        this.progress.sharedCount += 1;
        this.saveProgress();
        this.updateProgressUI();

        if (navigator.clipboard) {
            navigator.clipboard.writeText(message).catch(() => null);
        }
    }

    isNextSuggestedNode(nodeId) {
        const next = MAIN_FLOW_NODE_IDS.find(id => !this.progress.completed[id]);
        return nodeId === next;
    }

    getCompletedCount() {
        return MAIN_FLOW_NODE_IDS.filter(id => this.progress.completed[id]).length;
    }

    getProgressPercent() {
        return Math.round((this.getCompletedCount() / MAIN_FLOW_NODE_IDS.length) * 100);
    }

    getScore() {
        return Object.values(this.progress.quizScores).reduce((sum, value) => sum + Number(value || 0), 0);
    }

    getBadge() {
        const completed = this.getCompletedCount();
        const score = this.getScore();
        if (completed >= 6) return 'Ruta completa';
        if (completed >= 4 || score >= 60) return 'Practicante constante';
        if (completed >= 2 || score >= 20) return 'Aprendiz en ruta';
        return 'Explorador inicial';
    }

    updateProgressUI() {
        const percent = this.getProgressPercent();
        const completed = this.getCompletedCount();
        const score = this.getScore();
        document.getElementById('progress-fill').style.width = `${percent}%`;
        document.getElementById('progress-text').textContent = `${percent}% completado · ${completed}/${MAIN_FLOW_NODE_IDS.length} nodos · ${score} pts`;
        document.getElementById('badge-text').textContent = `Insignia: ${this.getBadge()}`;
        
        const goal = this.progress.learningGoal
            ? ` · Tema: ${this.progress.learningGoal}`
            : '';

        const prior = this.progress.priorKnowledge
            ? ' · Base previa registrada'
            : '';

        document.getElementById('diagnostic-text').textContent =
            `Diagnóstico: ${this.progress.diagnosticLevel}${goal}${prior} · Compartidos: ${this.progress.sharedCount}`;
    }

    updateAllNodeStates() {
        if (!this.constellation) return;
        this.constellation.forEachNode(node => {
            if (node.userData.flowNode) this.updateNodeStateVisual(node);
        });
    }

    updateNodeStateVisual(node) {
        const stage = this.getStage(node.userData.id);
        this.constellation.updateNodeStateVisual(node, {
            completed: stage.status === 'completed',
            current: stage.status === 'available' || stage.status === 'in_progress'
        });
    }

    inferTutorNodeId() {
        if (['diagnostic', 'reinforcement', 'assessment']
            .includes(this.selectedDialogData?.id)) {
            return this.selectedDialogData.id;
        }
        const status = this.currentSession?.status || '';
        if (status.startsWith('diagnostic')) return 'diagnostic';
        if (status.startsWith('reinforcement')) return 'reinforcement';
        if (status.startsWith('assessment') ||
            ['support_recommended', 'paused', 'completed'].includes(status)) {
            return 'assessment';
        }
        return 'diagnostic';
    }

    captureTutorContext() {
        const activeNodeId = this.inferTutorNodeId();
        const nodeNames = {
            diagnostic: 'Diagnostica',
            reinforcement: 'Refuerza',
            assessment: 'Demuestra'
        };
        let visibleRegion = null;
        if (document.getElementById('node-dialog').open) {
            visibleRegion = activeNodeId === 'diagnostic'
                ? document.getElementById('diagnostic-workflow')
                : document.getElementById('stage-placeholder');
        }
        const visibleContent = visibleRegion &&
            !visibleRegion.classList.contains('hidden')
            ? visibleRegion.innerText.replace(/\s+/g, ' ').trim().slice(0, 4000)
            : '';

        return {
            activeNodeId,
            activeNodeName: nodeNames[activeNodeId],
            topic: this.currentSession?.topic || 'Tema aún no definido',
            visibleContent
        };
    }

    openTutor(trigger) {
        const context = this.captureTutorContext();
        const previousContext = this.uiStore.getState().tutor.context;
        if (!context.visibleContent &&
            previousContext?.activeNodeId === context.activeNodeId) {
            context.visibleContent = previousContext.visibleContent || '';
        }
        this.tutorDialogTrigger = trigger?.id === 'dialog-tutor'
            ? document.getElementById('btn-tutor')
            : trigger;
        this.uiStore.dispatch({
            type: 'tutor/set-context',
            context
        });
        const tutorState = this.uiStore.getState().tutor;
        if (!tutorState.messages.length) {
            this.addTutorMessage(
                'assistant',
                'Hola. Puedo ayudarte a comprender el tema y el contenido visible. Durante Demuestra sólo aclararé instrucciones o vocabulario general.'
            );
        }

        const nodeDialog = document.getElementById('node-dialog');
        if (nodeDialog.open) nodeDialog.close();
        const tutorDialog = document.getElementById('tutor-dialog');
        if (!tutorDialog.open) tutorDialog.showModal();
        this.syncTutorUi(this.uiStore.getState().tutor, {
            type: 'tutor/opened'
        });
        requestAnimationFrame(() => {
            document.getElementById('tutor-input').focus();
        });
    }

    syncTutorUi(tutorState, action) {
        const context = tutorState.context;
        const contextElement = document.getElementById('tutor-context');
        if (contextElement) {
            contextElement.textContent = context
                ? `Tema: ${context.topic} · Etapa: ${context.activeNodeName}`
                : 'No hay una sesión activa.';
        }
        if (action.type === 'tutor/add-message' ||
            action.type === 'tutor/reset' ||
            action.type === 'tutor/opened') {
            this.renderTutorMessages(tutorState.messages);
        }

        const input = document.getElementById('tutor-input');
        const send = document.getElementById('tutor-send');
        const read = document.getElementById('tutor-read');
        const stopRead = document.getElementById('tutor-stop-read');
        const dictate = document.getElementById('tutor-dictate');
        const stopDictate = document.getElementById('tutor-stop-dictate');
        if (input) input.disabled = tutorState.pending;
        if (send) send.disabled = tutorState.pending || !this.currentSession?.id;
        if (read) read.disabled = tutorState.speaking;
        if (stopRead) stopRead.disabled = !tutorState.speaking;
        if (dictate) dictate.disabled = tutorState.listening;
        if (stopDictate) stopDictate.disabled = !tutorState.listening;
        const status = document.getElementById('tutor-live-status');
        if (status) status.textContent = tutorState.status;
    }

    renderTutorMessages(messages) {
        const container = document.getElementById('tutor-messages');
        if (!container) return;
        container.replaceChildren();
        for (const message of messages) {
            const item = document.createElement('div');
            item.className = `tutor-message is-${message.role}`;
            item.textContent = message.text;
            container.appendChild(item);
        }
        container.scrollTop = container.scrollHeight;
    }

    addTutorMessage(role, text) {
        this.uiStore.dispatch({
            type: 'tutor/add-message',
            message: {
                id: this.createRequestId(),
                role,
                text: String(text || '').trim()
            }
        });
    }

    getTutorHistory() {
        return this.uiStore.getState().tutor.messages
            .filter(message => ['user', 'assistant'].includes(message.role))
            .slice(-12)
            .map(message => ({
                role: message.role === 'assistant' ? 'model' : 'user',
                text: message.text
            }));
    }

    async sendTutorMessage(event) {
        event.preventDefault();
        const input = document.getElementById('tutor-input');
        const message = input.value.trim();
        const tutorState = this.uiStore.getState().tutor;
        if (!message || tutorState.pending) return;
        if (!this.currentSession?.id) {
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Define o recupera una sesión antes de consultar al Tutor.'
            });
            return;
        }

        const history = this.getTutorHistory();
        this.addTutorMessage('user', message);
        input.value = '';
        this.uiStore.dispatch({ type: 'tutor/request-started' });
        try {
            const context = tutorState.context || this.captureTutorContext();
            const result = await this.llm.askTutor(this.currentSession.id, {
                message,
                activeNodeId: context.activeNodeId,
                visibleContent: context.visibleContent,
                history
            });
            this.addTutorMessage('assistant', result.text);
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: result.mode === 'local'
                    ? 'El servicio de IA no está disponible; se mostró orientación local.'
                    : result.restricted
                        ? 'Modo Demuestra: sólo aclaraciones generales.'
                        : 'Respuesta del Tutor disponible.'
            });
        } catch (error) {
            this.addTutorMessage(
                'system',
                `No se pudo consultar al Tutor: ${error.message}`
            );
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'La solicitud del Tutor finalizó con un error.'
            });
        } finally {
            this.uiStore.dispatch({ type: 'tutor/request-finished' });
            input.focus();
        }
    }

    getTutorReadableContent() {
        const tutorState = this.uiStore.getState().tutor;
        const lastAssistantMessage = [...tutorState.messages]
            .reverse()
            .find(message =>
                message.role === 'assistant' &&
                typeof message.text === 'string' &&
                message.text.trim()
            );

        if (lastAssistantMessage) {
            return lastAssistantMessage.text.trim();
        }

        return tutorState.context?.visibleContent?.trim() || '';
    }

    readTutorContent() {
        const text = this.getTutorReadableContent();
        if (!text) {
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'No hay contenido disponible para leer.'
            });
            return;
        }
        if (this.currentTtsProvider === 'elevenlabs') {
            this.speakTutorWithRemoteProvider(text);
            return;
        }
        this.speakTutorWithBrowser(text);
    }

    speakTutorWithBrowser(text, reason = '') {
        if (!('speechSynthesis' in window)) {
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Este navegador no soporta lectura local.'
            });
            return;
        }
        const cleanText = String(text || '')
            .replace(/[*_#>`]/g, '')
            .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 1800);
        if (!cleanText) return;

        this.stopSpeech();
        const profile = this.getVoiceProfileConfig();
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = 'es-PE';
        utterance.rate = profile.rate;
        utterance.pitch = profile.pitch;
        const voices = window.speechSynthesis.getVoices();
        const spanishVoice = voices.find(voice =>
            voice.lang.startsWith('es') &&
            /google|microsoft|natural|neural|online|español|spanish|premium/i
                .test(voice.name)
        ) || voices.find(voice => voice.lang.startsWith('es'));
        if (spanishVoice) {
            utterance.voice = spanishVoice;
            utterance.lang = spanishVoice.lang;
        }
        utterance.onstart = () => {
            this.uiStore.dispatch({
                type: 'tutor/set-speaking',
                speaking: true
            });
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: reason || 'Leyendo contenido con la voz del navegador.'
            });
        };
        utterance.onend = () => {
            this.uiStore.dispatch({
                type: 'tutor/set-speaking',
                speaking: false
            });
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Lectura finalizada.'
            });
        };
        utterance.onerror = event => {
            this.uiStore.dispatch({
                type: 'tutor/set-speaking',
                speaking: false
            });
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: `No se pudo leer el contenido: ${event.error || 'error del navegador'}.`
            });
        };
        this.uiStore.dispatch({
            type: 'tutor/set-speaking',
            speaking: true
        });
        this.uiStore.dispatch({
            type: 'tutor/set-status',
            status: 'Preparando lectura con la voz del navegador.'
        });
        window.speechSynthesis.speak(utterance);
    }

    async speakTutorWithRemoteProvider(text) {
        const cleanText = String(text || '')
            .replace(/[*_#>`]/g, '')
            .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 1800);
        if (!cleanText) return;

        this.stopSpeech();
        const controller = new AbortController();
        this.ttsAbortController = controller;
        this.uiStore.dispatch({
            type: 'tutor/set-status',
            status: 'Preparando lectura mediante el backend.'
        });
        try {
            const response = await fetch(`${API_BASE_URL}/tts`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    provider: 'elevenlabs',
                    text: cleanText,
                    voiceProfileCode: this.currentVoiceProfile
                }),
                signal: controller.signal
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || !payload.ok || !payload.audioUrl) {
                throw new Error(payload.error || 'Proveedor remoto no disponible.');
            }
            const backendBaseUrl = API_BASE_URL.replace(/\/api\/?$/, '');
            const audio = new Audio(
                new URL(payload.audioUrl, `${backendBaseUrl}/`).href
            );
            this.currentAudio = audio;
            audio.onplay = () => {
                this.uiStore.dispatch({
                    type: 'tutor/set-speaking',
                    speaking: true
                });
                this.uiStore.dispatch({
                    type: 'tutor/set-status',
                    status: 'Leyendo contenido.'
                });
            };
            audio.onended = () => {
                this.currentAudio = null;
                this.uiStore.dispatch({
                    type: 'tutor/set-speaking',
                    speaking: false
                });
                this.uiStore.dispatch({
                    type: 'tutor/set-status',
                    status: 'Lectura finalizada.'
                });
            };
            await audio.play();
        } catch (error) {
            if (error.name !== 'AbortError') {
                this.speakTutorWithBrowser(
                    cleanText,
                    'El proveedor remoto no está disponible. Usando lectura local.'
                );
            }
        } finally {
            if (this.ttsAbortController === controller) {
                this.ttsAbortController = null;
            }
        }
    }

    stopTutorReading() {
        const wasSpeaking = this.uiStore.getState().tutor.speaking ||
            Boolean(this.currentAudio) || Boolean(this.ttsAbortController);
        this.stopSpeech();
        this.uiStore.dispatch({
            type: 'tutor/set-speaking',
            speaking: false
        });
        if (wasSpeaking) {
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Lectura detenida.'
            });
        }
    }

    startTutorDictation() {
        if (this.uiStore.getState().tutor.listening) return;
        const SpeechRecognition = window.SpeechRecognition ||
            window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Este navegador no soporta dictado mediante Web Speech API.'
            });
            return;
        }

        const recognition = new SpeechRecognition();
        this.speechRecognition = recognition;
        recognition.lang = 'es-PE';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognition.onstart = () => {
            this.uiStore.dispatch({
                type: 'tutor/set-listening',
                listening: true
            });
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Dictado activo. Habla ahora.'
            });
        };
        recognition.onresult = event => {
            const transcript = event.results[0][0].transcript;
            const input = document.getElementById('tutor-input');
            input.value = transcript;
            input.focus();
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Texto dictado. Revísalo antes de enviarlo.'
            });
        };
        recognition.onerror = event => {
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: `El dictado no pudo continuar: ${event.error}.`
            });
        };
        recognition.onend = () => {
            if (this.speechRecognition === recognition) {
                this.speechRecognition = null;
            }
            this.uiStore.dispatch({
                type: 'tutor/set-listening',
                listening: false
            });
        };
        recognition.start();
    }

    stopTutorDictation() {
        const wasListening = this.uiStore.getState().tutor.listening;
        if (this.speechRecognition) {
            this.speechRecognition.stop();
            this.speechRecognition = null;
        }
        this.uiStore.dispatch({
            type: 'tutor/set-listening',
            listening: false
        });
        if (wasListening) {
            this.uiStore.dispatch({
                type: 'tutor/set-status',
                status: 'Dictado detenido.'
            });
        }
    }

    openChat(agentData) {
        this.currentAgent = agentData;
        this.lastAgentResponse = '';
        if (this.llm) this.llm.clearHistory();

        const chatPanel = document.getElementById('chat-panel');
        const avatar = document.getElementById('chat-avatar');
        const name = document.getElementById('chat-name');
        const status = document.getElementById('chat-status');
        const messages = document.getElementById('chat-messages');
        const input = document.getElementById('chat-input');
        const temperatureSelect = document.getElementById('temperature-select');

        avatar.src = agentData.avatar;
        avatar.alt = agentData.agente;
        name.textContent = `${agentData.agente} · ${agentData.nombre}`;
        status.textContent = 'IA mediante backend';
        status.className = 'status-online';
        messages.innerHTML = '';

        this.addMessage('system', `Nodo: <strong>${this.escapeHtml(agentData.nombre)}</strong>. ${this.escapeHtml(agentData.resumen)}`);
        this.addMessage('character', `Hola, soy ${agentData.agente}. Puedes hacerme una pregunta. El backend elegirá Gemini o el modo local disponible.`);

        temperatureSelect.value = String(this.currentTemperature);
        chatPanel.classList.remove('hidden');
        input.focus();
    }

    closeChatAndReturnToNode() {
        document.getElementById('chat-panel').classList.add('hidden');
        this.currentAgent = null;

        if (this.selectedNode) {
            document.getElementById('info-panel').classList.remove('hidden');
            this.constellation.focusCameraOnNode(this.selectedNode);
        }
    }

    getVoiceProfileConfig() {
        const fromApi = this.voiceProfiles.find(
            profile => profile.code === this.currentVoiceProfile
        );

        if (fromApi) {
            return {
                label: fromApi.name,
                rate: Number(fromApi.rate || 0.92),
                pitch: Number(fromApi.pitch || 1.0),
                stylePrompt: `
    PERFIL VUI:
    - Nombre: ${fromApi.name}.
    - Disposición: ${fromApi.willingness}.
    - Estilo: ${fromApi.style}.
    - Manera: ${fromApi.manner}.
    - Ánimo: ${fromApi.mood}.
    - Reglas: ${fromApi.prompt_rules}
    `
            };
        }

        const fallbackProfiles = {
            tutor: {
                label: 'Tutor claro',
                rate: 0.92,
                pitch: 1.0,
                stylePrompt: `
    PERFIL VUI:
    - Personalidad cautelosa, cortés y considerada.
    - Habla como tutor universitario.
    - Usa frases breves y naturales.
    - Corrige errores con respeto.
    `
            },
            coach: {
                label: 'Coach motivador',
                rate: 0.96,
                pitch: 1.05,
                stylePrompt: `
    PERFIL VUI:
    - Personalidad cercana y motivadora.
    - Refuerza el avance sin exagerar.
    - Propón una acción concreta al final.
    `
            },
            formal: {
                label: 'Formal académico',
                rate: 0.88,
                pitch: 0.95,
                stylePrompt: `
    PERFIL VUI:
    - Personalidad formal y prudente.
    - Usa terminología correcta de IHC.
    - Evita bromas y expresiones informales.
    `
            },
            simple: {
                label: 'Modo simple',
                rate: 0.85,
                pitch: 1.0,
                stylePrompt: `
    PERFIL VUI:
    - Personalidad paciente y accesible.
    - Usa oraciones cortas.
    - Explica un solo concepto por turno.
    `
            }
        };

        return fallbackProfiles[this.currentVoiceProfile] || fallbackProfiles.tutor;
    }

    buildVuiSystemPrompt(agentPrompt) {
        const profile = this.getVoiceProfileConfig();

        return `
    ${agentPrompt}

    ${profile.stylePrompt}

    REGLAS DE DIÁLOGO POR VOZ:
    - Confirma brevemente lo que entendiste.
    - Responde en máximo 4 frases.
    - Si das pasos, usa máximo 3.
    - No uses tablas en respuestas que serán leídas por voz.
    - Evita markdown pesado, símbolos raros o listas largas.
    - Cierra con una pregunta breve o una acción sugerida.
    `;
    }

    async sendChatMessage() {
        const input = document.getElementById('chat-input');
        const sendBtn = document.getElementById('chat-send');
        const text = input.value.trim();
        if (!text || !this.currentAgent) return;

        this.addMessage('user', text);

        if (this.currentAgent?.id === 'diagnostico-inicial') {
            this.updateLearnerModelFromChat(text);

            if (this.progress.learningGoal) {
                this.addMessage(
                    'system',
                    `Modelo local actualizado. Tema objetivo: ${this.escapeHtml(this.progress.learningGoal)}.`
                );
            }
        }

        input.value = '';
        input.disabled = true;


        sendBtn.disabled = true;
        this.addMessage('loading', 'Escribiendo...');

        try {
            const systemPrompt = this.buildVuiSystemPrompt(
                this.currentAgent.prompt_personaje
            );
            const response = await this.llm.chat(
                text,
                systemPrompt,
                this.currentTemperature
            );

            if (this.llm.getLastMode() === 'local') {
                this.addMessage(
                    'system',
                    'Gemini no está disponible; el backend respondió en modo local.'
                );
            }
            document.querySelector('#chat-messages .loading')?.remove();
            this.lastAgentResponse = response;
            this.addMessage('character', response);

            if (this.autoSpeak) {
                this.speakText(response);
            }
        } catch (error) {
            document.querySelector('#chat-messages .loading')?.remove();
            this.addMessage('error', `Error del LLM: ${error.message}. Se mostrará una respuesta local para continuar la prueba.`);
            const fallback = await this.localChatFallback(text, this.currentAgent, true);
            this.lastAgentResponse = fallback;
            this.addMessage('character', fallback);

            if (this.autoSpeak) {
                this.speakText(fallback);
            }
        } finally {
            input.disabled = false;
            sendBtn.disabled = false;
            input.focus();
        }
    }

    async localChatFallback(userText, agentData, apiFailed = false) {
        await new Promise(resolve => setTimeout(resolve, 450));
        const prefix = apiFailed ? 'Respuesta local por falla del backend. ' : 'Respuesta local simulada. ';
        const lower = userText.toLowerCase();

        if (lower.includes('voz') || lower.includes('dict') || lower.includes('leer')) {
            return `${prefix}Para este nodo, prueba dos acciones: dictar una pregunta con el botón “Dictar” y luego usar “Leer” para escuchar la última respuesta. Limitación: el soporte de reconocimiento de voz depende del navegador.`;
        }
        if (lower.includes('quiz') || lower.includes('evalu')) {
            return `${prefix}Usa “Resolver mini quiz” en el panel del nodo. El puntaje y el estado se guardan en SQLite mediante el backend local`;
        }
        if (lower.includes('accesibilidad') || lower.includes('baja visión')) {
            return `${prefix}La ayuda actual para baja visión se apoya en lectura en voz alta, textos breves, estados visibles y ruta lineal. En una versión futura convendría añadir modo alto contraste configurable.`;
        }
        if (lower.includes('compartir') || lower.includes('compañero')) {
            return `${prefix}La interactividad con otros usuarios está simulada mediante el botón “Compartir avance”. Genera un mensaje copiable, pero no implementa colaboración en tiempo real.`;
        }

        return `${prefix}${agentData.nombre}: revisa el resumen del nodo, completa el mini quiz y marca el nodo como completado. La recomendación crítica es no vender este MVP como sistema adaptativo avanzado; es una simulación local defendible para PC02.`;
    }

    addMessage(type, text) {
        const messagesContainer = document.getElementById('chat-messages');
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${type}`;
        if (type === 'system') msgDiv.innerHTML = text;
        else msgDiv.textContent = text;
        messagesContainer.appendChild(msgDiv);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    async handlePdfUpload(event) {
        const file = event.target.files?.[0];
        const status = document.getElementById('pdf-status');
        const preview = document.getElementById('pdf-preview');

        if (!file) return;

        if (file.type !== 'application/pdf') {
            status.textContent = 'Archivo no válido. Selecciona un PDF.';
            return;
        }

        status.textContent = 'Leyendo PDF...';

        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

            const pagesText = [];

            for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
                const page = await pdf.getPage(pageNumber);
                const textContent = await page.getTextContent();

                const pageText = textContent.items
                    .map(item => item.str)
                    .join(' ')
                    .replace(/\s+/g, ' ')
                    .trim();

                if (pageText) {
                    pagesText.push(`Página ${pageNumber}:\n${pageText}`);
                }
            }

            const fullText = pagesText.join('\n\n').trim();

            if (!fullText) {
                this.currentPdfText = '';
                preview.value = '';
                status.textContent = 'No se pudo extraer texto. Probablemente es un PDF escaneado.';
                return;
            }

            this.currentPdfText = fullText.slice(0, 12000);
            preview.value = this.currentPdfText.slice(0, 4000);
            status.textContent = `PDF leído: ${pdf.numPages} página(s). Texto listo para generar material.`;

            this.progress.learningGoal = `Material cargado: ${file.name}`;
            this.progress.diagnosticLevel = 'material de estudio cargado';
            await this.saveProgress();
            this.updateProgressUI();

        } catch (error) {
            console.error(error);
            status.textContent = `Error al leer PDF: ${error.message}`;
        }
    }

    async generateFromPdf(mode) {
    const status = document.getElementById('pdf-status');
    const preview = document.getElementById('pdf-preview');

    if (!this.currentPdfText) {
        status.textContent = 'Primero carga un PDF con texto seleccionable.';
        return;
    }

    const taskLabel = mode === 'summary'
        ? 'Generando resumen...'
        : 'Generando flashcards...';

    status.textContent = taskLabel;

    const systemPrompt = `
Eres un tutor educativo de Aprende Fácil.
Convierte material de estudio en contenido pedagógico claro.
No inventes información que no esté en el texto.
Usa lenguaje breve para estudiantes universitarios.
`;

    const userPrompt = mode === 'summary'
        ? `
Genera un resumen pedagógico del siguiente material.
Incluye:
1. Idea central.
2. Conceptos clave.
3. Explicación breve.
4. Recomendación de estudio.

Material:
${this.currentPdfText}
`
        : `
Genera 5 flashcards a partir del siguiente material.
Formato obligatorio:
P: pregunta
R: respuesta breve

Material:
${this.currentPdfText}
`;

    try {
        let result;

        result = await this.llm.chatOneShot(userPrompt, systemPrompt, 0.3);

        preview.value = result;
        status.textContent = mode === 'summary'
            ? 'Resumen generado.'
            : 'Flashcards generadas.';

    } catch (error) {
        console.error(error);
        preview.value = this.localPdfFallback(mode);
        status.textContent = 'No se pudo usar Gemini. Se generó una respuesta local básica.';
    }
}

    localPdfFallback(mode) {
        const text = this.currentPdfText || '';
        const sentences = text
            .split(/[.!?]\s+/)
            .map(s => s.trim())
            .filter(s => s.length > 60)
            .slice(0, 6);

        if (mode === 'summary') {
            return [
                'Resumen local básico:',
                '',
                ...sentences.map((s, i) => `${i + 1}. ${s}.`),
                '',
                'Nota: este resumen fue generado sin LLM, usando extracción simple del texto.'
            ].join('\n');
        }

        return sentences.slice(0, 5).map((s, i) => {
            return `P: ¿Qué idea importante aparece en el fragmento ${i + 1}?\nR: ${s}.`;
        }).join('\n\n');
    }
    

    async runTemperatureExperiment(agentId = 'aprendizaje-adaptativo') {
        const agent = learningData.events.find(event => event.id === agentId);
        if (!agent) {
            console.error(`No se encontró el agente con id: ${agentId}`);
            return [];
        }

        const testPrompt = 'Explica en máximo 5 líneas cómo Aprende Fácil personaliza la ruta del estudiante sin exagerar las capacidades del MVP.';
        const temperatures = [0.0, 0.5, 1.0, 1.5];
        const results = [];

        for (const temp of temperatures) {
            const start = performance.now();
            try {
                const response = await this.llm.chatOneShot(testPrompt, agent.prompt_personaje, temp);
                results.push({ temperatura: temp, respuesta: response, caracteres: response.length, tiempo_ms: Math.round(performance.now() - start), error: '' });
            } catch (error) {
                results.push({ temperatura: temp, respuesta: '', caracteres: 0, tiempo_ms: Math.round(performance.now() - start), error: error.message });
            }
            await new Promise(resolve => setTimeout(resolve, 2500));
        }

        console.table(results.map(item => ({
            temperatura: item.temperatura,
            caracteres: item.caracteres,
            tiempo_ms: item.tiempo_ms,
            error: item.error,
            muestra: item.respuesta ? `${item.respuesta.slice(0, 120)}...` : ''
        })));
        return results;
    }

    stopSpeech() {
        if (this.ttsAbortController) {
            this.ttsAbortController.abort();
            this.ttsAbortController = null;
        }

        if (this.currentAudio) {
            this.currentAudio.pause();
            this.currentAudio.currentTime = 0;
            this.currentAudio = null;
        }

        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }
    }
    
    speakTextWithBrowserFallback(text, reason = '') {
        if (!('speechSynthesis' in window)) {
            this.addMessage(
                'error',
                'Este navegador no soporta lectura local.'
            );
            return;
        }

        const profile = this.getVoiceProfileConfig();

        const cleanText = String(text || '')
            .replace(/[*_#>`]/g, '')
            .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 1200);

        if (!cleanText) {
            this.addMessage('system', 'No hay texto disponible para leer.');
            return;
        }

        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = 'es-PE';
        utterance.rate = profile.rate;
        utterance.pitch = profile.pitch;
        utterance.volume = 1.0;

        const voices = window.speechSynthesis.getVoices();

        const preferredVoice = voices.find(voice =>
            voice.lang.startsWith('es') &&
            /google|microsoft|natural|neural|online|español|spanish|premium/i.test(voice.name)
        );

        const spanishVoice = preferredVoice || voices.find(voice => voice.lang.startsWith('es'));

        if (spanishVoice) {
            utterance.voice = spanishVoice;
            utterance.lang = spanishVoice.lang;
        }

        utterance.onstart = () => {
            const suffix = reason ? ` Motivo: ${this.escapeHtml(reason)}.` : '';
            this.addMessage(
                'system',
                `Usando lectura local del navegador.${suffix}`
            );
        };

        utterance.onerror = event => {
            this.addMessage('error', `Error de lectura local: ${event.error}`);
        };

        window.speechSynthesis.speak(utterance);
    }

    async speakText(text) {
        if (!text?.trim()) {
            this.addMessage('system', 'No hay texto disponible para leer.');
            return;
        }

        if (this.currentTtsProvider === 'browser') {
            this.speakTextWithBrowserFallback(text, 'motor seleccionado: navegador');
            return;
        }

        if (this.currentTtsProvider === 'elevenlabs') {
            await this.speakTextWithRemoteProvider(text, 'elevenlabs');
            return;
        }

        this.speakTextWithBrowserFallback(text, 'motor TTS no reconocido');
    }

    async speakTextWithRemoteProvider(text, provider) {
        const profile = this.getVoiceProfileConfig();
        const speakButton = document.getElementById('btn-speak-last');
        const backendBaseUrl = API_BASE_URL.replace(/\/api\/?$/, '');

        const cleanText = String(text)
            .replace(/[*_#>`]/g, '')
            .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 1800);

        this.stopSpeech();

        const controller = new AbortController();
        this.ttsAbortController = controller;

        try {
            if (speakButton) {
                speakButton.disabled = true;
                speakButton.textContent = '⏳ Generando...';
            }

            this.addMessage(
                'system',
                `Solicitando audio a ${provider} · perfil: ${this.escapeHtml(profile.label)}.`
            );

            const response = await fetch(`${API_BASE_URL}/tts`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    provider,
                    text: cleanText,
                    voiceProfileCode: this.currentVoiceProfile
                }),
                signal: controller.signal
            });

            const payload = await response.json().catch(() => ({}));

            if (!response.ok || !payload.ok || !payload.audioUrl) {
                const providerCode = payload.providerCode || '';
                const message = payload.error || `Error HTTP ${response.status} al generar audio.`;

                if (
                    providerCode === 'paid_plan_required' ||
                    message.includes('paid_plan_required') ||
                    message.includes('Free users cannot use library voices')
                ) {
                    this.addMessage(
                        'error',
                        'ElevenLabs rechazó la voz configurada. Se usará voz local del navegador.'
                    );

                    this.speakTextWithBrowserFallback(
                        cleanText,
                        'voz de ElevenLabs no permitida en el plan actual'
                    );
                    return;
                }

                throw new Error(message);
            }

            const audioSrc = new URL(payload.audioUrl, `${backendBaseUrl}/`).href;
            const audio = new Audio(audioSrc);
            this.currentAudio = audio;

            audio.onended = () => {
                if (this.currentAudio === audio) {
                    this.currentAudio = null;
                }
            };

            audio.onerror = () => {
                this.addMessage('error', 'No se pudo reproducir el audio remoto.');
                this.speakTextWithBrowserFallback(cleanText, 'falló la reproducción remota');
            };

            await audio.play();
        } catch (error) {
            if (error.name !== 'AbortError') {
                this.addMessage('error', `Error de lectura remota: ${error.message}`);
                this.speakTextWithBrowserFallback(cleanText, 'falló el proveedor remoto');
            }
        } finally {
            if (this.ttsAbortController === controller) {
                this.ttsAbortController = null;
            }

            if (speakButton) {
                speakButton.disabled = false;
                speakButton.textContent = '🔊 Leer';
            }
        }
    }

    startVoiceInput() {
        if (this.isListening) {
            this.addMessage('system', 'El reconocimiento de voz ya está activo.');
            return;
        }

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            this.addMessage('error', 'Este navegador no soporta reconocimiento de voz. En Chrome suele funcionar mejor que en Firefox.');
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = 'es-PE';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
            this.isListening = true;
            this.addMessage('system', 'Escuchando... dicta tu pregunta.');
        };
        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            const input = document.getElementById('chat-input');
            input.value = transcript;
            this.addMessage('system', `Texto dictado: ${this.escapeHtml(transcript)}`);
            input.focus();
        };
        recognition.onerror = (event) => this.addMessage('error', `Error de reconocimiento de voz: ${event.error}`);
        recognition.onend = () => { this.isListening = false; };
        recognition.start();
    }

    escapeHtml(value) {
        return String(value)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#039;');
    }

    renderLegend() {
        const list = document.getElementById('legend-node-list');

        if (!list) {
            console.error('No existe #legend-node-list en index.html');
            return;
        }

        const orderedNodes = [...learningData.events]
        .sort((a, b) => Number(a.orden) - Number(b.orden));

        if (!orderedNodes.length) {
            list.innerHTML = '<p class="small-note">No hay nodos cargados.</p>';
            return;
        }

        list.innerHTML = orderedNodes.map((event) => {
            const color = `#${this.getCategoryColor(event.categoria).toString(16).padStart(6, '0')}`;

            return `
                <button 
                    class="legend-item legend-node" 
                    type="button" 
                    data-node-id="${this.escapeHtml(event.id)}"
                    title="${this.escapeHtml(event.categoria)}"
                >
                    <span class="dot" style="background:${color}"></span>
                    <span>${event.orden}. ${this.escapeHtml(event.nombre)}</span>
                </button>
            `;
        }).join('');

        list.querySelectorAll('.legend-node').forEach((item) => {
            item.addEventListener('click', () => {
                const nodeId = item.dataset.nodeId;
                const node = this.constellation.findNodeById(nodeId);

                if (node) {
                    this.selectNode(node);
                } else {
                    console.warn(`No se encontró el nodo con id: ${nodeId}`);
                }
            });
        });
    }

}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new LearningConstellationsApp();
});
