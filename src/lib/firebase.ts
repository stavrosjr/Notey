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
const SILENT_REFRESH_COOLDOWN_MS = 15 * 60 * 1000;

// Strictly in-memory OAuth access token storage (never localStorage or sessionStorage).
let inMemoryDriveAccessToken: string | null = null;
let driveTokenExpiresAtMs: number | null = null;
let driveConnectionState: DriveConnectionState = 'disconnected';
let driveRefreshTimer: number | null = null;
let inFlightDriveRefresh: Promise<string | null> | null = null;
let lastSilentRefreshFailureAtMs: number | null = null;
let driveTokenListeners = new Set<(connected: boolean) => void>();
let driveStateListeners = new Set<(state: DriveConnectionState) => void>();
let nativeSocialInitialized = false;

export function isSilentDriveRefreshInCooldown(): boolean {
  if (lastSilentRefreshFailureAtMs === null) return false;
  return Date.now() - lastSilentRefreshFailureAtMs < SILENT_REFRESH_COOLDOWN_MS;
}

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
  // Web GIS token refreshes open popup windows even with prompt='none', so only renew automatically on native Android.
  if (!Capacitor.isNativePlatform()) return;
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
  lastSilentRefreshFailureAtMs = null;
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
  if (!inMemoryDriveAccessToken) return driveConnectionState !== 'needs_reconnect';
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
  if (options?.nextState === 'disconnected') {
    lastSilentRefreshFailureAtMs = null;
  }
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

  // On web, Google Identity Services tokenClient.requestAccessToken({ prompt: 'none' })
  // still spawns browser popup windows. Transition quietly to needs_reconnect so a popup
  // only ever opens when the user explicitly clicks Connect/Reconnect Google Drive.
  if (!Capacitor.isNativePlatform()) {
    clearDriveRefreshTimer();
    inMemoryDriveAccessToken = null;
    driveTokenExpiresAtMs = null;
    lastSilentRefreshFailureAtMs = Date.now();
    setDriveConnectionState('needs_reconnect');
    return null;
  }

  if (!options?.force && isSilentDriveRefreshInCooldown()) {
    if (driveConnectionState !== 'connected') {
      setDriveConnectionState('needs_reconnect');
    }
    return null;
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
      const token = await trySilentNativeDriveToken();
      if (token) {
        storeInMemoryDriveToken(token);
        return token;
      }

      lastSilentRefreshFailureAtMs = Date.now();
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
  lastSilentRefreshFailureAtMs = null;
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
