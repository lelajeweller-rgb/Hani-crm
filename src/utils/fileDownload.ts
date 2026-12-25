import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export type DownloadMethod =
  | 'capacitor-share'
  | 'capacitor-documents'
  | 'android-bridge'
  | 'web-share'
  | 'browser-download';

export type DownloadFailureReason =
  | 'cancelled'
  | 'apk_plugin_missing'
  | 'error';

export interface DownloadResult {
  ok: boolean;
  method?: DownloadMethod;
  savedLocation?: string;
  reason?: DownloadFailureReason;
  errorMessage?: string;
}

export interface DownloadOptions {
  /** Prefer native share sheet (useful on mobile browsers / in-app browsers where <a download> is blocked). */
  preferShare?: boolean;
}

interface AndroidFileBridge {
  saveBase64File?: (filename: string, mimeType: string, base64Data: string) => void;
  saveFile?: (filename: string, mimeType: string, base64Data: string) => void;
  downloadFile?: (filename: string, mimeType: string, base64Data: string) => void;
}

function sanitizeFilename(filename: string): string {
  const cleaned = filename.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.length > 0 ? cleaned : `export_${Date.now()}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer().then((arrayBuffer) => {
      const bytes = new Uint8Array(arrayBuffer);
      const chunkSize = 0x8000;
      let binary = '';
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode(...chunk);
      }
      return btoa(binary);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx >= 0) {
        resolve(result.slice(commaIdx + 1));
      } else {
        reject(new Error('Failed to encode file data'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file data'));
    reader.readAsDataURL(blob);
  });
}

function isUserCancelError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const name = err instanceof Error ? err.name : '';
  return (
    name === 'AbortError' ||
    /cancel|dismiss|abort/i.test(msg)
  );
}

function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function canUseNativeOrWebShare(): boolean {
  if (isNativeCapacitorApp()) return true;
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.share === 'function' && typeof File === 'function';
}

export async function downloadFileBlob(
  blob: Blob,
  filename: string,
  mimeType?: string,
  options?: DownloadOptions
): Promise<DownloadResult> {
  const safeFilename = sanitizeFilename(filename);
  const effectiveMime =
    mimeType || blob.type || 'application/octet-stream';

  const win = window as unknown as {
    AndroidAPI?: AndroidFileBridge;
  };

  // 1. Custom Android WebView bridge if present
  const androidBridge = win.AndroidAPI;
  const bridgeFn =
    androidBridge?.saveBase64File ||
    androidBridge?.saveFile ||
    androidBridge?.downloadFile;
  if (typeof bridgeFn === 'function') {
    try {
      const base64Data = await blobToBase64(blob);
      bridgeFn.call(androidBridge, safeFilename, effectiveMime, base64Data);
      return {
        ok: true,
        method: 'android-bridge',
        savedLocation: safeFilename,
      };
    } catch (err) {
      return {
        ok: false,
        reason: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 2. Capacitor Native (Android / iOS APK) using direct Capacitor 8 plugin imports
  if (isNativeCapacitorApp()) {
    try {
      const base64Data = await blobToBase64(blob);

      // Write to Cache first: always writable on Android 7–16 without runtime storage permissions
      const cached = await Filesystem.writeFile({
        path: safeFilename,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });

      const fileUri = cached.uri;

      // Open native Share sheet with ONLY `files` (do NOT mix `text` + `url` + `files` on Android SharePlugin v8)
      if (fileUri) {
        try {
          await Share.share({
            title: safeFilename,
            files: [fileUri],
            dialogTitle: safeFilename,
          });
          return {
            ok: true,
            method: 'capacitor-share',
            savedLocation: safeFilename,
          };
        } catch (shareErr) {
          if (isUserCancelError(shareErr)) {
            return { ok: false, reason: 'cancelled' };
          }
          // Fall through to try saving a persistent copy in Documents
        }
      }

      // Fallback: save copy inside Documents/HaniCRM
      try {
        await Filesystem.writeFile({
          path: `HaniCRM/${safeFilename}`,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true,
        });
        return {
          ok: true,
          method: 'capacitor-documents',
          savedLocation: `Documents/HaniCRM/${safeFilename}`,
        };
      } catch (docErr) {
        return {
          ok: false,
          reason: 'error',
          errorMessage: docErr instanceof Error ? docErr.message : String(docErr),
        };
      }
    } catch (err) {
      return {
        ok: false,
        reason: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 3. Web Share API with File (synchronously before any await to preserve mobile user gesture)
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAndroidWebView = /; wv\b/i.test(ua);
  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);
  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  const shouldTryWebShare =
    Boolean(options?.preferShare) ||
    isAndroidWebView ||
    isIosDevice ||
    isStandalonePwa;

  if (
    shouldTryWebShare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const file = new File([blob], safeFilename, { type: effectiveMime });
      const canShareFiles =
        typeof navigator.canShare === 'function'
          ? navigator.canShare({ files: [file] })
          : true;
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: safeFilename,
        });
        return {
          ok: true,
          method: 'web-share',
          savedLocation: safeFilename,
        };
      }
    } catch (err) {
      if (isUserCancelError(err)) {
        return { ok: false, reason: 'cancelled' };
      }
      // Fall through to standard browser download
    }
  }

  // 4. Standard Browser Download (Desktop browsers, Android Chrome, TWA)
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeFilename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();

    // Keep Blob URL alive long enough for Android Chrome DownloadManager to read it
    window.setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      URL.revokeObjectURL(url);
    }, 60_000);

    return {
      ok: true,
      method: 'browser-download',
      savedLocation: safeFilename,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

export function getDownloadErrorMessage(
  result: DownloadResult,
  language: 'en' | 'te'
): string | null {
  if (result.ok) return null;
  if (result.reason === 'cancelled') return null;
  if (result.reason === 'apk_plugin_missing') {
    return language === 'te'
      ? 'Android APKలో ఫైల్ సేవ్ కావడానికి @capacitor/filesystem & @capacitor/share ప్లగిన్‌లతో APK రీబిల్డ్ చేయాలి (లేదా Chrome బ్రౌజర్‌లో డౌన్‌లోడ్ చేయండి).'
      : 'Android APK needs @capacitor/filesystem & @capacitor/share plugins to save files. Rebuild APK with those plugins, or download in Chrome.';
  }
  return language === 'te'
    ? result.errorMessage
      ? `ఫైల్ డౌన్‌లోడ్ విఫలమైంది: ${result.errorMessage}`
      : 'ఫైల్ డౌన్‌లోడ్ విఫలమైంది'
    : result.errorMessage || 'File download failed';
}
