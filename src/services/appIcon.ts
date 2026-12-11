import type { AccentKey } from '@/components/theme';

// Alternate icon names match the plugin entries in app.json (PascalCase theme key).
const iconName = (k: AccentKey) => (k === 'kin' ? null : k[0].toUpperCase() + k.slice(1));

export async function applyAppIcon(key: AccentKey) {
  try {
    const m = require('expo-alternate-app-icons');
    if (!m.supportsAlternateIcons) return;
    const name = iconName(key);
    if ((m.getAppIconName?.() ?? null) === name) return;
    await m.setAlternateAppIcon(name);
  } catch {
    // native module missing (old dev client) — ignore
  }
}
