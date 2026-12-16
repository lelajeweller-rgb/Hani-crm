/// <reference lib="es2022" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

interface PrecacheEntry {
  url: string;
  revision: string | null;
}

interface SWNotificationAction {
  action: string;
  title: string;
}

interface SWNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
  timestamp?: number;
  actions?: SWNotificationAction[];
  showTrigger?: unknown;
}

interface SWNotificationEvent extends Event {
  notification: Notification & {
    data?: {
      customerId?: string;
      mobile?: string;
      key?: string;
    };
  };
  action: string;
  waitUntil(promise: Promise<unknown>): void;
}

interface SWMessageEvent extends ExtendableEvent {
  data?: {
    type?: string;
    reminders?: StoredReminderRecord[];
    key?: string;
    language?: 'en' | 'te';
  };
}

interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWPeriodicSyncEvent extends ExtendableEvent {
  tag: string;
}

interface SWWindowClient {
  url: string;
  focused: boolean;
  focus(): Promise<SWWindowClient>;
  postMessage(message: unknown): void;
}

interface SWGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  skipWaiting(): Promise<void>;
  registration: ServiceWorkerRegistration & {
    showNotification(title: string, options?: SWNotificationOptions): Promise<void>;
    getNotifications(filter?: { tag?: string }): Promise<Notification[]>;
  };
  clients: {
    matchAll(options?: {
      type?: 'window' | 'worker' | 'sharedworker' | 'all';
      includeUncontrolled?: boolean;
    }): Promise<SWWindowClient[]>;
    openWindow(url: string): Promise<SWWindowClient | null>;
  };
  addEventListener(type: 'install', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'message', listener: (event: SWMessageEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: SWNotificationEvent) => void): void;
  addEventListener(type: 'periodicsync', listener: (event: SWPeriodicSyncEvent) => void): void;
  addEventListener(type: 'sync', listener: (event: SWPeriodicSyncEvent) => void): void;
}

interface StoredReminderRecord {
  key: string;
  customerId: string;
  customerName: string;
  accountNumber: string;
  mobile: string;
  reminderAt: string;
  reminderTs: number;
  reminderNote: string;
  language: 'en' | 'te';
  notified: boolean;
}

const swSelf = self as unknown as SWGlobalScope;

// Preserve Workbox precaching and font runtime caching
precacheAndRoute((self as unknown as SWGlobalScope).__WB_MANIFEST || []);
cleanupOutdatedCaches();
clientsClaim();

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  })
);

const IDB_NAME = 'hani-crm-reminders-db';
const IDB_VERSION = 1;
const IDB_STORE = 'reminders';
let nextTimerId: ReturnType<typeof setTimeout> | null = null;

function openReminderDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllStoredReminders(): Promise<StoredReminderRecord[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openReminderDb();
    const activeDb = db;
    return await new Promise((resolve, reject) => {
      const tx = activeDb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredReminderRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

async function saveRemindersToStore(incoming: StoredReminderRecord[]): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    const existing = await getAllStoredReminders();
    const existingByKey = new Map(existing.map((r) => [r.key, r]));

    db = await openReminderDb();
    const activeDb = db;
    await new Promise<void>((resolve, reject) => {
      const tx = activeDb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.clear();
      for (const item of incoming) {
        const prev = existingByKey.get(item.key);
        store.put({
          ...item,
          notified: Boolean(prev?.notified || item.notified),
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IDB errors in restricted contexts
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

async function markReminderNotifiedInStore(key: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openReminderDb();
    const activeDb = db;
    await new Promise<void>((resolve, reject) => {
      const tx = activeDb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as StoredReminderRecord | undefined;
        if (rec) {
          rec.notified = true;
          store.put(rec);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

function buildSmsStyleNotification(r: StoredReminderRecord): {
  title: string;
  options: SWNotificationOptions;
} {
  const isTe = r.language === 'te';
  const accPart = r.accountNumber ? ` (ID-${r.accountNumber})` : '';
  const title = `💬 ${r.customerName}${accPart}`;

  const defaultNote = isTe
    ? 'కస్టమర్ ఫాలో-అప్ రిమైండర్ సమయం అయింది.'
    : 'Customer follow-up reminder is due now.';
  const phonePart = r.mobile ? `📞 ${r.mobile}` : '';
  const body = [phonePart, r.reminderNote || defaultNote].filter(Boolean).join(' — ');

  const options: SWNotificationOptions = {
    body,
    tag: r.key,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    vibrate: [280, 120, 280, 120, 360],
    renotify: true,
    requireInteraction: true,
    timestamp: r.reminderTs,
    data: {
      customerId: r.customerId,
      mobile: r.mobile,
      key: r.key,
    },
    actions: [
      {
        action: 'call',
        title: isTe ? '📞 కాల్ చేయి' : '📞 Call Now',
      },
      {
        action: 'open',
        title: isTe ? 'వివరాలు చూడు' : 'Open Card',
      },
    ],
  };

  return { title, options };
}

async function scheduleOsTriggers(records: StoredReminderRecord[]): Promise<void> {
  const globalWithTrigger = self as unknown as {
    TimestampTrigger?: new (timestamp: number) => unknown;
  };
  if (typeof globalWithTrigger.TimestampTrigger !== 'function') return;

  const now = Date.now();
  const maxAhead = now + 7 * 24 * 60 * 60 * 1000;

  for (const r of records) {
    if (r.notified || r.reminderTs <= now || r.reminderTs > maxAhead) continue;
    try {
      const { title, options } = buildSmsStyleNotification(r);
      await swSelf.registration.showNotification(title, {
        ...options,
        showTrigger: new globalWithTrigger.TimestampTrigger(r.reminderTs),
      });
    } catch {
      // TimestampTrigger unsupported or rejected on this browser
    }
  }
}

function scheduleInSwNextTimer(records: StoredReminderRecord[]): void {
  if (nextTimerId !== null) {
    clearTimeout(nextTimerId);
    nextTimerId = null;
  }

  const now = Date.now();
  let earliest: StoredReminderRecord | null = null;
  for (const r of records) {
    if (r.notified || r.reminderTs <= now) continue;
    if (!earliest || r.reminderTs < earliest.reminderTs) {
      earliest = r;
    }
  }

  if (!earliest) return;

  const delayMs = Math.min(12 * 60 * 60 * 1000, Math.max(250, earliest.reminderTs - now + 100));
  nextTimerId = setTimeout(() => {
    void checkAndShowDueReminders();
  }, delayMs);
}

async function checkAndShowDueReminders(): Promise<void> {
  const records = await getAllStoredReminders();
  if (records.length === 0) return;

  const now = Date.now();
  const cutoffMs = now - 24 * 60 * 60 * 1000;

  for (const r of records) {
    if (r.notified) continue;
    if (r.reminderTs <= now && r.reminderTs >= cutoffMs) {
      try {
        const { title, options } = buildSmsStyleNotification(r);
        try {
          await swSelf.registration.showNotification(title, options);
        } catch {
          const { actions: _ignoredActions, ...basicOptions } = options;
          await swSelf.registration.showNotification(title, basicOptions);
        }
        r.notified = true;
        await markReminderNotifiedInStore(r.key);
      } catch {
        // Notification permission not granted yet
      }
    }
  }

  scheduleInSwNextTimer(records);
}

swSelf.addEventListener('install', (event) => {
  event.waitUntil(swSelf.skipWaiting());
});

swSelf.addEventListener('activate', (event) => {
  event.waitUntil(checkAndShowDueReminders());
});

swSelf.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || !data.type) return;

  if (data.type === 'SYNC_REMINDERS' && Array.isArray(data.reminders)) {
    const incoming = data.reminders;
    event.waitUntil(
      (async () => {
        await saveRemindersToStore(incoming);
        await scheduleOsTriggers(incoming);
        await checkAndShowDueReminders();
      })()
    );
  } else if (data.type === 'CHECK_DUE_REMINDERS') {
    event.waitUntil(checkAndShowDueReminders());
  } else if (data.type === 'MARK_NOTIFIED' && data.key) {
    event.waitUntil(markReminderNotifiedInStore(data.key));
  } else if (data.type === 'TEST_MOBILE_NOTIFICATION') {
    const isTe = data.language === 'te';
    event.waitUntil(
      swSelf.registration.showNotification(
        isTe ? '💬 కస్టమర్ ఫాలో-అప్ టెస్ట్ మెసేజ్' : '💬 Customer Follow-up Test Message',
        {
          body: isTe
            ? 'ఇలా మీ కస్టమర్ రిమైండర్‌లు మొబైల్ పైన మెసేజ్‌లా వస్తాయి!'
            : 'Customer reminders will pop up on your phone screen just like this!',
          tag: 'hani-crm-test-notification',
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          vibrate: [250, 100, 250],
          renotify: true,
          requireInteraction: true,
        }
      )
    );
  }
});

swSelf.addEventListener('periodicsync', (event) => {
  if (event.tag === 'hani-crm-reminder-check') {
    event.waitUntil(checkAndShowDueReminders());
  }
});

swSelf.addEventListener('sync', (event) => {
  if (event.tag === 'hani-crm-reminder-check') {
    event.waitUntil(checkAndShowDueReminders());
  }
});

swSelf.addEventListener('notificationclick', (event) => {
  const notif = event.notification;
  const data = notif.data || {};
  notif.close();

  event.waitUntil(
    (async () => {
      const customerId = data.customerId || '';
      const mobile = data.mobile || '';
      const action = event.action || 'open';

      if (action === 'call' && mobile) {
        const cleanDigits = mobile.replace(/[^+\d]/g, '');
        if (cleanDigits) {
          try {
            await swSelf.clients.openWindow(`tel:${cleanDigits}`);
            return;
          } catch {
            // Fall through to app window focus
          }
        }
      }

      const windowClients = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      if (windowClients.length > 0) {
        const client = windowClients[0];
        await client.focus();
        if (customerId) {
          client.postMessage({
            type:
              action === 'call'
                ? 'CALL_REMINDER_CUSTOMER'
                : 'OPEN_REMINDER_CUSTOMER',
            customerId,
            mobile,
          });
        }
        return;
      }

      const targetUrl = customerId
        ? `/?customerId=${encodeURIComponent(customerId)}`
        : '/';
      await swSelf.clients.openWindow(targetUrl);
    })()
  );
});
