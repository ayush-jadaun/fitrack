import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';

/**
 * Tapping a notification opens what it is about: every scheduled notification carries `data.url` (task, habit,
 * bills, nutrition…). Covers cold starts too (useLastNotificationResponse returns the tap that launched the app).
 * Mounted inside the navigator, after the database is ready.
 */
export function NotificationRouter() {
  const last = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!last || last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = last.notification.request.identifier;
    const url = last.notification.request.content.data?.url;
    if (handled.current === id || typeof url !== 'string' || !url.startsWith('/')) return;
    handled.current = id;
    // let the navigator settle (cold start mounts the tabs first), then open the target on top
    const h = setTimeout(() => { if (url !== '/') router.push(url as Href); }, 50);
    Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
    return () => clearTimeout(h);
  }, [last]);
  return null;
}
