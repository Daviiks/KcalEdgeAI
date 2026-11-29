import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  AppCheck,
  initializeAppCheck,
  ReCaptchaV3Provider
} from 'firebase/app-check';
import {
  Auth,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  User
} from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';
import {
  fetchAndActivate,
  getRemoteConfig,
  getValue,
  RemoteConfig
} from 'firebase/remote-config';
import { InferenceModeSetting } from '../data/types';

export interface AppUser {
  uid: string;
  displayName: string;
  email: string | null;
  isAnonymous: boolean;
  isSandbox: boolean;
}

export interface RemoteConfigValues {
  aiInferenceMode: InferenceModeSetting;
  dailyCalorieGoal: number;
  coachPromptStyle: string;
  loadedFromFirebase: boolean;
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || ''
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firestoreDb: Firestore | null = null;
let remoteConfigInstance: RemoteConfig | null = null;
let appCheckInstance: AppCheck | null = null;
let appCheckReady = false;

if (isFirebaseConfigured) {
  try {
    firebaseApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

    // Configure Firebase App Check only when a real reCAPTCHA v3 site key is provided
    // (avoids attaching unregistered/dummy tokens that cause Firebase AI Logic to reject requests).
    const debugToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN?.trim();
    const recaptchaKey = import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY?.trim();

    if (typeof window !== 'undefined' && debugToken && recaptchaKey) {
      (
        self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }
      ).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken === 'true' ? true : debugToken;
    }

    if (typeof window !== 'undefined' && recaptchaKey) {
      appCheckInstance = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaV3Provider(recaptchaKey),
        isTokenAutoRefreshEnabled: true
      });
      appCheckReady = Boolean(appCheckInstance);
    }

    firebaseAuth = getAuth(firebaseApp);
    firestoreDb = getFirestore(firebaseApp);

    if (typeof window !== 'undefined') {
      remoteConfigInstance = getRemoteConfig(firebaseApp);
      remoteConfigInstance.settings.minimumFetchIntervalMillis = 60_000;
      remoteConfigInstance.defaultConfig = {
        ai_inference_mode: 'PREFER_ON_DEVICE',
        daily_calorie_goal: 2150,
        coach_prompt_style: 'concise_evidence_based'
      };
    }
  } catch (err) {
    console.warn('[KcalEdge] Firebase initialization fallback:', err);
  }
}

export function getFirebaseApp(): FirebaseApp | null {
  return firebaseApp;
}

export function getFirestoreDb(): Firestore | null {
  return firestoreDb;
}

export function isAppCheckConfigured(): boolean {
  return appCheckReady;
}

function mapFirebaseUser(user: User): AppUser {
  return {
    uid: user.uid,
    displayName: user.displayName || (user.isAnonymous ? 'Demo Guest (Firebase)' : 'KcalEdge User'),
    email: user.email,
    isAnonymous: user.isAnonymous,
    isSandbox: false
  };
}

const SANDBOX_USER_KEY = 'kcaledge_sandbox_user';

export function getSandboxGuestUser(): AppUser {
  const stored = localStorage.getItem(SANDBOX_USER_KEY);
  if (stored) {
    try {
      return JSON.parse(stored) as AppUser;
    } catch {
      // ignore corrupted storage
    }
  }
  const user: AppUser = {
    uid: 'guest-edge-demo',
    displayName: 'Demo Judge (Edge Sandbox)',
    email: null,
    isAnonymous: true,
    isSandbox: true
  };
  localStorage.setItem(SANDBOX_USER_KEY, JSON.stringify(user));
  return user;
}

export function subscribeToAuth(callback: (user: AppUser) => void): () => void {
  if (!firebaseAuth) {
    callback(getSandboxGuestUser());
    return () => {};
  }

  return onAuthStateChanged(firebaseAuth, (fbUser) => {
    if (fbUser) {
      callback(mapFirebaseUser(fbUser));
    } else {
      // Auto sign-in anonymously for frictionless 1-click judge testing
      signInAnonymously(firebaseAuth!)
        .then((cred) => callback(mapFirebaseUser(cred.user)))
        .catch(() => callback(getSandboxGuestUser()));
    }
  });
}

export async function signInAsDemoGuest(): Promise<AppUser> {
  if (!firebaseAuth) {
    return getSandboxGuestUser();
  }
  try {
    const cred = await signInAnonymously(firebaseAuth);
    return mapFirebaseUser(cred.user);
  } catch {
    return getSandboxGuestUser();
  }
}

export async function signInWithGoogleAccount(): Promise<AppUser> {
  if (!firebaseAuth) {
    throw new Error(
      'Firebase credentials are not configured in .env yet. Using Edge Sandbox Guest session.'
    );
  }
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(firebaseAuth, provider);
  return mapFirebaseUser(cred.user);
}

export async function signOutAccount(): Promise<AppUser> {
  if (firebaseAuth) {
    try {
      await signOut(firebaseAuth);
    } catch {
      // ignore
    }
  }
  return signInAsDemoGuest();
}

export async function loadRemoteConfigValues(): Promise<RemoteConfigValues> {
  const defaults: RemoteConfigValues = {
    aiInferenceMode: 'PREFER_ON_DEVICE',
    dailyCalorieGoal: 2150,
    coachPromptStyle: 'concise_evidence_based',
    loadedFromFirebase: false
  };

  if (!remoteConfigInstance) {
    return defaults;
  }

  try {
    await fetchAndActivate(remoteConfigInstance);
    const rawMode = getValue(remoteConfigInstance, 'ai_inference_mode').asString();
    const validMode: InferenceModeSetting =
      rawMode === 'ONLY_ON_DEVICE' || rawMode === 'PREFER_IN_CLOUD' || rawMode === 'PREFER_ON_DEVICE'
        ? rawMode
        : 'PREFER_ON_DEVICE';

    const goal = getValue(remoteConfigInstance, 'daily_calorie_goal').asNumber() || 2150;
    const style =
      getValue(remoteConfigInstance, 'coach_prompt_style').asString() || 'concise_evidence_based';

    return {
      aiInferenceMode: validMode,
      dailyCalorieGoal: goal,
      coachPromptStyle: style,
      loadedFromFirebase: true
    };
  } catch {
    return defaults;
  }
}
