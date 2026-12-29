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
import { DRIVE_SCOPE } from './constants';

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

// Strictly in-memory OAuth access token storage (never localStorage or sessionStorage).
let inMemoryDriveAccessToken: string | null = null;
let driveTokenListeners = new Set<(connected: boolean) => void>();
let nativeSocialInitialized = false;

function notifyDriveTokenState() {
  const connected = Boolean(inMemoryDriveAccessToken);
  driveTokenListeners.forEach((fn) => fn(connected));
}

export function subscribeDriveConnection(listener: (connected: boolean) => void): () => void {
  driveTokenListeners.add(listener);
  listener(Boolean(inMemoryDriveAccessToken));
  return () => {
    driveTokenListeners.delete(listener);
  };
}

export function getInMemoryDriveToken(): string | null {
  return inMemoryDriveAccessToken;
}

export function clearInMemoryDriveToken(): void {
  inMemoryDriveAccessToken = null;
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

/**
 * Requests https://www.googleapis.com/auth/drive.file ONLY when explicitly
 * connecting Google Drive. Access token stays strictly in memory.
 */
export async function connectGoogleDriveAccess(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    await ensureNativeSocialLogin();
    const res = await SocialLogin.login({
      provider: 'google',
      options: {
        scopes: ['email', 'profile', DRIVE_SCOPE],
      },
    });
    const result = res.result as { accessToken?: { token?: string } | string | null };
    const token =
      typeof result?.accessToken === 'string'
        ? result.accessToken
        : result?.accessToken?.token || null;
    if (!token) {
      throw new Error('Google Drive access was not granted.');
    }
    inMemoryDriveAccessToken = token;
    notifyDriveTokenState();
    return token;
  }

  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  if (auth.currentUser?.email) {
    provider.setCustomParameters({ login_hint: auth.currentUser.email, prompt: 'consent' });
  } else {
    provider.setCustomParameters({ prompt: 'consent' });
  }

  const result = auth.currentUser
    ? await reauthenticateWithPopup(auth.currentUser, provider)
    : await signInWithPopup(auth, provider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Drive access token.');
  }
  inMemoryDriveAccessToken = credential.accessToken;
  notifyDriveTokenState();
  return credential.accessToken;
}

export async function signOutNotey(): Promise<void> {
  clearInMemoryDriveToken();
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
      clearInMemoryDriveToken();
    }
    callback(user);
  });
}
