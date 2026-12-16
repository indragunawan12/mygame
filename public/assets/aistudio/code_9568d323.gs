const SHEET_NAME = 'Users';
// Ganti string salt ini dengan kombinasi acak milikmu sendiri
const SERVER_SALT = 'MyGame_SuperSecret_Salt_2026_#99!';

function hashWithServerSalt(clientHash, username) {
  const raw = SERVER_SALT + ':' + username.toLowerCase() + ':' + clientHash;
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return digest.map(b => ('0' + ((b < 0 ? b + 256 : b).toString(16))).slice(-2)).join('');
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action;
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    const rows = sheet.getDataRange().getValues();
    
    const username = (data.username || '').trim().toLowerCase();
    const clientPasswordHash = (data.password_hash || '').trim();

    if (!username || !clientPasswordHash) {
      return jsonResponse({ status: 'error', message: 'Username dan password wajib diisi!' });
    }

    const finalPasswordHash = hashWithServerSalt(clientPasswordHash, username);

    // Cari user di database
    let userRowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toLowerCase() === username) {
        userRowIndex = i + 1;
        break;
      }
    }

    // ACTION: REGISTER
    if (action === 'register') {
      if (userRowIndex !== -1) {
        return jsonResponse({ status: 'error', message: 'Username sudah terdaftar!' });
      }
      const level = Number(data.level) || 1;
      const highScore = Number(data.high_score) || 0;
      const levelScores = JSON.stringify(data.level_scores || {});
      const hintEnabled = data.hint_enabled !== false;

      sheet.appendRow([username, finalPasswordHash, level, highScore, levelScores, hintEnabled, new Date()]);
      return jsonResponse({
        status: 'success',
        message: 'Akun berhasil dibuat!',
        user: { username, level, high_score: highScore, level_scores: data.level_scores || {}, hint_enabled: hintEnabled }
      });
    }

    // ACTION: LOGIN
    if (action === 'login') {
      if (userRowIndex === -1) {
        return jsonResponse({ status: 'error', message: 'Username tidak ditemukan!' });
      }
      const rowData = rows[userRowIndex - 1];
      if (String(rowData[1]) !== finalPasswordHash) {
        return jsonResponse({ status: 'error', message: 'Password salah!' });
      }

      let cloudLevel = Number(rowData[2]) || 1;
      let cloudHigh = Number(rowData[3]) || 0;
      let cloudScores = {};
      try { cloudScores = JSON.parse(rowData[4] || '{}'); } catch (err) {}
      let cloudHint = rowData[5] === true || String(rowData[5]).toLowerCase() === 'true';

      // Merge progres lokal jika lebih tinggi dari cloud
      const localLevel = Number(data.local_level) || 1;
      const localHigh = Number(data.local_high_score) || 0;
      const localScores = data.local_level_scores || {};

      let merged = false;
      if (localLevel > cloudLevel) { cloudLevel = localLevel; merged = true; }
      if (localHigh > cloudHigh) { cloudHigh = localHigh; merged = true; }
      
      for (const lvl in localScores) {
        if (!cloudScores[lvl] || localScores[lvl] > cloudScores[lvl]) {
          cloudScores[lvl] = localScores[lvl];
          merged = true;
        }
      }

      if (merged) {
        sheet.getRange(userRowIndex, 3, 1, 5).setValues([[cloudLevel, cloudHigh, JSON.stringify(cloudScores), cloudHint, new Date()]]);
      }

      return jsonResponse({
        status: 'success',
        message: 'Login berhasil!',
        user: { username, level: cloudLevel, high_score: cloudHigh, level_scores: cloudScores, hint_enabled: cloudHint }
      });
    }

    // ACTION: SYNC / SAVE PROGRESS
    if (action === 'sync') {
      if (userRowIndex === -1) {
        return jsonResponse({ status: 'error', message: 'User tidak valid!' });
      }
      const rowData = rows[userRowIndex - 1];
      if (String(rowData[1]) !== finalPasswordHash) {
        return jsonResponse({ status: 'error', message: 'Autentikasi gagal!' });
      }

      const level = Number(data.level) || 1;
      const highScore = Number(data.high_score) || 0;
      const levelScores = JSON.stringify(data.level_scores || {});
      const hintEnabled = data.hint_enabled !== false;

      sheet.getRange(userRowIndex, 3, 1, 5).setValues([[level, highScore, levelScores, hintEnabled, new Date()]]);
      return jsonResponse({ status: 'success', message: 'Progres tersimpan di cloud!' });
    }

    return jsonResponse({ status: 'error', message: 'Aksi tidak dikenal' });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}