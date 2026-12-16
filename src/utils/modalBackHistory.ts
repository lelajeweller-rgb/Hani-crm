// Manages browser/Android hardware Back button handling for stacked modals
// so pressing Back auto-saves and closes the topmost modal instead of leaving the app.

interface ModalEntry {
  id: symbol;
  onBack: () => void;
}

const modalStack: ModalEntry[] = [];
let hasPushedHistoryGuard = false;
let ignoreNextPopstate = false;
let cleanupTimer: number | null = null;
let listenerAttached = false;

function handleWindowPopstate() {
  if (ignoreNextPopstate) {
    ignoreNextPopstate = false;
    return;
  }

  const top = modalStack[modalStack.length - 1];
  if (!top) {
    hasPushedHistoryGuard = false;
    return;
  }

  hasPushedHistoryGuard = false;
  // Remove top before invoking onBack so unregisterModal won't call history.back()
  modalStack.pop();
  top.onBack();

  // If another modal remains underneath, re-arm the guard entry
  if (modalStack.length > 0 && typeof window !== 'undefined') {
    try {
      window.history.pushState({ __haniModalGuard: true }, '');
      hasPushedHistoryGuard = true;
    } catch {
      // Ignore history errors in restricted environments
    }
  }
}

function ensureListener() {
  if (listenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleWindowPopstate);
  listenerAttached = true;
}

export function registerModalBackHandler(onBack: () => void): () => void {
  ensureListener();

  if (cleanupTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }

  const id = Symbol('modal');
  modalStack.push({ id, onBack });

  if (!hasPushedHistoryGuard && typeof window !== 'undefined') {
    try {
      window.history.pushState({ __haniModalGuard: true }, '');
      hasPushedHistoryGuard = true;
    } catch {
      // Ignore history errors
    }
  }

  return () => {
    const idx = modalStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      modalStack.splice(idx, 1);
    }

    if (modalStack.length === 0 && hasPushedHistoryGuard && typeof window !== 'undefined') {
      // Defer slightly so modal-to-modal handoffs (e.g. Detail -> Form) don't pop the guard
      cleanupTimer = window.setTimeout(() => {
        cleanupTimer = null;
        if (modalStack.length === 0 && hasPushedHistoryGuard) {
          hasPushedHistoryGuard = false;
          ignoreNextPopstate = true;
          try {
            window.history.back();
          } catch {
            ignoreNextPopstate = false;
          }
        }
      }, 20);
    }
  };
}
