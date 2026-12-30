import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import type { AppAction, AppState, LogEntry, TabId, ToastItem } from './types';
import type { Locale } from '../i18n/messages';
import { APP_STORAGE_PREFIX } from './brand';
import { readStoredLocale } from './localeStorage';
import { isDesktopApp } from '../features/serial/nativeSerialBridge';

function readStoredAutoReconnect(): boolean {
  const value = localStorage.getItem(`${APP_STORAGE_PREFIX}-auto-reconnect`)
    ?? localStorage.getItem('odrive-wheel-auto-reconnect');
  return value !== 'false';
}

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
}

const savedLocale = readStoredLocale();
const savedAutoReconnect = readStoredAutoReconnect();
const tabIds: TabId[] = ['dashboard', 'setup', 'calibration', 'motor', 'tune', 'ffb-test', 'perf-test', 'inputs', 'observe', 'maintain', 'commands', 'console', 'about'];

function initialTab(): TabId {
  const tab = new URLSearchParams(window.location.search).get('tab');
  return tabIds.includes(tab as TabId) ? (tab as TabId) : 'dashboard';
}

const initialState: AppState = {
  activeTab: initialTab(),
  locale: savedLocale ?? 'pt',
  connected: false,
  connecting: false,
  serialSupported: isDesktopApp() || ('serial' in navigator),
  hidSupported: isDesktopApp() || ('hid' in navigator),
  usbSupported: isDesktopApp() || ('usb' in navigator),
  busy: false,
  autoReconnect: savedAutoReconnect,
  reconnecting: false,
  dirtyPaths: [],
  nvmPending: false,
  nvmPendingPaths: [],
  fieldValues: {},
  logs: [],
  toasts: [],
};

const AppContext = createContext<AppContextValue | null>(null);
const LogsContext = createContext<LogEntry[]>([]);
const ToastsContext = createContext<ToastItem[]>([]);

function reduceDirty(paths: string[], path: string, dirty: boolean): string[] {
  if (!dirty) {
    return paths.filter((item) => item !== path);
  }
  return paths.includes(path) ? paths : [...paths, path];
}

type LogAction = Extract<AppAction, { type: 'append-log' | 'clear-log' }>;
type ToastAction = Extract<AppAction, { type: 'push-toast' | 'dismiss-toast' }>;

let logSeq = 0;

function logsReducer(logs: LogEntry[], action: LogAction): LogEntry[] {
  switch (action.type) {
    case 'append-log':
      logSeq += 1;
      return [
        ...logs.slice(-199),
        {
          id: Date.now() * 1000 + (logSeq % 1000),
          direction: action.direction,
          message: action.message,
          timestamp: new Date().toLocaleTimeString(),
        },
      ];
    case 'clear-log':
      return [];
    default:
      return logs;
  }
}

function toastsReducer(toasts: ToastItem[], action: ToastAction): ToastItem[] {
  switch (action.type) {
    case 'push-toast': {
      const id = action.toast.id ?? `toast-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const item: ToastItem = {
        id,
        kind: action.toast.kind,
        message: action.toast.message,
        sub: action.toast.sub,
        progress: action.toast.progress,
        sticky: action.toast.sticky ?? false,
        createdAt: Date.now(),
      };
      const index = toasts.findIndex((t) => t.id === id);
      return index >= 0
        ? toasts.map((t, i) => (i === index ? { ...t, ...item, createdAt: t.createdAt } : t))
        : [...toasts.slice(-4), item];
    }
    case 'dismiss-toast':
      return toasts.filter((t) => t.id !== action.id);
    default:
      return toasts;
  }
}

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'set-tab':
      return state.activeTab === action.tab ? state : { ...state, activeTab: action.tab };
    case 'set-locale':
      return state.locale === action.locale ? state : { ...state, locale: action.locale };
    case 'set-connected':
      return action.connected
        ? { ...state, connected: true, connecting: false, reconnecting: false }
        : { ...state, connected: false };
    case 'set-connecting':
      return {
        ...state,
        connecting: action.connecting,
        reconnecting: action.connecting ? false : state.reconnecting,
      };
    case 'set-busy':
      return state.busy === action.busy ? state : { ...state, busy: action.busy };
    case 'set-auto-reconnect':
      return state.autoReconnect === action.autoReconnect
        ? state
        : { ...state, autoReconnect: action.autoReconnect };
    case 'set-reconnecting': {
      const next = action.reconnecting && !state.connected && !state.connecting;
      return state.reconnecting === next ? state : { ...state, reconnecting: next };
    }
    case 'set-capabilities': {
      const serialSupported = action.serialSupported ?? state.serialSupported;
      const hidSupported = action.hidSupported ?? state.hidSupported;
      const usbSupported = action.usbSupported ?? state.usbSupported;
      if (
        serialSupported === state.serialSupported &&
        hidSupported === state.hidSupported &&
        usbSupported === state.usbSupported
      ) {
        return state;
      }
      return { ...state, serialSupported, hidSupported, usbSupported };
    }
    case 'mark-refreshed':
      return { ...state, lastRefreshAt: new Date().toLocaleTimeString() };
    case 'set-field': {
      const nextDirty = reduceDirty(state.dirtyPaths, action.path, action.dirty ?? true);
      if (state.fieldValues[action.path] === action.value && nextDirty === state.dirtyPaths) {
        return state;
      }
      return {
        ...state,
        fieldValues: { ...state.fieldValues, [action.path]: action.value },
        dirtyPaths: nextDirty,
      };
    }
    case 'hydrate-fields':
      return {
        ...state,
        fieldValues: { ...state.fieldValues, ...action.values },
        dirtyPaths: action.dirty ? [...new Set([...state.dirtyPaths, ...Object.keys(action.values)])] : state.dirtyPaths,
      };
    case 'clear-dirty':
      return { ...state, dirtyPaths: [], nvmPending: false, nvmPendingPaths: [] };
    case 'set-nvm-pending':
      return action.pending
        ? { ...state, nvmPending: true }
        : { ...state, nvmPending: false, nvmPendingPaths: [] };
    case 'mark-nvm-pending-path':
      return {
        ...state,
        nvmPending: true,
        nvmPendingPaths: state.nvmPendingPaths.includes(action.path)
          ? state.nvmPendingPaths
          : [...state.nvmPendingPaths, action.path],
      };
    case 'focus-field':
      return { ...state, focusFieldPath: action.path };
    case 'clear-focus-field':
      return { ...state, focusFieldPath: undefined };
    default:
      return state;
  }
}

function tabUrl(tab: TabId): string {
  return tab === 'dashboard' ? window.location.pathname : `${window.location.pathname}?tab=${tab}`;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatchCore] = useReducer(reducer, initialState);
  const [logs, dispatchLogs] = useReducer(logsReducer, []);
  const [toasts, dispatchToasts] = useReducer(toastsReducer, []);

  // Stable dispatcher routing high-churn log/toast events to isolated contexts
  // so serial log traffic never re-renders the main app tree.
  const dispatch = useCallback<React.Dispatch<AppAction>>((action) => {
    if (action.type === 'append-log' || action.type === 'clear-log') {
      dispatchLogs(action);
      return;
    }
    if (action.type === 'push-toast' || action.type === 'dismiss-toast') {
      dispatchToasts(action);
      return;
    }
    dispatchCore(action);
  }, []);

  const value = useMemo(() => ({ state, dispatch }), [state, dispatch]);

  useEffect(() => {
    window.history.replaceState(null, '', tabUrl(state.activeTab));
  }, [state.activeTab]);

  useEffect(() => {
    localStorage.setItem(`${APP_STORAGE_PREFIX}-locale`, state.locale);
  }, [state.locale]);

  useEffect(() => {
    localStorage.setItem(`${APP_STORAGE_PREFIX}-auto-reconnect`, String(state.autoReconnect));
  }, [state.autoReconnect]);

  useEffect(() => {
    function refreshCaps() {
      dispatch({
        type: 'set-capabilities',
        serialSupported: isDesktopApp() || ('serial' in navigator),
        hidSupported: isDesktopApp() || ('hid' in navigator),
        usbSupported: isDesktopApp() || ('usb' in navigator),
      });
    }
    window.addEventListener('focus', refreshCaps);
    return () => window.removeEventListener('focus', refreshCaps);
  }, [dispatch]);

  return (
    <AppContext.Provider value={value}>
      <LogsContext.Provider value={logs}>
        <ToastsContext.Provider value={toasts}>{children}</ToastsContext.Provider>
      </LogsContext.Provider>
    </AppContext.Provider>
  );
}

export function useAppState(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return value;
}

export function useAppLogs(): LogEntry[] {
  return useContext(LogsContext);
}

export function useAppToasts(): ToastItem[] {
  return useContext(ToastsContext);
}

/** Safe locale read — works inside PiP / secondary React roots. */
export function useAppLocale(override?: Locale): Locale {
  if (override) {
    return override;
  }
  const value = useContext(AppContext);
  if (value) {
    return value.state.locale;
  }
  return readStoredLocale() ?? 'pt';
}
