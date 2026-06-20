const INITIAL_STATE = Object.freeze({
    reinforcement: {
        currentFlashcardId: null,
        flippedFlashcardId: null,
        visibleHintExerciseIds: [],
        pendingAction: null
    },
    assessment: {
        selectedOptionId: null,
        pendingAction: null
    }
});

function reduce(state, action) {
    const reinforcement = state.reinforcement;

    switch (action.type) {
    case 'reinforcement/reset':
        return {
            ...state,
            reinforcement: { ...INITIAL_STATE.reinforcement }
        };
    case 'reinforcement/select-flashcard':
        return {
            ...state,
            reinforcement: {
                ...reinforcement,
                currentFlashcardId: action.cardId || null,
                flippedFlashcardId: null
            }
        };
    case 'reinforcement/flip-flashcard':
        return {
            ...state,
            reinforcement: {
                ...reinforcement,
                flippedFlashcardId:
                    reinforcement.flippedFlashcardId === action.cardId
                        ? null
                        : action.cardId
            }
        };
    case 'reinforcement/toggle-hint': {
        const visible = new Set(reinforcement.visibleHintExerciseIds);
        if (visible.has(action.exerciseId)) {
            visible.delete(action.exerciseId);
        } else {
            visible.add(action.exerciseId);
        }
        return {
            ...state,
            reinforcement: {
                ...reinforcement,
                visibleHintExerciseIds: [...visible]
            }
        };
    }
    case 'reinforcement/request-started':
        return {
            ...state,
            reinforcement: {
                ...reinforcement,
                pendingAction: action.actionId
            }
        };
    case 'reinforcement/request-finished':
        return {
            ...state,
            reinforcement: {
                ...reinforcement,
                pendingAction: null
            }
        };
    case 'assessment/reset':
        return {
            ...state,
            assessment: { ...INITIAL_STATE.assessment }
        };
    case 'assessment/select-option':
        return {
            ...state,
            assessment: {
                ...state.assessment,
                selectedOptionId: action.optionId || null
            }
        };
    case 'assessment/request-started':
        return {
            ...state,
            assessment: {
                ...state.assessment,
                pendingAction: action.actionId
            }
        };
    case 'assessment/request-finished':
        return {
            ...state,
            assessment: {
                ...state.assessment,
                pendingAction: null
            }
        };
    default:
        return state;
    }
}

export function createStore(initialState = INITIAL_STATE) {
    let state = structuredClone(initialState);
    const listeners = new Set();

    return {
        getState() {
            return state;
        },

        dispatch(action) {
            const nextState = reduce(state, action);
            if (nextState === state) return;
            state = nextState;
            for (const listener of listeners) listener(state, action);
        },

        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        }
    };
}
