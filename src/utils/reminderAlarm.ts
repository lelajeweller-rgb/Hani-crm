// Dual-engine Reminder Alarm (Unlocked HTML5 WAV Audio + Web Audio API fallback + Vibration + PWA Background Notifications)
import type { Customer, Language } from '../types';

let sharedAudioCtx: AudioContext | null = null;
let alarmAudioEl: HTMLAudioElement | null = null;
let alarmWavUrl: string | null = null;
let audioElUnlocked = false;
let alarmIntervalId: number | null = null;
let alarmTimeoutId: number | null = null;
let globalUnlockAttached = false;

/**
 * Generates a crisp, loud-and-clear two-burst bell alarm WAV in memory (22050 Hz, 16-bit mono).
 */
function buildAlarmWavUrl(): string {
  if (alarmWavUrl) return alarmWavUrl;

  const sampleRate = 22050;
  const durationSec = 1.35;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard PCM WAV header
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Bell notes across two crisp alarm bursts
  const notes = [
    { start: 0.0, dur: 0.24, freq: 880.0 },
    { start: 0.13, dur: 0.26, freq: 1174.66 },
    { start: 0.26, dur: 0.36, freq: 1318.51 },
    { start: 0.68, dur: 0.24, freq: 880.0 },
    { start: 0.81, dur: 0.26, freq: 1174.66 },
    { start: 0.94, dur: 0.4, freq: 1318.51 },
  ];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    for (const n of notes) {
      if (t >= n.start && t <= n.start + n.dur) {
        const dt = t - n.start;
        const attack = Math.min(1, dt / 0.012);
        const decay = Math.exp(-dt * 7.5);
        const env = attack * decay;
        const fundamental = Math.sin(2 * Math.PI * n.freq * dt);
        const harmonic = 0.35 * Math.sin(2 * Math.PI * (n.freq * 2) * dt);
        sample += (fundamental + harmonic) * env * 0.42;
      }
    }

    const clamped = Math.max(-0.98, Math.min(0.98, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  alarmWavUrl = URL.createObjectURL(blob);
  return alarmWavUrl;
}

function getAlarmAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!alarmAudioEl) {
    try {
      alarmAudioEl = new Audio(buildAlarmWavUrl());
      alarmAudioEl.preload = 'auto';
      alarmAudioEl.volume = 0.95;
    } catch {
      return null;
    }
  }
  return alarmAudioEl;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks both Web Audio Context and HTML5 Audio Element inside a user gesture
 * so scheduled background/timer alarms work reliably on Android & desktop browsers.
 */
export async function unlockAudioEngine(): Promise<boolean> {
  let unlocked = false;

  const ctx = getAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state === 'running') {
        unlocked = true;
      }
    } catch {
      // Ignore
    }
  }

  const el = getAlarmAudioElement();
  if (el && !audioElUnlocked) {
    try {
      const prevVol = el.volume;
      el.muted = true;
      el.volume = 0;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise;
      }
      el.pause();
      el.currentTime = 0;
      el.muted = false;
      el.volume = prevVol;
      audioElUnlocked = true;
      unlocked = true;
    } catch {
      el.muted = false;
      el.volume = 0.95;
    }
  } else if (audioElUnlocked) {
    unlocked = true;
  }

  return unlocked;
}

/**
 * Keeps lightweight listeners ready so if mobile Chrome suspends audio in the background,
 * the next tap immediately re-unlocks it.
 */
export function setupGlobalAudioUnlock(): () => void {
  if (typeof window === 'undefined' || globalUnlockAttached) {
    return () => {};
  }
  globalUnlockAttached = true;

  const handleUnlock = () => {
    const needsCtxResume = !sharedAudioCtx || sharedAudioCtx.state !== 'running';
    if (needsCtxResume || !audioElUnlocked) {
      void unlockAudioEngine();
    }
  };

  const events: Array<keyof WindowEventMap> = [
    'pointerdown',
    'touchstart',
    'click',
    'keydown',
  ];

  events.forEach((evt) =>
    window.addEventListener(evt, handleUnlock, { capture: true, passive: true })
  );

  return () => {
    events.forEach((evt) => window.removeEventListener(evt, handleUnlock, true));
    globalUnlockAttached = false;
  };
}

function scheduleBellNote(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number
) {
  const t0 = ctx.currentTime + startOffsetSec;
  const oscPrimary = ctx.createOscillator();
  const oscHarmonic = ctx.createOscillator();
  const gain = ctx.createGain();

  oscPrimary.type = 'triangle';
  oscPrimary.frequency.setValueAtTime(freq, t0);

  oscHarmonic.type = 'sine';
  oscHarmonic.frequency.setValueAtTime(freq * 2, t0);

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0008, t0 + durationSec);

  const harmonicGain = ctx.createGain();
  harmonicGain.gain.setValueAtTime(0.35, t0);

  oscPrimary.connect(gain);
  oscHarmonic.connect(harmonicGain);
  harmonicGain.connect(gain);
  gain.connect(ctx.destination);

  oscPrimary.start(t0);
  oscHarmonic.start(t0);
  oscPrimary.stop(t0 + durationSec + 0.02);
  oscHarmonic.stop(t0 + durationSec + 0.02);
}

async function playViaWebAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }

    scheduleBellNote(ctx, 880, 0.0, 0.26, 0.34);
    scheduleBellNote(ctx, 1174.66, 0.13, 0.28, 0.38);
    scheduleBellNote(ctx, 1318.51, 0.26, 0.38, 0.4);

    scheduleBellNote(ctx, 880, 0.68, 0.26, 0.32);
    scheduleBellNote(ctx, 1174.66, 0.81, 0.28, 0.36);
    scheduleBellNote(ctx, 1318.51, 0.94, 0.42, 0.38);

    return true;
  } catch {
    return false;
  }
}

/**
 * Plays a crisp, clearly audible reminder alarm ring using HTML5 WAV Audio first,
 * falling back to Web Audio oscillators if needed.
 */
export async function playAlarmRingOnce(withVibration = true): Promise<boolean> {
  if (withVibration && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([280, 120, 280]);
    } catch {
      // Ignore vibration blocks
    }
  }

  const el = getAlarmAudioElement();
  if (el) {
    try {
      el.muted = false;
      el.volume = 0.95;
      el.currentTime = 0;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        await p;
      }
      audioElUnlocked = true;
      return true;
    } catch {
      // Fall through to Web Audio fallback
    }
  }

  return playViaWebAudio();
}

export function stopAlarmLoop(): void {
  if (alarmIntervalId !== null) {
    window.clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
  if (alarmTimeoutId !== null) {
    window.clearTimeout(alarmTimeoutId);
    alarmTimeoutId = null;
  }
  if (alarmAudioEl) {
    try {
      alarmAudioEl.pause();
      alarmAudioEl.currentTime = 0;
    } catch {
      // Ignore
    }
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
}

/**
 * Starts a repeating reminder alarm loop (rings every 2.5s for up to 60s)
 * until dismissed, snoozed, or auto-stopped.
 */
export function startAlarmLoop(onAutoStop?: () => void): void {
  stopAlarmLoop();
  void playAlarmRingOnce(true);

  alarmIntervalId = window.setInterval(() => {
    void playAlarmRingOnce(true);
  }, 2500);

  // Safety auto-stop after 60 seconds if unattended
  alarmTimeoutId = window.setTimeout(() => {
    stopAlarmLoop();
    onAutoStop?.();
  }, 60000);
}

export type NotificationPermState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface AndroidNotificationBridge {
  showNotification?: (title: string, message: string) => void;
}

declare global {
  interface Window {
    AndroidAPI?: AndroidNotificationBridge;
  }
}

export function hasAndroidNotificationBridge(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return typeof window.AndroidAPI?.showNotification === 'function';
  } catch {
    return false;
  }
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNotificationPermissionStatus(): NotificationPermState {
  if (hasAndroidNotificationBridge()) {
    return 'granted';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestReminderNotificationPermission(): Promise<NotificationPermState> {
  if (hasAndroidNotificationBridge()) {
    return 'granted';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

interface BackgroundReminderRecord {
  key: string;
  customerId: string;
  customerName: string;
  accountNumber: string;
  mobile: string;
  reminderAt: string;
  reminderTs: number;
  reminderNote: string;
  language: Language;
  notified: boolean;
}

interface ExtendedSWNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
  timestamp?: number;
  actions?: Array<{ action: string; title: string }>;
  showTrigger?: unknown;
}

const IDB_NAME = 'hani-crm-reminders-db';
const IDB_VERSION = 1;
const IDB_STORE = 'reminders';

function openBackgroundReminderDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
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

async function persistRemindersInIdb(records: BackgroundReminderRecord[]): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openBackgroundReminderDb();
    const activeDb = db;
    const existing = await new Promise<BackgroundReminderRecord[]>((resolve) => {
      const tx = activeDb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve((req.result as BackgroundReminderRecord[]) || []);
      req.onerror = () => resolve([]);
    });
    const prevByKey = new Map(existing.map((r) => [r.key, r]));

    await new Promise<void>((resolve, reject) => {
      const tx = activeDb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.clear();
      for (const item of records) {
        const prev = prevByKey.get(item.key);
        store.put({
          ...item,
          notified: Boolean(prev?.notified || item.notified),
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IDB errors
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

export async function markReminderNotifiedInBackground(key: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openBackgroundReminderDb();
    const activeDb = db;
    await new Promise<void>((resolve) => {
      const tx = activeDb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as BackgroundReminderRecord | undefined;
        if (rec) {
          rec.notified = true;
          store.put(rec);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  } finally {
    try {
      db?.close();
    } catch {}
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const targetSw = reg?.active || navigator.serviceWorker.controller;
      targetSw?.postMessage({ type: 'MARK_NOTIFIED', key });
    }
  } catch {
    // Ignore
  }
}

/**
 * Syncs customer reminders to IndexedDB + active Service Worker + OS Notification Triggers + Periodic Sync
 * so reminders arrive automatically on the phone screen like normal SMS/messages.
 */
export async function syncRemindersToBackground(
  customers: Customer[],
  language: Language
): Promise<void> {
  if (typeof window === 'undefined') return;

  const records: BackgroundReminderRecord[] = [];
  for (const c of customers) {
    if (c.isArchived || !c.reminderAt) continue;
    const ts = new Date(c.reminderAt).getTime();
    if (isNaN(ts)) continue;
    records.push({
      key: `${c.id}_${c.reminderAt}`,
      customerId: c.id,
      customerName: c.name,
      accountNumber: c.accountNumber || '',
      mobile: c.mobile || '',
      reminderAt: c.reminderAt,
      reminderTs: ts,
      reminderNote: c.reminderNote || '',
      language,
      notified: false,
    });
  }

  await persistRemindersInIdb(records);

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;

    const targetSw =
      reg.active || reg.waiting || reg.installing || navigator.serviceWorker.controller;
    targetSw?.postMessage({
      type: 'SYNC_REMINDERS',
      reminders: records,
      language,
    });

    const hasGrantedNotif =
      typeof Notification !== 'undefined' && Notification.permission === 'granted';
    if (!hasGrantedNotif) return;

    // Register Periodic Background Sync when browser grants permission
    const periodicReg = reg as ServiceWorkerRegistration & {
      periodicSync?: {
        register(tag: string, options?: { minInterval: number }): Promise<void>;
      };
      sync?: {
        register(tag: string): Promise<void>;
      };
    };

    if (periodicReg.periodicSync) {
      try {
        await periodicReg.periodicSync.register('hani-crm-reminder-check', {
          minInterval: 15 * 60 * 1000,
        });
      } catch {
        // Periodic sync not permitted or unsupported
      }
    }

    if (periodicReg.sync) {
      try {
        await periodicReg.sync.register('hani-crm-reminder-check');
      } catch {
        // Ignore
      }
    }
  } catch {
    // Ignore SW errors
  }
}

export async function triggerReminderSystemNotification(
  title: string,
  body: string,
  tag: string,
  meta?: {
    customerId?: string;
    mobile?: string;
    language?: Language;
  }
): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const safeTitle = String(title || 'HANI CRM').trim() || 'HANI CRM';
  const safeBody =
    String(body || '').trim() ||
    (meta?.language === 'te'
      ? 'కస్టమర్ ఫాలో-అప్ రిమైండర్ సమయం అయింది.'
      : 'Customer follow-up reminder.');

  if (hasAndroidNotificationBridge()) {
    try {
      window.AndroidAPI!.showNotification!(safeTitle, safeBody);
      void markReminderNotifiedInBackground(tag);
      return true;
    } catch {
      // Fall back to standard browser/PWA notifications below
    }
  }

  if (!('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const isTe = meta?.language === 'te';
  const swOptions: ExtendedSWNotificationOptions = {
    body: safeBody,
    tag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    vibrate: [280, 120, 280, 120, 360],
    renotify: true,
    requireInteraction: true,
    data: {
      customerId: meta?.customerId || '',
      mobile: meta?.mobile || '',
      key: tag,
    },
    actions: meta?.customerId
      ? [
          { action: 'call', title: isTe ? '📞 కాల్ చేయి' : '📞 Call Now' },
          { action: 'open', title: isTe ? 'వివరాలు చూడు' : 'Open Card' },
        ]
      : undefined,
  };

  void markReminderNotifiedInBackground(tag);

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        try {
          await reg.showNotification(safeTitle, swOptions);
          return true;
        } catch {
          const { actions: _ignoredActions, ...basicOptions } = swOptions;
          await reg.showNotification(safeTitle, basicOptions);
          return true;
        }
      }
    }
  } catch {
    // Fallback to window Notification below
  }

  try {
    const notif = new Notification(safeTitle, {
      body: safeBody,
      tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      requireInteraction: true,
    });
    notif.onclick = () => {
      window.focus();
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function sendTestMobileNotification(
  language: Language
): Promise<'sent' | 'denied' | 'unsupported' | 'iframe'> {
  if (typeof window === 'undefined') {
    return 'unsupported';
  }
  const isTe = language === 'te';
  const testTitle = isTe ? '💬 HANI CRM టెస్ట్ మెసేజ్' : '💬 HANI CRM Test Message';
  const testBody = isTe
    ? 'ఇలా మీ కస్టమర్ రిమైండర్‌లు మొబైల్ పైన మెసేజ్‌లా వస్తాయి!'
    : 'Customer reminders will pop up on your phone screen just like this!';

  if (hasAndroidNotificationBridge()) {
    const sentViaAndroid = await triggerReminderSystemNotification(
      testTitle,
      testBody,
      `hani-crm-test-${Date.now()}`,
      { language }
    );
    return sentViaAndroid ? 'sent' : 'denied';
  }

  if (!('Notification' in window)) {
    return 'unsupported';
  }
  if (isRunningInIframe()) {
    return 'iframe';
  }
  let perm: NotificationPermState = Notification.permission;
  if (perm === 'default') {
    perm = await requestReminderNotificationPermission();
  }
  if (perm !== 'granted') {
    return 'denied';
  }

  const sent = await triggerReminderSystemNotification(
    testTitle,
    testBody,
    `hani-crm-test-${Date.now()}`,
    { language }
  );
  return sent ? 'sent' : 'denied';
}
