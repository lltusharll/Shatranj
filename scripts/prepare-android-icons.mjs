import fs from 'fs';
import path from 'path';

const root = process.cwd();
const androidResDir = path.join(root, 'android', 'app', 'src', 'main', 'res');

if (!fs.existsSync(androidResDir)) {
  console.error('Android project directory not found. Run `npx cap add android` first.');
  process.exit(1);
}

const icon192 = path.join(root, 'public', 'pwa-192x192.png');
const icon512 = path.join(root, 'public', 'pwa-512x512.png');
const iconMaskable = path.join(root, 'public', 'pwa-maskable-512x512.png');

const densities = [
  {dir: 'mipmap-mdpi', legacy: icon192},
  {dir: 'mipmap-hdpi', legacy: icon192},
  {dir: 'mipmap-xhdpi', legacy: icon192},
  {dir: 'mipmap-xxhdpi', legacy: icon512},
  {dir: 'mipmap-xxxhdpi', legacy: icon512},
];

for (const {dir, legacy} of densities) {
  const targetDir = path.join(androidResDir, dir);
  fs.mkdirSync(targetDir, {recursive: true});
  if (fs.existsSync(legacy)) {
    fs.copyFileSync(legacy, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(legacy, path.join(targetDir, 'ic_launcher_round.png'));
  }
  const fgSource = fs.existsSync(iconMaskable) ? iconMaskable : icon512;
  if (fs.existsSync(fgSource)) {
    fs.copyFileSync(fgSource, path.join(targetDir, 'ic_launcher_foreground.png'));
  }
}

// Match dark Shatranj launcher icon background (#0f172a)
const bgXmlPath = path.join(androidResDir, 'values', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(bgXmlPath), {recursive: true});
fs.writeFileSync(
  bgXmlPath,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0F172A</color>\n</resources>\n`,
  'utf8'
);

// Replace white splash flash with dark Shatranj launch background (#0b0f17)
const stylesPath = path.join(androidResDir, 'values', 'styles.xml');
if (fs.existsSync(stylesPath)) {
  const stylesContent = fs.readFileSync(stylesPath, 'utf8');
  const updated = stylesContent.replace(
    /<item name="android:background">@drawable\/splash<\/item>/g,
    '<item name="android:background">#0B0F17</item>'
  );
  fs.writeFileSync(stylesPath, updated, 'utf8');
}

console.log('Configured Android Shatranj launcher icons and launch theme.');
