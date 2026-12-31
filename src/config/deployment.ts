import defaultFirebaseConfig from '../../firebase-applet-config.json';

export type AppEnvironment = 'development' | 'staging' | 'production' | 'test';

export type DeploymentProfile =
  | 'same-origin'
  | 'static-with-external-api'
  | 'static-only'
  | 'self-hosted';

export interface FirebaseClientConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

export interface DeploymentConfig {
  environment: AppEnvironment;
  profile: DeploymentProfile;
  frontendBasePath: string;
  apiBaseUrl: string;
  hasBackendApi: boolean;
  isNativeMobile: boolean;
  firebase: FirebaseClientConfig;
  firebaseConfigured: boolean;
  features: {
    multiplayerBackendValidation: boolean;
    cloudSync: boolean;
    localChess: boolean;
    localAnalysis: boolean;
    puzzlesAndTraining: boolean;
  };
  validationErrors: string[];
  validationWarnings: string[];
}

export interface EnvLike {
  [key: string]: string | boolean | undefined;
  BASE_URL?: string;
  MODE?: string;
  DEV?: boolean;
  PROD?: boolean;
  VITE_APP_ENV?: string;
  VITE_API_BASE_URL?: string;
  VITE_DEPLOYMENT_PROFILE?: string;
  VITE_STATIC_ONLY?: string;
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_FIRESTORE_DB_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_MEASUREMENT_ID?: string;
}

function readStringEnv(env: EnvLike, key: string): string {
  const raw = env[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

function isLocalhostHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]';
}

export function normalizeBasePath(rawBase?: string): string {
  const trimmed = (rawBase || '/').trim();
  if (!trimmed || trimmed === '.') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function resolveEnvironment(env: EnvLike): AppEnvironment {
  const explicit = readStringEnv(env, 'VITE_APP_ENV').toLowerCase();
  if (
    explicit === 'production' ||
    explicit === 'staging' ||
    explicit === 'development' ||
    explicit === 'test'
  ) {
    return explicit;
  }
  const mode = readStringEnv(env, 'MODE').toLowerCase();
  if (mode === 'test') return 'test';
  if (mode === 'staging') return 'staging';
  if (env.PROD === true || mode === 'production') return 'production';
  return 'development';
}

export function resolveFirebaseConfig(
  env: EnvLike,
  fallback: Partial<FirebaseClientConfig> = defaultFirebaseConfig as Partial<FirebaseClientConfig>
): {config: FirebaseClientConfig; configured: boolean; issues: string[]} {
  const projectId = readStringEnv(env, 'VITE_FIREBASE_PROJECT_ID') || String(fallback.projectId || '').trim();
  const appId = readStringEnv(env, 'VITE_FIREBASE_APP_ID') || String(fallback.appId || '').trim();
  const apiKey = readStringEnv(env, 'VITE_FIREBASE_API_KEY') || String(fallback.apiKey || '').trim();
  const authDomain = readStringEnv(env, 'VITE_FIREBASE_AUTH_DOMAIN') || String(fallback.authDomain || '').trim();
  const firestoreDatabaseId =
    readStringEnv(env, 'VITE_FIREBASE_FIRESTORE_DB_ID') ||
    String(fallback.firestoreDatabaseId || '').trim();
  const storageBucket =
    readStringEnv(env, 'VITE_FIREBASE_STORAGE_BUCKET') || String(fallback.storageBucket || '').trim();
  const messagingSenderId =
    readStringEnv(env, 'VITE_FIREBASE_MESSAGING_SENDER_ID') ||
    String(fallback.messagingSenderId || '').trim();
  const measurementId =
    readStringEnv(env, 'VITE_FIREBASE_MEASUREMENT_ID') || String(fallback.measurementId || '').trim();

  const issues: string[] = [];
  const hasPlaceholder =
    !projectId ||
    projectId === 'remixed-project-id' ||
    !apiKey ||
    !appId ||
    !authDomain;

  if (!projectId || projectId === 'remixed-project-id') {
    issues.push('Firebase projectId is missing or uses a remix placeholder.');
  }
  if (!apiKey) {
    issues.push('Firebase apiKey is missing.');
  }
  if (!appId) {
    issues.push('Firebase appId is missing.');
  }
  if (!authDomain) {
    issues.push('Firebase authDomain is missing.');
  }

  return {
    config: {
      projectId,
      appId,
      apiKey,
      authDomain,
      ...(firestoreDatabaseId ? {firestoreDatabaseId} : {}),
      ...(storageBucket ? {storageBucket} : {}),
      ...(messagingSenderId ? {messagingSenderId} : {}),
      ...(measurementId ? {measurementId} : {}),
    },
    configured: !hasPlaceholder,
    issues,
  };
}

export function createDeploymentConfig(
  env: EnvLike = ((typeof import.meta !== 'undefined' && (import.meta as any).env) || {}) as EnvLike,
  options: {isNativeMobile?: boolean; runtimeOrigin?: string} = {}
): DeploymentConfig {
  const environment = resolveEnvironment(env);
  const frontendBasePath = normalizeBasePath(readStringEnv(env, 'BASE_URL') || '/');
  const isNativeMobile = Boolean(options.isNativeMobile);
  const rawApiUrl = readStringEnv(env, 'VITE_API_BASE_URL');
  const rawProfile = readStringEnv(env, 'VITE_DEPLOYMENT_PROFILE').toLowerCase();
  const staticOnlyFlag = readStringEnv(env, 'VITE_STATIC_ONLY').toLowerCase() === 'true';

  const validationErrors: string[] = [];
  const validationWarnings: string[] = [];

  let apiBaseUrl = '';
  let profile: DeploymentProfile = 'same-origin';
  let hasBackendApi = true;

  if (staticOnlyFlag || rawProfile === 'static-only' || (isNativeMobile && !rawApiUrl)) {
    profile = 'static-only';
    hasBackendApi = false;
  } else if (rawApiUrl) {
    try {
      const parsed = new URL(rawApiUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        validationErrors.push(`VITE_API_BASE_URL must use https:// or http:// (received ${parsed.protocol}).`);
      } else if (
        (environment === 'production' || environment === 'staging') &&
        parsed.protocol !== 'https:' &&
        !isLocalhostHostname(parsed.hostname)
      ) {
        validationErrors.push(
          `VITE_API_BASE_URL must use HTTPS in ${environment} deployments (${parsed.origin}).`
        );
      } else {
        apiBaseUrl = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
        if (options.runtimeOrigin && parsed.origin === options.runtimeOrigin) {
          profile = rawProfile === 'self-hosted' ? 'self-hosted' : 'same-origin';
        } else {
          profile = rawProfile === 'self-hosted' ? 'self-hosted' : 'static-with-external-api';
        }
        hasBackendApi = true;
      }
      if (validationErrors.length > 0) {
        profile = 'static-only';
        hasBackendApi = false;
      }
    } catch {
      validationErrors.push(`VITE_API_BASE_URL is not a valid URL: "${rawApiUrl}".`);
      profile = 'static-only';
      hasBackendApi = false;
    }
  } else {
    profile = rawProfile === 'self-hosted' ? 'self-hosted' : 'same-origin';
    apiBaseUrl = '';
    hasBackendApi = true;
  }

  const fb = resolveFirebaseConfig(env);
  if (!fb.configured) {
    validationWarnings.push(...fb.issues);
  }

  return {
    environment,
    profile,
    frontendBasePath,
    apiBaseUrl,
    hasBackendApi,
    isNativeMobile,
    firebase: fb.config,
    firebaseConfigured: fb.configured,
    features: {
      multiplayerBackendValidation: hasBackendApi,
      cloudSync: fb.configured,
      localChess: true,
      localAnalysis: true,
      puzzlesAndTraining: true,
    },
    validationErrors,
    validationWarnings,
  };
}

let cachedConfig: DeploymentConfig | null = null;
let loggedStartupValidation = false;

export function getDeploymentConfig(): DeploymentConfig {
  if (!cachedConfig) {
    const runtimeOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
    let isNative = false;
    try {
      // Lightweight check safe in SSR/Vitest/browser
      isNative = Boolean(
        typeof window !== 'undefined' &&
          (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.()
      );
    } catch {
      isNative = false;
    }
    cachedConfig = createDeploymentConfig(undefined, {
      isNativeMobile: isNative,
      runtimeOrigin,
    });
    if (!loggedStartupValidation && typeof console !== 'undefined') {
      loggedStartupValidation = true;
      if (cachedConfig.validationErrors.length > 0) {
        console.error('[Shatranj Deployment Config Error]', cachedConfig.validationErrors.join(' '));
      }
      if (cachedConfig.validationWarnings.length > 0 && cachedConfig.environment !== 'test') {
        console.warn('[Shatranj Deployment Config Warning]', cachedConfig.validationWarnings.join(' '));
      }
    }
  }
  return cachedConfig;
}

export function resetDeploymentConfigForTests(): void {
  cachedConfig = null;
  loggedStartupValidation = false;
}

export function buildApiUrl(apiPath: string, config: DeploymentConfig = getDeploymentConfig()): string {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  if (!config.apiBaseUrl) {
    return cleanPath;
  }
  return `${config.apiBaseUrl}${cleanPath}`;
}

export function buildAppUrl(
  queryParams?: Record<string, string>,
  config: DeploymentConfig = getDeploymentConfig()
): string {
  if (typeof window === 'undefined') {
    const params = queryParams ? new URLSearchParams(queryParams).toString() : '';
    return params ? `${config.frontendBasePath}?${params}` : config.frontendBasePath;
  }
  const url = new URL(config.frontendBasePath, window.location.origin);
  if (queryParams) {
    for (const [k, v] of Object.entries(queryParams)) {
      url.searchParams.set(k, v);
    }
  }
  return url.toString();
}
