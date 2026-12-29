import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { DRIVE_AUTO_CONNECT_STORAGE_PREFIX, DRIVE_SCOPE } from './constants';

const typedFirebaseConfig = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
};

const env = import.meta.env;
const resolvedFirebaseConfig = {
  ...typedFirebaseConfig,
  apiKey: env.VITE_FIREBASE_API_KEY?.trim() || typedFirebaseConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || typedFirebaseConfig.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID?.trim() || typedFirebaseConfig.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || typedFirebaseConfig.storageBucket,
  messagingSenderId:
    env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || typedFirebaseConfig.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID?.trim() || typedFirebaseConfig.appId,
};

export const NOTEY_PROJECT_ID: string = resolvedFirebaseConfig.projectId;
export const NOTEY_FIRESTORE_DB_ID: string =
  env.VITE_NOTEY_FIRESTORE_DB_ID?.trim() ||
  typedFirebaseConfig.firestoreDatabaseId ||
  'notey-vault';

const app = initializeApp(resolvedFirebaseConfig);

export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  NOTEY_FIRESTORE_DB_ID
);

export const auth = getAuth(app);

export type DriveConnectionState =
  | 'disconnected'
  | 'reconnecting'
  | 'connected'
  | 'needs_reconnect';

const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GIS_TIMEOUT_MS = 3500;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; login_hint?: string; hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
        };
      };
    };
  }
}

// Strictly in-memory OAuth access token storage (never localStorage or sessionStorage).
let inMemoryDriveAccessToken: string | null = null;
let driveTokenExpiresAtMs: number | null = null;
let driveConnectionState: DriveConnectionState = 'disconnected';
let driveRefreshTimer: number | null = null;
let inFlightDriveRefresh: Promise<string | null> | null = null;
let gisScriptPromise: Promise<boolean> | null = null;
let driveTokenListeners = new Set<(connected: boolean) => void>();
let driveStateListeners = new Set<(state: DriveConnectionState) => void>();
let nativeSocialInitialized = false;

function getDriveAutoConnectKey(uid: string): string {
  return `${DRIVE_AUTO_CONNECT_STORAGE_PREFIX}${uid}`;
}

/**
 * Per-device boolean preference remembering whether the user opted into Drive auto-connect.
 * Never stores tokens or credentials.
 */
export function readDriveAutoConnectPreference(uid: string): boolean | null {
  try {
    const val = window.localStorage.getItem(getDriveAutoConnectKey(uid));
    if (val === '1') return true;
    if (val === '0') return false;
    return null;
  } catch {
    return null;
  }
}

export function writeDriveAutoConnectPreference(uid: string, enabled: boolean): void {
  try {
    window.localStorage.setItem(getDriveAutoConnectKey(uid), enabled ? '1' : '0');
  } catch {
    // Ignore storage quota or restricted webview errors.
  }
}

export function shouldAutoReconnectDrive(uid: string, hasSavedFolderId: boolean): boolean {
  const pref = readDriveAutoConnectPreference(uid);
  if (pref !== null) return pref;
  return hasSavedFolderId;
}

function clearDriveRefreshTimer(): void {
  if (driveRefreshTimer !== null) {
    window.clearTimeout(driveRefreshTimer);
    driveRefreshTimer = null;
  }
}

function notifyDriveTokenState(): void {
  const connected = driveConnectionState === 'connected' && Boolean(inMemoryDriveAccessToken);
  driveTokenListeners.forEach((fn) => fn(connected));
  driveStateListeners.forEach((fn) => fn(driveConnectionState));
}

function setDriveConnectionState(next: DriveConnectionState): void {
  if (driveConnectionState === next) return;
  driveConnectionState = next;
  notifyDriveTokenState();
}

function scheduleProactiveDriveRefresh(): void {
  clearDriveRefreshTimer();
  if (!inMemoryDriveAccessToken || !driveTokenExpiresAtMs) return;
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  if (readDriveAutoConnectPreference(uid) === false) return;

  const delay = Math.max(30_000, driveTokenExpiresAtMs - REFRESH_MARGIN_MS - Date.now());
  driveRefreshTimer = window.setTimeout(() => {
    driveRefreshTimer = null;
    if (!auth.currentUser) return;
    if (readDriveAutoConnectPreference(auth.currentUser.uid) === false) return;
    void refreshGoogleDriveAccessSilently({ keepConnectedOnFailure: false });
  }, delay);
}

function storeInMemoryDriveToken(token: string, expiresInSeconds?: number | string | null): void {
  const parsedSec =
    typeof expiresInSeconds === 'number'
      ? expiresInSeconds
      : typeof expiresInSeconds === 'string'
        ? Number(expiresInSeconds)
        : NaN;
  const ttlMs =
    Number.isFinite(parsedSec) && parsedSec > 60 ? parsedSec * 1000 : DEFAULT_TOKEN_TTL_MS;

  inMemoryDriveAccessToken = token;
  driveTokenExpiresAtMs = Date.now() + ttlMs;
  driveConnectionState = 'connected';
  if (auth.currentUser?.uid) {
    writeDriveAutoConnectPreference(auth.currentUser.uid, true);
  }
  scheduleProactiveDriveRefresh();
  notifyDriveTokenState();
}

export function subscribeDriveConnection(listener: (connected: boolean) => void): () => void {
  driveTokenListeners.add(listener);
  listener(driveConnectionState === 'connected' && Boolean(inMemoryDriveAccessToken));
  return () => {
    driveTokenListeners.delete(listener);
  };
}

export function subscribeDriveState(listener: (state: DriveConnectionState) => void): () => void {
  driveStateListeners.add(listener);
  listener(driveConnectionState);
  return () => {
    driveStateListeners.delete(listener);
  };
}

export function getDriveConnectionState(): DriveConnectionState {
  return driveConnectionState;
}

export function getInMemoryDriveToken(): string | null {
  return inMemoryDriveAccessToken;
}

export function isDriveTokenExpiringSoon(marginMs = REFRESH_MARGIN_MS): boolean {
  if (!inMemoryDriveAccessToken) return true;
  if (!driveTokenExpiresAtMs) return false;
  return Date.now() >= driveTokenExpiresAtMs - marginMs;
}

export function clearInMemoryDriveToken(options?: {
  nextState?: DriveConnectionState;
  disableAutoConnect?: boolean;
}): void {
  clearDriveRefreshTimer();
  inMemoryDriveAccessToken = null;
  driveTokenExpiresAtMs = null;
  if (options?.disableAutoConnect && auth.currentUser?.uid) {
    writeDriveAutoConnectPreference(auth.currentUser.uid, false);
  }
  driveConnectionState = options?.nextState ?? 'disconnected';
  notifyDriveTokenState();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('the client is offline')) {
      console.error('Please check your Firebase configuration for database:', NOTEY_FIRESTORE_DB_ID);
    }
  }
}

void testConnection();

async function ensureNativeSocialLogin(): Promise<void> {
  if (nativeSocialInitialized) return;
  const webClientId =
    (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim() ||
    firebaseConfig.oAuthClientId;

  await SocialLogin.initialize({
    google: {
      webClientId,
      skipAuthOnlyAuthorizationAfterSignIn: true,
    },
  });
  nativeSocialInitialized = true;
}

function formatNativeAuthError(err: unknown): Error {
  if (err && typeof err === 'object') {
    const e = err as {
      code?: string;
      message?: string;
      errorMessage?: string;
      data?: unknown;
      cause?: unknown;
    };
    const code = typeof e.code === 'string' && e.code.trim() ? e.code.trim() : '';
    const message =
      (typeof e.message === 'string' && e.message.trim()) ||
      (typeof e.errorMessage === 'string' && e.errorMessage.trim()) ||
      '';
    const causeMsg =
      e.cause instanceof Error
        ? e.cause.message
        : typeof e.cause === 'string'
          ? e.cause
          : '';
    const parts: string[] = [];
    if (code) parts.push(`[${code}]`);
    if (message) parts.push(message);
    if (causeMsg && causeMsg !== message) parts.push(`(${causeMsg})`);
    if (parts.length > 0) {
      return new Error(parts.join(' '));
    }
    try {
      return new Error(JSON.stringify(err));
    } catch {
      return new Error(String(err));
    }
  }
  return new Error(String(err));
}

/**
 * Initial Google Sign-In strictly limited to ['email', 'profile'] scopes.
 * Does NOT request Google Drive scope until the user explicitly connects Drive.
 */
export async function signInWithGoogleIdentity(): Promise<User> {
  if (Capacitor.isNativePlatform()) {
    await ensureNativeSocialLogin();
    let res;
    try {
      res = await SocialLogin.login({
        provider: 'google',
        options: {
          scopes: ['email', 'profile'],
          filterByAuthorizedAccounts: false,
        },
      });
    } catch (err: unknown) {
      throw formatNativeAuthError(err);
    }
    const result = res.result as { idToken?: string | null };
    if (!result?.idToken) {
      throw new Error('Google sign-in did not return an ID token.');
    }
    const credential = GoogleAuthProvider.credential(result.idToken);
    try {
      const signedIn = await signInWithCredential(auth, credential);
      return signedIn.user;
    } catch (err: unknown) {
      throw formatNativeAuthError(err);
    }
  }

  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, provider);
      throw new Error('Redirecting to Google Sign-In…');
    }
    throw err;
  }
}

function getWebOAuthClientId(): string {
  return (
    (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim() ||
    firebaseConfig.oAuthClientId ||
    ''
  );
}

function loadGisScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.oauth2?.initTokenClient) return Promise.resolve(true);
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient)), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      window.setTimeout(() => resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient)), GIS_TIMEOUT_MS);
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    const timer = window.setTimeout(() => resolve(false), GIS_TIMEOUT_MS);
    script.onload = () => {
      window.clearTimeout(timer);
      resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient));
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      gisScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

async function trySilentWebDriveToken(): Promise<{ token: string; expiresIn?: number | string } | null> {
  const clientId = getWebOAuthClientId();
  const email = auth.currentUser?.email || '';
  if (!clientId || !email) return null;

  const loaded = await loadGisScript();
  const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient;
  if (!loaded || !initTokenClient) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: { token: string; expiresIn?: number | string } | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(null), GIS_TIMEOUT_MS);

    try {
      const tokenClient = initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        hint: email,
        callback: (response) => {
          if (response?.access_token && !response.error) {
            finish({ token: response.access_token, expiresIn: response.expires_in });
          } else {
            finish(null);
          }
        },
        error_callback: () => {
          finish(null);
        },
      });
      tokenClient.requestAccessToken({ prompt: 'none', login_hint: email });
    } catch {
      finish(null);
    }
  });
}

async function trySilentNativeDriveToken(): Promise<string | null> {
  try {
    await ensureNativeSocialLogin();
    try {
      const firstCheck = await SocialLogin.getAuthorizationCode({ provider: 'google' });
      const existingToken =
        typeof firstCheck?.accessToken === 'string' && firstCheck.accessToken.trim()
          ? firstCheck.accessToken.trim()
          : null;
      if (existingToken) {
        return existingToken;
      }
    } catch {
      // Fall through to refresh() in case only the cached ID token expired.
    }

    await SocialLogin.refresh({
      provider: 'google',
      options: {
        scopes: ['email', 'profile', DRIVE_SCOPE],
      },
    });

    const afterRefresh = await SocialLogin.getAuthorizationCode({ provider: 'google' });
    const refreshedToken =
      typeof afterRefresh?.accessToken === 'string' && afterRefresh.accessToken.trim()
        ? afterRefresh.accessToken.trim()
        : null;
    return refreshedToken;
  } catch {
    return null;
  }
}

/**
 * Single-flight silent Google Drive token refresh for app launch, resume,
 * proactive expiry renewal, and transparent 401 retries.
 * Never shows intrusive error toasts or stores tokens outside memory.
 */
export async function refreshGoogleDriveAccessSilently(options?: {
  force?: boolean;
  keepConnectedOnFailure?: boolean;
}): Promise<string | null> {
  if (!auth.currentUser) {
    clearInMemoryDriveToken({ nextState: 'disconnected' });
    return null;
  }

  if (!options?.force && inMemoryDriveAccessToken && !isDriveTokenExpiringSoon(60_000)) {
    return inMemoryDriveAccessToken;
  }

  if (inFlightDriveRefresh) {
    return inFlightDriveRefresh;
  }

  const hadToken = Boolean(inMemoryDriveAccessToken);
  if (!hadToken) {
    setDriveConnectionState('reconnecting');
  }

  inFlightDriveRefresh = (async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        const token = await trySilentNativeDriveToken();
        if (token) {
          storeInMemoryDriveToken(token);
          return token;
        }
      } else {
        const res = await trySilentWebDriveToken();
        if (res?.token) {
          storeInMemoryDriveToken(res.token, res.expiresIn);
          return res.token;
        }
      }

      if (!options?.keepConnectedOnFailure || !hadToken) {
        clearDriveRefreshTimer();
        inMemoryDriveAccessToken = null;
        driveTokenExpiresAtMs = null;
        setDriveConnectionState('needs_reconnect');
      }
      return null;
    } finally {
      inFlightDriveRefresh = null;
    }
  })();

  return inFlightDriveRefresh;
}

/**
 * Requests https://www.googleapis.com/auth/drive.file when the user taps Connect/Reconnect.
 * Skips forced prompt='consent' on web so previously authorized accounts reconnect in one tap.
 * Access token stays strictly in memory.
 */
export async function connectGoogleDriveAccess(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    await ensureNativeSocialLogin();
    let res;
    try {
      res = await SocialLogin.login({
        provider: 'google',
        options: {
          scopes: ['email', 'profile', DRIVE_SCOPE],
          filterByAuthorizedAccounts: true,
        },
      });
    } catch {
      res = await SocialLogin.login({
        provider: 'google',
        options: {
          scopes: ['email', 'profile', DRIVE_SCOPE],
        },
      });
    }
    const result = res.result as { accessToken?: { token?: string } | string | null };
    const token =
      typeof result?.accessToken === 'string'
        ? result.accessToken
        : result?.accessToken?.token || null;
    if (!token) {
      throw new Error('Google Drive access was not granted.');
    }
    storeInMemoryDriveToken(token);
    return token;
  }

  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  if (auth.currentUser?.email) {
    provider.setCustomParameters({ login_hint: auth.currentUser.email });
  }

  const result = auth.currentUser
    ? await reauthenticateWithPopup(auth.currentUser, provider)
    : await signInWithPopup(auth, provider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Drive access token.');
  }
  storeInMemoryDriveToken(credential.accessToken);
  return credential.accessToken;
}

export async function signOutNotey(): Promise<void> {
  clearInMemoryDriveToken({ nextState: 'disconnected' });
  if (Capacitor.isNativePlatform()) {
    try {
      await SocialLogin.logout({ provider: 'google' });
    } catch {
      // Ignore native logout failures if session already ended.
    }
  }
  await signOut(auth);
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearInMemoryDriveToken({ nextState: 'disconnected' });
    }
    callback(user);
  });
}
