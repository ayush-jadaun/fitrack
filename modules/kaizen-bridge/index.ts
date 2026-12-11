import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

type Bridge = {
  appGroup(): string;
  setWidgetData(key: string, json: string): boolean;
  getWidgetData(key: string): string | null;
  reloadWidgets(): void;
};

// null on Android / Expo Go / builds without the module: widget calls become no-ops.
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<Bridge>('KaizenBridge') : null;

export type WidgetTone = 'accent' | 'good' | 'warn' | 'bad' | 'muted';
export type WidgetItem = { label: string; value: string; sub?: string; progress?: number; tone?: WidgetTone; url?: string };
export type WidgetPayload = { title: string; updatedAt: number; items: WidgetItem[] };
export type WidgetSize = 'small' | 'medium' | 'large';

/** Push what each widget size shows. The Swift widget only renders this generic payload. */
export function setWidget(size: WidgetSize, payload: Omit<WidgetPayload, 'updatedAt'>) {
  if (!native) return false;
  return native.setWidgetData(`w.${size}`, JSON.stringify({ ...payload, updatedAt: Date.now() }));
}

export function reloadWidgets() {
  native?.reloadWidgets();
}

export const widgetsAvailable = () => native != null;
export const appGroup = () => native?.appGroup() ?? null;
