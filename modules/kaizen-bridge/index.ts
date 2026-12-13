import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

type Bridge = {
  appGroup(): string;
  setWidgetData(key: string, json: string): boolean;
  getWidgetData(key: string): string | null;
  reloadWidgets(): void;
  // Added later: older installed builds receive this JS by OTA without them, so every call checks first.
  reloadWidget?(kind: string): void;
  drainActions?(): string | null;
  startActivity?(kind: string, json: string): boolean;
  endActivity?(kind: string): void;
};

// null on Android / Expo Go / builds without the module: widget calls become no-ops.
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<Bridge>('KaizenBridge') : null;

export type WidgetTone = 'accent' | 'good' | 'warn' | 'bad' | 'muted';
export type WidgetItem = { label: string; value: string; sub?: string; progress?: number; tone?: WidgetTone; url?: string };
export type WidgetPayload = { title: string; updatedAt: number; items: WidgetItem[] };
export type WidgetSize = 'small' | 'medium' | 'large';
/** A tickable line in the interactive Today widget. k: h habit / t task; v: value a habit is logged with; c: tint hex. */
export type ChecklistRow = { k: 'h' | 't'; id: string; t: string; s?: string; c?: string; v?: number; done: boolean };

// What was last written per key this session: unchanged payloads are skipped so widgets aren't reloaded for nothing.
const written = new Map<string, string>();

/** Push what each widget size shows. The Swift widget only renders this generic payload. Returns whether it changed. */
export function setWidget(size: WidgetSize, payload: Omit<WidgetPayload, 'updatedAt'>) {
  const body = JSON.stringify(payload);
  if (!native || written.get(`w.${size}`) === body) return false;
  written.set(`w.${size}`, body);
  return native.setWidgetData(`w.${size}`, JSON.stringify({ ...payload, updatedAt: Date.now() }));
}

/** A value in the App Group for the widget, Siri and Live Activities: strings as-is, the rest as JSON. Returns whether it changed. */
export function setShared(key: string, value: unknown) {
  const json = typeof value === 'string' ? value : JSON.stringify(value);
  if (!native || written.get(key) === json) return false;
  written.set(key, json);
  return native.setWidgetData(key, json);
}

export const getShared = (key: string) => native?.getWidgetData(key) ?? null;

/** Reload only these widget kinds (all of them on builds without reloadWidget). */
export function reloadWidgets(kinds?: string[]) {
  if (kinds && native?.reloadWidget) kinds.forEach((k) => native.reloadWidget!(k));
  else native?.reloadWidgets();
}

/** A home-screen widget or Siri tap waiting to be applied to SQLite: h habit (v = value), t task done, w water (v = ml). */
export type WidgetAction = { t: 'h' | 't' | 'w'; id?: string | null; day: string; v?: number | null };

/** Takes the queued widget / Siri taps (empty on builds without the queue). The widget's copy is now stale. */
export function drainWidgetActions(): WidgetAction[] {
  const raw = native?.drainActions?.();
  if (!raw) return [];
  written.clear();
  try {
    return JSON.parse(raw) as WidgetAction[];
  } catch {
    return [];
  }
}

export type LiveKind = 'rest' | 'run' | 'class';
/** Times in epoch ms. countsDown: timer runs from start to end, else counts up from start (frozen at pausedAt). */
export type LivePayload = {
  title: string; subtitle?: string; start: number; end: number; countsDown: boolean; pausedAt?: number; tint?: string; icon?: string;
};

/** Start (or update the running) Live Activity of this kind. false where unsupported or switched off. */
export function startActivity(kind: LiveKind, payload: LivePayload) {
  try {
    return native?.startActivity?.(kind, JSON.stringify(payload)) ?? false;
  } catch {
    return false;
  }
}

export function endActivity(kind: LiveKind) {
  try {
    native?.endActivity?.(kind);
  } catch { /* nothing to end */ }
}

export const widgetsAvailable = () => native != null;
export const appGroup = () => native?.appGroup() ?? null;
