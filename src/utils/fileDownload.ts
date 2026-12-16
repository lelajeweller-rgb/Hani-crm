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

interface CapacitorFilesystemPlugin {
  writeFile(options: {
    path: string;
    data: string;
    directory?: string;
    encoding?: string;
    recursive?: boolean;
  }): Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share(options: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }): Promise<{ activityType?: string }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: <T>(name: string) => T;
  Plugins?: {
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
  };
}

interface AndroidFileBridge {
  saveBase64File?: (filename: string, mimeType: string, base64Data: string) => void;
  saveFile?: (filename: string, mimeType: string, base64Data: string) => void;
  downloadFile?: (filename: string, mimeType: string, base64Data: string) => void;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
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

function getCapacitorPlugin<T>(
  cap: CapacitorGlobal | undefined,
  name: 'Filesystem' | 'Share'
): T | undefined {
  if (!cap) return undefined;
  const existing = cap.Plugins?.[name] as T | undefined;
  if (existing) return existing;
  if (cap.isPluginAvailable?.(name) && typeof cap.registerPlugin === 'function') {
    try {
      return cap.registerPlugin<T>(name);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function downloadFileBlob(
  blob: Blob,
  filename: string,
  mimeType?: string
): Promise<DownloadResult> {
  const effectiveMime =
    mimeType || blob.type || 'application/octet-stream';

  const win = window as unknown as {
    Capacitor?: CapacitorGlobal;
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
      bridgeFn.call(androidBridge, filename, effectiveMime, base64Data);
      return {
        ok: true,
        method: 'android-bridge',
        savedLocation: filename,
      };
    } catch (err) {
      return {
        ok: false,
        reason: 'error',
        errorMessage: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 2. Capacitor Native (Android / iOS APK)
  const cap = win.Capacitor;
  const isCapacitorNative = Boolean(cap?.isNativePlatform?.());

  if (isCapacitorNative) {
    const fs = getCapacitorPlugin<CapacitorFilesystemPlugin>(cap, 'Filesystem');
    const sharePlugin = getCapacitorPlugin<CapacitorSharePlugin>(cap, 'Share');

    if (fs) {
      try {
        const base64Data = await blobToBase64(blob);
        let savedToDocsPath: string | undefined;

        // Try saving a persistent copy into Documents/HaniCRM
        try {
          await fs.writeFile({
            path: `HaniCRM/${filename}`,
            data: base64Data,
            directory: 'DOCUMENTS',
            recursive: true,
          });
          savedToDocsPath = `Documents/HaniCRM/${filename}`;
        } catch {
          // Some Android versions restrict DOCUMENTS without legacy permission; CACHE + Share still works
        }

        if (sharePlugin) {
          const cached = await fs.writeFile({
            path: filename,
            data: base64Data,
            directory: 'CACHE',
            recursive: true,
          });
          try {
            await sharePlugin.share({
              title: filename,
              text: filename,
              url: cached.uri,
              files: [cached.uri],
              dialogTitle: filename,
            });
            return {
              ok: true,
              method: 'capacitor-share',
              savedLocation: savedToDocsPath || filename,
            };
          } catch (shareErr) {
            if (isUserCancelError(shareErr)) {
              if (savedToDocsPath) {
                return {
                  ok: true,
                  method: 'capacitor-documents',
                  savedLocation: savedToDocsPath,
                };
              }
              return { ok: false, reason: 'cancelled' };
            }
            if (savedToDocsPath) {
              return {
                ok: true,
                method: 'capacitor-documents',
                savedLocation: savedToDocsPath,
              };
            }
            throw shareErr;
          }
        }

        if (savedToDocsPath) {
          return {
            ok: true,
            method: 'capacitor-documents',
            savedLocation: savedToDocsPath,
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
  }

  // 3. Web Share API with File (works in modern Android WebView & standalone mobile PWAs)
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAndroidWebView = /; wv\b/i.test(ua);
  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  if (
    (isCapacitorNative || isAndroidWebView || isStandalonePwa) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const file = new File([blob], filename, { type: effectiveMime });
      const canShareFiles =
        typeof navigator.canShare === 'function'
          ? navigator.canShare({ files: [file] })
          : false;
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: filename,
        });
        return {
          ok: true,
          method: 'web-share',
          savedLocation: filename,
        };
      }
    } catch (err) {
      if (isUserCancelError(err)) {
        return { ok: false, reason: 'cancelled' };
      }
      // Fall through to check native APK status / browser download
    }
  }

  // Inside Capacitor APK without Filesystem plugin or Web Share support, <a download> on blob: silently does nothing
  if (isCapacitorNative) {
    return {
      ok: false,
      reason: 'apk_plugin_missing',
    };
  }

  // 4. Standard Browser Download (Desktop Chrome/Safari/Firefox, Android Chrome, TWA)
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();

    // Delay cleanup so Android Chrome & mobile DownloadManager can read the Blob URL before it is revoked
    window.setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      URL.revokeObjectURL(url);
    }, 60_000);

    return {
      ok: true,
      method: 'browser-download',
      savedLocation: filename,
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
    ? 'ఫైల్ డౌన్‌లోడ్ విఫలమైంది'
    : result.errorMessage || 'File download failed';
}

