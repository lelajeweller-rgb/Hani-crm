import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

interface CapacitorAuthPlugin {
  signInWithGoogle?: (options?: {
    skipNativeAuth?: boolean;
    useCredentialManager?: boolean;
  }) => Promise<{
    credential?: { idToken?: string | null; accessToken?: string | null } | null;
  }>;
  signOut?: () => Promise<void>;
}

interface CapacitorGoogleAuthPlugin {
  signIn?: () => Promise<{
    authentication?: { idToken?: string | null } | null;
  }>;
  signOut?: () => Promise<void>;
}

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: <T>(name: string) => T;
  Plugins?: {
    FirebaseAuthentication?: CapacitorAuthPlugin;
    GoogleAuth?: CapacitorGoogleAuthPlugin;
  };
}

function getCapacitorRuntime(): CapacitorRuntime | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
}

function getCapPlugin<T>(
  cap: CapacitorRuntime | undefined,
  name: 'FirebaseAuthentication' | 'GoogleAuth'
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

interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setAuthReady(true);
      },
      (err) => {
        setAuthError(err.message || 'Authentication state error');
        setAuthReady(true);
      }
    );
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const cap = getCapacitorRuntime();
      const isNativeApk = Boolean(cap?.isNativePlatform?.());

      if (isNativeApk) {
        const firebaseAuthPlugin = getCapPlugin<CapacitorAuthPlugin>(
          cap,
          'FirebaseAuthentication'
        );
        if (typeof firebaseAuthPlugin?.signInWithGoogle === 'function') {
          let res;
          try {
            res = await firebaseAuthPlugin.signInWithGoogle({
              skipNativeAuth: true,
            });
          } catch (nativeErr) {
            const nativeMsg =
              nativeErr instanceof Error ? nativeErr.message : String(nativeErr || '');
            const isCancelled = /cancel|dismiss|12501/i.test(nativeMsg);
            const isCredentialManagerIssue =
              /credential|no provider|provider configuration|unsupported|reauth failed/i.test(
                nativeMsg
              );
            if (!isCancelled && isCredentialManagerIssue) {
              res = await firebaseAuthPlugin.signInWithGoogle({
                skipNativeAuth: true,
                useCredentialManager: false,
              });
            } else {
              throw nativeErr;
            }
          }
          const idToken = res?.credential?.idToken;
          if (!idToken) {
            throw new Error(
              'Google Sign-In did not return an ID token. Verify google-services.json and your Android debug SHA-1 fingerprint in Firebase Console.'
            );
          }
          const credential = GoogleAuthProvider.credential(
            idToken,
            res?.credential?.accessToken ?? null
          );
          await signInWithCredential(auth, credential);
          return;
        }

        const googleAuthPlugin = getCapPlugin<CapacitorGoogleAuthPlugin>(
          cap,
          'GoogleAuth'
        );
        if (typeof googleAuthPlugin?.signIn === 'function') {
          const res = await googleAuthPlugin.signIn();
          const idToken = res?.authentication?.idToken;
          if (!idToken) {
            throw new Error(
              'Google Sign-In did not return an ID token. Verify your Android SHA-1 fingerprint and Web Client ID in Firebase Console.'
            );
          }
          const credential = GoogleAuthProvider.credential(idToken);
          await signInWithCredential(auth, credential);
          return;
        }

        setAuthError(
          'APK Google Sign-In needs @capacitor-firebase/authentication plugin, google-services.json, and your debug SHA-1 added in Firebase Console.'
        );
        return;
      }

      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        /cancel|dismiss|12501/i.test(msg)
      ) {
        // User intentionally dismissed sign-in
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Popup was blocked by the browser. Please allow popups to sign in.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not authorized in Firebase Authentication → Authorized domains.'
        );
      } else if (
        code === 'auth/operation-not-supported-in-this-environment' ||
        /disallowed_useragent/i.test(msg)
      ) {
        setAuthError(
          'Android WebView blocks popup login. Install @capacitor-firebase/authentication with google-services.json & debug SHA-1, or open in Chrome.'
        );
      } else {
        setAuthError(msg || 'Google Sign-In failed');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const signOutUser = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const cap = getCapacitorRuntime();
      if (cap?.isNativePlatform?.()) {
        const firebaseAuthPlugin = getCapPlugin<CapacitorAuthPlugin>(
          cap,
          'FirebaseAuthentication'
        );
        await firebaseAuthPlugin?.signOut?.().catch(() => {});
        const googleAuthPlugin = getCapPlugin<CapacitorGoogleAuthPlugin>(
          cap,
          'GoogleAuth'
        );
        await googleAuthPlugin?.signOut?.().catch(() => {});
      }
      await signOut(auth);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign out failed');
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <FirebaseAuthContext.Provider
      value={{
        user,
        authReady,
        authLoading,
        authError,
        signInWithGoogle,
        signOutUser,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
};

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used within FirebaseProvider');
  }
  return ctx;
}
