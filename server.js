const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function getConfiguredApkUrl() {
  if (process.env.ANDROID_APK_URL) return process.env.ANDROID_APK_URL.trim();
  try {
    const gameJs = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
    const match = gameJs.match(/const\s+ANDROID_APK_URL\s*=\s*["']([^"']*)["']/);
    if (match && match[1]) return match[1].trim();
  } catch (_) {}
  return '';
}

app.get(['/download-apk', '/MyGame.apk'], (req, res, next) => {
  const localCandidates = [
    path.join(__dirname, 'MyGame.apk'),
    path.join(__dirname, 'public', 'MyGame.apk')
  ];
  for (const filePath of localCandidates) {
    if (fs.existsSync(filePath)) {
      return res.download(filePath, 'MyGame.apk');
    }
  }
  const remoteApk = getConfiguredApkUrl();
  if (remoteApk) {
    return res.redirect(302, remoteApk);
  }
  if (req.path === '/MyGame.apk') {
    return res.status(404).send('MyGame.apk belum tersedia. Push project ke GitHub agar Actions membangun APK, atau isi ANDROID_APK_URL.');
  }
  return res.redirect(302, '/?apk=setup');
});

app.use(
  express.static(path.join(__dirname), {
    setHeaders: (res, filePath) => {
      if (
        filePath.endsWith('sw.js') ||
        filePath.endsWith('.html') ||
        filePath.endsWith('.js') ||
        filePath.endsWith('.mjs') ||
        filePath.endsWith('.json')
      ) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
    }
  })
);

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
