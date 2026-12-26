import fs from 'fs';
import path from 'path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const androidAppDir = path.join(androidDir, 'app');

if (!fs.existsSync(androidAppDir)) {
  console.error('Android project directory not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Enable Google Sign-In / Credential Manager dependencies in @capacitor-firebase/authentication
const variablesPath = path.join(androidDir, 'variables.gradle');
if (fs.existsSync(variablesPath)) {
  let content = fs.readFileSync(variablesPath, 'utf8');
  if (/rgcfaIncludeGoogle\s*=/.test(content)) {
    content = content.replace(/rgcfaIncludeGoogle\s*=\s*(true|false)/g, 'rgcfaIncludeGoogle = true');
  } else if (/ext\s*\{/.test(content)) {
    content = content.replace(/ext\s*\{/, 'ext {\n    rgcfaIncludeGoogle = true');
  } else {
    content += '\next {\n    rgcfaIncludeGoogle = true\n}\n';
  }
  fs.writeFileSync(variablesPath, content, 'utf8');
} else {
  fs.writeFileSync(variablesPath, 'ext {\n    rgcfaIncludeGoogle = true\n}\n', 'utf8');
}

// 2. Write google-services.json if provided via env secret or root file
const targetGoogleServices = path.join(androidAppDir, 'google-services.json');
const envGoogleServices = (process.env.GOOGLE_SERVICES_JSON || '').trim();
const rootGoogleServices = path.join(root, 'google-services.json');

if (envGoogleServices) {
  fs.writeFileSync(targetGoogleServices, envGoogleServices, 'utf8');
  console.log('Wrote android/app/google-services.json from GOOGLE_SERVICES_JSON env.');
} else if (fs.existsSync(rootGoogleServices)) {
  fs.copyFileSync(rootGoogleServices, targetGoogleServices);
  console.log('Copied google-services.json into android/app/google-services.json.');
}

const valuesDir = path.join(androidAppDir, 'src', 'main', 'res', 'values');
fs.mkdirSync(valuesDir, {recursive: true});
const fallbackXmlPath = path.join(valuesDir, 'firebase.xml');

if (fs.existsSync(targetGoogleServices)) {
  // Let the Google Services Gradle plugin generate resources from google-services.json
  if (fs.existsSync(fallbackXmlPath)) {
    fs.unlinkSync(fallbackXmlPath);
  }

  const rootGradlePath = path.join(androidDir, 'build.gradle');
  if (fs.existsSync(rootGradlePath)) {
    let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
    if (!rootGradle.includes('com.google.gms:google-services')) {
      rootGradle = rootGradle.replace(
        /dependencies\s*\{/,
        "dependencies {\n        classpath 'com.google.gms:google-services:4.4.2'"
      );
      fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
    }
  }

  const appGradlePath = path.join(androidAppDir, 'build.gradle');
  if (fs.existsSync(appGradlePath)) {
    let appGradle = fs.readFileSync(appGradlePath, 'utf8');
    if (!appGradle.includes('com.google.gms.google-services')) {
      appGradle += "\napply plugin: 'com.google.gms.google-services'\n";
      fs.writeFileSync(appGradlePath, appGradle, 'utf8');
    }
  }
  console.log('Configured Android Google Services plugin using google-services.json.');
} else {
  // Fallback resource XML derived from firebase-applet-config.json so FirebaseApp & Credential Manager initialize cleanly
  const configPath = path.join(root, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const esc = (v) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="default_web_client_id" translatable="false">${esc(cfg.oAuthClientId)}</string>
    <string name="firebase_database_url" translatable="false"></string>
    <string name="gcm_defaultSenderId" translatable="false">${esc(cfg.messagingSenderId)}</string>
    <string name="google_api_key" translatable="false">${esc(cfg.apiKey)}</string>
    <string name="google_app_id" translatable="false">${esc(cfg.appId)}</string>
    <string name="google_crash_reporting_api_key" translatable="false">${esc(cfg.apiKey)}</string>
    <string name="google_storage_bucket" translatable="false">${esc(cfg.storageBucket)}</string>
    <string name="project_id" translatable="false">${esc(cfg.projectId)}</string>
</resources>
`;
    fs.writeFileSync(fallbackXmlPath, xml, 'utf8');
    console.log('Generated android/app/src/main/res/values/firebase.xml from firebase-applet-config.json.');
  }
}
