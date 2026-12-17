const express = require('express');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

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

function readLocalApkVersion() {
  let versionCode = 4;
  let versionName = '1.0.3';
  try {
    const gradle = fs.readFileSync(path.join(__dirname, 'android', 'app', 'build.gradle.kts'), 'utf8');
    const vc = gradle.match(/versionCode\s*=\s*(\d+)/);
    const vn = gradle.match(/versionName\s*=\s*"([^"]+)"/);
    if (vc) versionCode = Number(vc[1]);
    if (vn) versionName = vn[1];
  } catch (_) {}
  return {
    versionCode,
    versionName,
    apkUrl: getConfiguredApkUrl() || 'https://github.com/indragunawan12/mygame/releases/download/latest-apk/MyGame.apk',
    notes: 'Versi terbaru MyGame Android siap diunduh.'
  };
}

app.get('/apk-version.json', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const remoteMetaUrl = 'https://github.com/indragunawan12/mygame/releases/download/latest-apk/apk-version.json';
  try {
    const upstream = await fetch(`${remoteMetaUrl}?t=${Date.now()}`, {
      redirect: 'follow',
      headers: { 'User-Agent': 'MyGame-APK-Proxy/1.0' }
    });
    if (upstream.ok) {
      const json = await upstream.json();
      return res.json(json);
    }
  } catch (_) {}
  return res.json(readLocalApkVersion());
});

app.get(['/download-apk', '/MyGame.apk'], async (req, res) => {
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
  if (!remoteApk) {
    if (req.path === '/MyGame.apk') {
      return res.status(404).send('MyGame.apk belum tersedia.');
    }
    return res.redirect(302, '/?apk=setup');
  }

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const upstream = await fetch(remoteApk, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'MyGame-APK-Proxy/1.0' }
    });

    if (!upstream.ok || !upstream.body) {
      return res.redirect(302, remoteApk);
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="MyGame.apk"');
    res.setHeader('Cache-Control', 'no-store');
    const contentLen = upstream.headers.get('content-length');
    if (contentLen) {
      res.setHeader('Content-Length', contentLen);
    }

    const nodeStream = Readable.fromWeb(upstream.body);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end('Gagal mengunduh APK');
      else res.end();
    });
    nodeStream.pipe(res);
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    if (!res.headersSent) {
      return res.redirect(302, remoteApk);
    }
  }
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
