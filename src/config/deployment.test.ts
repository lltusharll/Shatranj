import {describe, expect, it} from 'vitest';
import {buildApiUrl, createDeploymentConfig, normalizeBasePath} from './deployment';

describe('deployment configuration & hosting portability', () => {
  it('defaults to same-origin profile with relative /api paths when VITE_API_BASE_URL is omitted', () => {
    const cfg = createDeploymentConfig({MODE: 'production', BASE_URL: '/'});
    expect(cfg.profile).toBe('same-origin');
    expect(cfg.hasBackendApi).toBe(true);
    expect(cfg.apiBaseUrl).toBe('');
    expect(cfg.validationErrors).toEqual([]);
    expect(buildApiUrl('/api/health', cfg)).toBe('/api/health');
  });

  it('supports GitHub Pages / static frontend with external HTTPS API base URL and subpath BASE_URL', () => {
    const cfg = createDeploymentConfig({
      MODE: 'production',
      VITE_APP_ENV: 'production',
      BASE_URL: '/Shatranj',
      VITE_API_BASE_URL: 'https://api.shatranj.example.com/backend/',
    });
    expect(cfg.profile).toBe('static-with-external-api');
    expect(cfg.frontendBasePath).toBe('/Shatranj/');
    expect(cfg.apiBaseUrl).toBe('https://api.shatranj.example.com/backend');
    expect(cfg.hasBackendApi).toBe(true);
    expect(cfg.validationErrors).toEqual([]);
    expect(buildApiUrl('/api/multiplayer/validate-move', cfg)).toBe(
      'https://api.shatranj.example.com/backend/api/multiplayer/validate-move'
    );
  });

  it('rejects insecure HTTP external API URLs in production and safely disables remote multiplayer backend', () => {
    const cfg = createDeploymentConfig({
      VITE_APP_ENV: 'production',
      VITE_API_BASE_URL: 'http://insecure-api.example.com',
    });
    expect(cfg.profile).toBe('static-only');
    expect(cfg.hasBackendApi).toBe(false);
    expect(cfg.validationErrors.length).toBeGreaterThan(0);
    expect(cfg.features.localChess).toBe(true);
    expect(cfg.features.localAnalysis).toBe(true);
  });

  it('keeps local features enabled in explicit static-only profile', () => {
    const cfg = createDeploymentConfig({
      MODE: 'production',
      VITE_STATIC_ONLY: 'true',
      BASE_URL: '/Shatranj/',
    });
    expect(cfg.profile).toBe('static-only');
    expect(cfg.hasBackendApi).toBe(false);
    expect(cfg.features).toMatchObject({
      multiplayerBackendValidation: false,
      localChess: true,
      localAnalysis: true,
      puzzlesAndTraining: true,
    });
  });

  it('applies VITE_FIREBASE_* environment overrides over bundled fallback config', () => {
    const cfg = createDeploymentConfig({
      VITE_FIREBASE_PROJECT_ID: 'custom-chess-prod',
      VITE_FIREBASE_API_KEY: 'AIzaCustomKey',
      VITE_FIREBASE_AUTH_DOMAIN: 'custom-chess-prod.firebaseapp.com',
      VITE_FIREBASE_APP_ID: '1:999:web:abc',
    });
    expect(cfg.firebaseConfigured).toBe(true);
    expect(cfg.firebase.projectId).toBe('custom-chess-prod');
    expect(cfg.firebase.authDomain).toBe('custom-chess-prod.firebaseapp.com');
  });

  it('normalizes subpath base URLs consistently', () => {
    expect(normalizeBasePath(undefined)).toBe('/');
    expect(normalizeBasePath('Shatranj')).toBe('/Shatranj/');
    expect(normalizeBasePath('/Shatranj/')).toBe('/Shatranj/');
  });
});
