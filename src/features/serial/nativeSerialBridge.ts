export type UnlistenFn = () => void;

async function tauriCore() {
  return import('@tauri-apps/api/core');
}

async function tauriEvent() {
  return import('@tauri-apps/api/event');
}

export interface NativePortDetail {
  name: string;
  vid?: number | null;
  pid?: number | null;
  manufacturer?: string | null;
  product?: string | null;
  serialNumber?: string | null;
}

export interface SimGameInfo {
  id: string;
  name: string;
  executable: string;
}

export function isDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { isTauri?: unknown };
  return Boolean(
    win.isTauri ||
    '__TAURI_INTERNALS__' in window ||
    '__TAURI__' in window ||
    window.location.hostname === 'tauri.localhost' ||
    window.location.protocol === 'tauri:'
  );
}

export async function nativeListPorts(): Promise<NativePortDetail[]> {
  if (!isDesktopApp()) return [];
  const { invoke } = await tauriCore();
  return invoke<NativePortDetail[]>('list_serial_ports');
}

export async function nativeConnectSerial(portName: string, baudRate = 115200): Promise<string> {
  if (!isDesktopApp()) throw new Error('Not running in native desktop mode');
  const { invoke } = await tauriCore();
  return invoke<string>('connect_serial', { portName, baudRate });
}

export async function nativeDisconnectSerial(): Promise<void> {
  if (!isDesktopApp()) return;
  const { invoke } = await tauriCore();
  return invoke<void>('disconnect_serial');
}

export async function nativeWriteSerial(data: string): Promise<void> {
  if (!isDesktopApp()) throw new Error('Not running in native desktop mode');
  const { invoke } = await tauriCore();
  return invoke<void>('write_serial', { data });
}

export async function nativeQuerySerial(command: string, timeoutMs = 2000): Promise<string> {
  if (!isDesktopApp()) throw new Error('Not running in native desktop mode');
  const { invoke } = await tauriCore();
  return invoke<string>('query_serial', { command, timeoutMs });
}

export async function nativeAutoProbeOdrive(): Promise<string | null> {
  if (!isDesktopApp()) return null;
  const { invoke } = await tauriCore();
  return invoke<string | null>('auto_probe_odrive');
}

export async function nativeOnSerialRx(callback: (line: string) => void): Promise<UnlistenFn> {
  if (!isDesktopApp()) return () => undefined;
  const { listen } = await tauriEvent();
  return listen<{ line: string }>('serial-rx', (event) => {
    callback(event.payload.line);
  });
}

export async function nativeOnSerialDisconnected(callback: () => void): Promise<UnlistenFn> {
  if (!isDesktopApp()) return () => undefined;
  const { listen } = await tauriEvent();
  return listen('serial-disconnected', () => {
    callback();
  });
}

export async function nativeEmergencyStop(): Promise<void> {
  if (!isDesktopApp()) return;
  const { invoke } = await tauriCore();
  return invoke<void>('emergency_stop');
}

export async function nativeDetectRunningSim(): Promise<SimGameInfo | null> {
  if (!isDesktopApp()) return null;
  const { invoke } = await tauriCore();
  return invoke<SimGameInfo | null>('detect_running_sim');
}

