// ==========================================
// KONFIGURASI 
// ==========================================
const GAS_URL = "https://script.google.com/macros/s/AKfycbzUbhO5KJI8GuQ7GLbfKbXhhlVOuNvhfva7EVG0-36n-6M6s470lvsXK-aENjEE185sZg/exec";

// ==========================================
// REGISTRASI PWA & INSTALL PROMPT
// ==========================================
let deferredPrompt = null;

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const installBtn = document.getElementById("installBtn");
  if (installBtn) installBtn.classList.remove("hidden");
});

async function installPWA() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  if (outcome === "accepted") {
    document.getElementById("installBtn").classList.add("hidden");
  }
  deferredPrompt = null;
}

// ==========================================
// FUNGSI HASH PASSWORD (CLIENT-SIDE SHA-256)
// ==========================================
async function hashPasswordClient(username, plainPassword) {
  const salted = `mygame_client_v1:${username.trim().toLowerCase()}:${plainPassword}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(salted);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ==========================================
// DATA & STATE GAME
// ==========================================
const BOARD_SIZE = 8;
const CANDIES = [
  { id: 0, icon: "🍓", bg: "from-rose-500/30 to-red-600/30 border-rose-400/40" },
  { id: 1, icon: "🍋", bg: "from-amber-400/30 to-yellow-500/30 border-amber-300/40" },
  { id: 2, icon: "🍏", bg: "from-emerald-400/30 to-green-600/30 border-emerald-400/40" },
  { id: 3, icon: "🫐", bg: "from-sky-400/30 to-blue-600/30 border-sky-400/40" },
  { id: 4, icon: "🍇", bg: "from-purple-500/30 to-fuchsia-600/30 border-purple-400/40" },
  { id: 5, icon: "🍊", bg: "from-orange-400/30 to-amber-600/30 border-orange-400/40" }
];

let playerState = {
  username: null,
  passwordHash: null, // Hanya menyimpan hash, bukan plain password
  unlockedLevel: 1,
  highScore: 0,
  levelScores: {},
  hintEnabled: true
};

let currentLevel = 1;
let levelConfig = null;
let board = [];
let score = 0;
let moves = 20;
let collectedCount = 0;
let iceRemaining = 0;
let jellyRemaining = 0;
let selectedTile = null;
let isAnimating = false;
let hintPair = null;
let hintTimer = null;
let authMode = "login";

// ==========================================
// EFEK SUARA SINTETIS (TANPA FILE MP3 EKSTERNAL)
// ==========================================
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playPopSound(combo = 1) {
  try {
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    const baseFreq = 360 + Math.min(combo, 6) * 95;
    osc.frequency.setValueAtTime(baseFreq, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, audioCtx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.15);
  } catch (e) {}
}

// ==========================================
// EFEK PARTIKEL PECAHAN & SKOR MELAYANG
// ==========================================
function spawnParticles(r, c, colorHex, labelText = null) {
  const boardEl = document.getElementById("board");
  const rect = boardEl.getBoundingClientRect();
  const cellW = rect.width / BOARD_SIZE;
  const cellH = rect.height / BOARD_SIZE;
  const centerX = rect.left + (c + 0.5) * cellW;
  const centerY = rect.top + (r + 0.5) * cellH;

  for (let i = 0; i < 7; i++) {
    const p = document.createElement("div");
    p.className = "particle";
    const size = 6 + Math.random() * 6;
    const angle = (Math.PI * 2 * i) / 7 + Math.random() * 0.4;
    const dist = 28 + Math.random() * 34;
    p.style.width = `${size}px`;
    p.style.height = `${size}px`;
    p.style.background = colorHex;
    p.style.left = `${centerX}px`;
    p.style.top = `${centerY}px`;
    p.style.setProperty("--tx", `${Math.cos(angle) * dist}px`);
    p.style.setProperty("--ty", `${Math.sin(angle) * dist}px`);
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 560);
  }

  if (labelText) {
    const lbl = document.createElement("div");
    lbl.className = "floating-score";
    lbl.textContent = labelText;
    lbl.style.left = `${centerX - 18}px`;
    lbl.style.top = `${centerY - 10}px`;
    document.body.appendChild(lbl);
    setTimeout(() => lbl.remove(), 760);
  }
}
// ==========================================
// PENYIMPANAN LOKAL (CACHE) & CLOUD SYNC
// ==========================================
function loadLocalState() {
  const saved = localStorage.getItem("mygame_save_v1");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      playerState = { ...playerState, ...parsed };
    } catch (e) {}
  }
  currentLevel = playerState.unlockedLevel || 1;
  updateHeaderUI();
  updateHintButtonUI();
}

function saveLocalState() {
  localStorage.setItem("mygame_save_v1", JSON.stringify(playerState));
}

async function syncToCloud() {
  saveLocalState();
  if (!playerState.username || !playerState.passwordHash || GAS_URL.includes("MASUKKAN_URL")) return;

  const statusEl = document.getElementById("syncStatus");
  statusEl.textContent = "Menyimpan ke Sheets...";
  statusEl.className = "text-[11px] text-amber-400 mt-0.5";

  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "sync",
        username: playerState.username,
        password_hash: playerState.passwordHash,
        level: playerState.unlockedLevel,
        high_score: playerState.highScore,
        level_scores: playerState.levelScores,
        hint_enabled: playerState.hintEnabled
      })
    });
    const data = await res.json();
    if (data.status === "success") {
      statusEl.textContent = `Cloud Sync: @${playerState.username}`;
      statusEl.className = "text-[11px] text-emerald-400 mt-0.5";
    }
  } catch (err) {
    statusEl.textContent = "Offline (Tersimpan di Cache)";
    statusEl.className = "text-[11px] text-rose-400 mt-0.5";
  }
}

// ==========================================
// INISIALISASI PAPAN & LOGIKA MATCH-3
// ==========================================
function startLevel(lvl) {
  currentLevel = lvl;
  levelConfig = getLevelConfig(lvl);
  score = 0;
  moves = levelConfig.moves;
  collectedCount = 0;
  iceRemaining = 0;
  jellyRemaining = 0;
  selectedTile = null;
  hintPair = null;
  isAnimating = false;

  document.getElementById("resultModal").classList.add("hidden");
  document.getElementById("resultModal").classList.remove("flex");
  document.getElementById("headerLevel").textContent = lvl;
  document.getElementById("missionLvlNum").textContent = lvl;

  board = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
  const holeSet = new Set(levelConfig.holes.map(([r, c]) => `${r},${c}`));

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (holeSet.has(`${r},${c}`)) {
        board[r][c] = { type: -1, ice: false };
        continue;
      }
      let validTypes = [];
      for (let t = 0; t < levelConfig.candyTypes; t++) {
        const matchLeft = c >= 2 && board[r][c-1]?.type === t && board[r][c-2]?.type === t;
        const matchUp = r >= 2 && board[r-1][c]?.type === t && board[r-2][c]?.type === t;
        if (!matchLeft && !matchUp) validTypes.push(t);
      }
      const chosenType = validTypes[Math.floor(Math.random() * validTypes.length)];
      board[r][c] = { type: chosenType, ice: false, jelly: false, isNew: true };
    }
  }

  // Rintangan Es (ice) atau Jelly (jelly)
  if (levelConfig.type === "ice" || levelConfig.type === "jelly") {
    let candidates = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board[r][c].type !== -1) candidates.push([r, c]);
      }
    }
    candidates.sort(() => Math.random() - 0.5);
    const count = levelConfig.type === "ice" ? levelConfig.iceCount : levelConfig.jellyCount;
    const target = Math.min(count, candidates.length);
    for (let i = 0; i < target; i++) {
      const [ir, ic] = candidates[i];
      if (levelConfig.type === "ice") {
        board[ir][ic].ice = true;
        iceRemaining++;
      } else {
        board[ir][ic].jelly = true;
        jellyRemaining++;
      }
    }
  }

  if (!findValidMove()) shuffleBoard();

  updateMissionUI();
  renderBoard();
  scheduleHint();
}

function renderBoard() {
  const boardEl = document.getElementById("board");
  boardEl.innerHTML = "";

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      const tileEl = document.createElement("div");

      // Jika lubang (hole) atau sedang kosong (null) saat animasi hancur
      if (!cell || cell.type === -1 || cell.type === null) {
        tileEl.className = "w-full h-full rounded-xl opacity-0 pointer-events-none";
        boardEl.appendChild(tileEl);
        continue;
      }

      if (!cell || cell.type === -1 || cell.type === null) {
        tileEl.className = "w-full h-full rounded-xl opacity-0 pointer-events-none";
        boardEl.appendChild(tileEl);
        continue;
      }

      const candy = CANDIES[cell.type];
      const isSelected = selectedTile && selectedTile.r === r && selectedTile.c === c;
      const isHint = playerState.hintEnabled && hintPair &&
        ((hintPair[0].r === r && hintPair[0].c === c) || (hintPair[1].r === r && hintPair[1].c === c));

      tileEl.className = `tile relative w-full h-full rounded-xl bg-gradient-to-br ${candy.bg} border flex items-center justify-center text-2xl sm:text-3xl cursor-pointer select-none ${cell.isNew ? "tile-drop" : ""} ${isSelected ? "tile-selected" : ""} ${isHint ? "tile-hint" : ""} ${cell.ice ? "ice-layer" : ""} ${cell.jelly ? "jelly-layer" : ""}`;
      tileEl.textContent = candy.icon;
      cell.isNew = false;

      if (cell.ice) {
        const badge = document.createElement("span");
        badge.className = "absolute top-0.5 right-1 text-[10px] drop-shadow";
        badge.textContent = "❄️";
        tileEl.appendChild(badge);
      } else if (cell.jelly) {
        const badge = document.createElement("span");
        badge.className = "absolute bottom-0.5 right-1 text-[9px] drop-shadow";
        badge.textContent = "🍯";
        tileEl.appendChild(badge);
      }

      tileEl.addEventListener("pointerdown", (e) => handlePointerDown(e, r, c));
      boardEl.appendChild(tileEl);
    }
  }
}
// ==========================================
// KONTROL SWIPE & TAP
// ==========================================
let startX = 0, startY = 0, activeDrag = null;

function handlePointerDown(e, r, c) {
  if (isAnimating || moves <= 0) return;
  startX = e.clientX;
  startY = e.clientY;
  activeDrag = { r, c };

  const onPointerMove = (moveEvent) => {
    if (!activeDrag) return;
    const dx = moveEvent.clientX - startX;
    const dy = moveEvent.clientY - startY;
    if (Math.abs(dx) > 22 || Math.abs(dy) > 22) {
      let targetR = activeDrag.r;
      let targetC = activeDrag.c;
      if (Math.abs(dx) > Math.abs(dy)) {
        targetC += dx > 0 ? 1 : -1;
      } else {
        targetR += dy > 0 ? 1 : -1;
      }
      cleanup();
      if (isValidCell(targetR, targetC)) {
        selectedTile = null;
        attemptSwap(activeDrag.r, activeDrag.c, targetR, targetC);
      }
    }
  };

  const onPointerUp = () => {
    if (activeDrag) handleTileClick(activeDrag.r, activeDrag.c);
    cleanup();
  };

  const cleanup = () => {
    activeDrag = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
  };

  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
}

function handleTileClick(r, c) {
  if (!selectedTile) {
    selectedTile = { r, c };
    renderBoard();
    return;
  }
  if (selectedTile.r === r && selectedTile.c === c) {
    selectedTile = null;
    renderBoard();
    return;
  }
  const isAdjacent = Math.abs(selectedTile.r - r) + Math.abs(selectedTile.c - c) === 1;
  if (isAdjacent) {
    const prev = selectedTile;
    selectedTile = null;
    attemptSwap(prev.r, prev.c, r, c);
  } else {
    selectedTile = { r, c };
    renderBoard();
  }
}

function isValidCell(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r][c].type !== -1;
}

async function attemptSwap(r1, c1, r2, c2) {
  isAnimating = true;
  clearHint();

  swapData(r1, c1, r2, c2);
  renderBoard();
  await sleep(200);

  const matches = findAllMatches();
  if (matches.length === 0) {
    swapData(r1, c1, r2, c2);
    renderBoard();
    isAnimating = false;
    scheduleHint();
    return;
  }

  moves--;
  await processMatchesCascade(matches, 1);

  if (!findValidMove()) {
    shuffleBoard();
    renderBoard();
  }

  isAnimating = false;
  checkGameState();
  if (moves > 0) scheduleHint();
}

function swapData(r1, c1, r2, c2) {
  const tempType = board[r1][c1].type;
  board[r1][c1].type = board[r2][c2].type;
  board[r2][c2].type = tempType;
}

// ==========================================
// DETEKSI MATCH, COMBO & GRAVITASI
// ==========================================
function findAllMatches() {
  let matchedSet = new Set();

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE - 2; c++) {
      const t = board[r][c].type;
      if (t === -1) continue;
      if (board[r][c+1].type === t && board[r][c+2].type === t) {
        let k = c;
        while (k < BOARD_SIZE && board[r][k].type === t) {
          matchedSet.add(`${r},${k}`);
          k++;
        }
      }
    }
  }

  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r < BOARD_SIZE - 2; r++) {
      const t = board[r][c].type;
      if (t === -1) continue;
      if (board[r+1][c].type === t && board[r+2][c].type === t) {
        let k = r;
        while (k < BOARD_SIZE && board[k][c].type === t) {
          matchedSet.add(`${k},${c}`);
          k++;
        }
      }
    }
  }

  return Array.from(matchedSet).map(str => {
    const [r, c] = str.split(",").map(Number);
    return { r, c };
  });
}

const PARTICLE_COLORS = ["#fb7185", "#facc15", "#4ade80", "#38bdf8", "#c084fc", "#fb923c"];

async function processMatchesCascade(matches, combo) {
  if (combo > 1) showCombo(combo);
  playPopSound(combo);

  matches.forEach(({ r, c }, idx) => {
    const cell = board[r][c];
    const color = cell.ice ? "#7dd3fc" : PARTICLE_COLORS[cell.type] || "#ffffff";
    const pts = 30 * combo;

    if (levelConfig.type === "collect" && cell.type === levelConfig.targetCandy) {
      collectedCount++;
    }
    if (cell.ice) {
      cell.ice = false;
      iceRemaining = Math.max(0, iceRemaining - 1);
      score += 50;
    }
    if (cell.jelly) {
      cell.jelly = false;
      jellyRemaining = Math.max(0, jellyRemaining - 1);
      score += 40;
    }

    spawnParticles(r, c, color, idx === 0 ? `+${pts * matches.length}` : null);
    cell.type = null;
    score += pts;
  });

  updateMissionUI();
  renderBoard();
  await sleep(220);

  for (let c = 0; c < BOARD_SIZE; c++) {
    let validCells = [];
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c].type !== -1 && board[r][c].type !== null) {
        validCells.push(board[r][c].type);
      }
    }
    let idx = 0;
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c].type === -1) continue;
      if (idx < validCells.length) {
        board[r][c].type = validCells[idx++];
        board[r][c].isNew = true;
      } else {
        board[r][c].type = Math.floor(Math.random() * levelConfig.candyTypes);
        board[r][c].isNew = true;
      }
    }
  }

  renderBoard();
  await sleep(220);

  const nextMatches = findAllMatches();
  if (nextMatches.length > 0) {
    await processMatchesCascade(nextMatches, combo + 1);
  }
}

// ==========================================
// SMART HINT SYSTEM (PENUNJUK LANGKAH)
// ==========================================
function findValidMove() {
  let bestMove = null;
  let maxScore = 0;

  const dirs = [[0, 1], [1, 0]];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].type === -1) continue;
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (!isValidCell(nr, nc)) continue;

        swapData(r, c, nr, nc);
        const matches = findAllMatches();
        swapData(r, c, nr, nc);

        if (matches.length > 0) {
          let movePriority = matches.length;
          matches.forEach(m => {
            if (levelConfig.type === 1 && board[m.r][m.c].ice) movePriority += 5;
            if (levelConfig.type === 2 && board[m.r][m.c].type === levelConfig.targetCandy) movePriority += 4;
          });

          if (movePriority > maxScore) {
            maxScore = movePriority;
            bestMove = [{ r, c }, { r: nr, c: nc }];
          }
        }
      }
    }
  }
  return bestMove;
}

function scheduleHint() {
  clearHint();
  if (!playerState.hintEnabled) return;
  hintTimer = setTimeout(() => {
    hintPair = findValidMove();
    renderBoard();
  }, 1500);
}

function clearHint() {
  if (hintTimer) clearTimeout(hintTimer);
  hintPair = null;
}

function toggleHint() {
  playerState.hintEnabled = !playerState.hintEnabled;
  updateHintButtonUI();
  if (playerState.hintEnabled) {
    hintPair = findValidMove();
  } else {
    clearHint();
  }
  renderBoard();
  syncToCloud();
}

function updateHintButtonUI() {
  const btn = document.getElementById("hintToggleBtn");
  const text = document.getElementById("hintText");
  const dot = document.getElementById("hintDot");
  const info = document.getElementById("boardHintInfo");

  if (playerState.hintEnabled) {
    btn.className = "flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-300 font-bold transition";
    text.textContent = "Penunjuk: ON";
    dot.classList.remove("hidden");
    info.textContent = "💡 Ikuti permata berkedip biru";
  } else {
    btn.className = "flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-400 font-bold transition";
    text.textContent = "Penunjuk: OFF";
    dot.classList.add("hidden");
    info.textContent = "Mode Tantangan (Penunjuk dimatikan)";
  }
}

function shuffleBoard() {
  let pool = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].type !== -1) pool.push(board[r][c].type);
    }
  }
  pool.sort(() => Math.random() - 0.5);
  let i = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].type !== -1) board[r][c].type = pool[i++];
    }
  }
}

// ==========================================
// UPDATE UI & CEK MENANG / KALAH
// ==========================================
function updateMissionUI() {
  document.getElementById("movesLeft").textContent = moves;
  document.getElementById("currentScore").textContent = score.toLocaleString("id-ID");
  document.getElementById("missionTitle").textContent = levelConfig.name || `Level ${currentLevel}`;

  const descEl = document.getElementById("missionDesc");
  const badgeEl = document.getElementById("missionTargetBadge");
  const barEl = document.getElementById("missionProgress");
  let pct = 0;

  if (levelConfig.type === "score") {
    badgeEl.textContent = "🎯";
    descEl.textContent = `Capai ${levelConfig.targetScore.toLocaleString("id-ID")} Poin`;
    pct = Math.min(100, (score / levelConfig.targetScore) * 100);
  } else if (levelConfig.type === "ice") {
    badgeEl.textContent = "❄️";
    descEl.textContent = `Pecahkan Blok Es (Sisa: ${iceRemaining})`;
    pct = Math.min(100, ((levelConfig.iceCount - iceRemaining) / levelConfig.iceCount) * 100);
  } else if (levelConfig.type === "jelly") {
    badgeEl.textContent = "🍯";
    descEl.textContent = `Bersihkan Jelly Emas (Sisa: ${jellyRemaining})`;
    pct = Math.min(100, ((levelConfig.jellyCount - jellyRemaining) / levelConfig.jellyCount) * 100);
  } else {
    const icon = CANDIES[levelConfig.targetCandy].icon;
    const rem = Math.max(0, levelConfig.targetCandyCount - collectedCount);
    badgeEl.textContent = icon;
    descEl.textContent = `Kumpulkan ${levelConfig.targetCandyCount} ${icon} (Sisa: ${rem})`;
    pct = Math.min(100, (collectedCount / levelConfig.targetCandyCount) * 100);
  }

  barEl.style.width = `${pct}%`;
}

function checkGameState() {
  let isWin = false;
  if (levelConfig.type === "score" && score >= levelConfig.targetScore) isWin = true;
  if (levelConfig.type === "ice" && iceRemaining === 0) isWin = true;
  if (levelConfig.type === "jelly" && jellyRemaining === 0) isWin = true;
  if (levelConfig.type === "collect" && collectedCount >= levelConfig.targetCandyCount) isWin = true;

  if (isWin) {
    const bonus = moves * 60;
    const finalScore = score + bonus;
    score = finalScore;

    if (finalScore > playerState.highScore) playerState.highScore = finalScore;
    if (!playerState.levelScores[currentLevel] || finalScore > playerState.levelScores[currentLevel]) {
      playerState.levelScores[currentLevel] = finalScore;
    }
    if (currentLevel >= playerState.unlockedLevel) {
      playerState.unlockedLevel = currentLevel + 1;
    }

    updateHeaderUI();
    syncToCloud();

    document.getElementById("resultIcon").textContent = "🏆";
    document.getElementById("resultTitle").textContent = `Level ${currentLevel} Selesai!`;
    document.getElementById("resultSub").textContent = `Skor: ${finalScore.toLocaleString("id-ID")} (Bonus Sisa Langkah +${bonus})`;
    document.getElementById("nextLevelBtn").classList.remove("hidden");
    showResultModal();
  } else if (moves <= 0) {
    document.getElementById("resultIcon").textContent = "😢";
    document.getElementById("resultTitle").textContent = "Langkah Habis!";
    document.getElementById("resultSub").textContent = "Coba lagi dengan bantuan Penunjuk langkah!";
    document.getElementById("nextLevelBtn").classList.add("hidden");
    showResultModal();
  }
}

function showResultModal() {
  const modal = document.getElementById("resultModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function restartLevel() { startLevel(currentLevel); }
function nextLevel() { startLevel(currentLevel + 1); }

function showCombo(combo) {
  const toast = document.getElementById("comboToast");
  document.getElementById("comboText").textContent = `COMBO x${combo}! 🔥`;
  toast.classList.remove("opacity-0");
  setTimeout(() => toast.classList.add("opacity-0"), 800);
}

function updateHeaderUI() {
  document.getElementById("highScore").textContent = playerState.highScore.toLocaleString("id-ID");
  const authBtn = document.getElementById("authBtn");
  const statusEl = document.getElementById("syncStatus");

  if (playerState.username) {
    authBtn.textContent = `@${playerState.username}`;
    statusEl.textContent = `Cloud Sync: @${playerState.username}`;
    statusEl.className = "text-[11px] text-emerald-400 mt-0.5";
  } else {
    authBtn.textContent = "Login";
    statusEl.textContent = "Mode Tamu (Cache Lokal)";
    statusEl.className = "text-[11px] text-slate-400 mt-0.5";
  }
}

// ==========================================
// MODAL LEVEL & MODAL AUTH (HASHED PASSWORD)
// ==========================================
function openLevelModal() {
  const grid = document.getElementById("levelGrid");
  grid.innerHTML = "";
  const maxShow = Math.max(30, playerState.unlockedLevel + 10);

  for (let i = 1; i <= maxShow; i++) {
    const unlocked = i <= playerState.unlockedLevel;
    const btn = document.createElement("button");
    btn.className = `py-2.5 rounded-xl text-xs font-extrabold border transition ${
      i === currentLevel
        ? "bg-amber-400 text-slate-950 border-amber-300"
        : unlocked
        ? "bg-white/10 hover:bg-white/20 border-white/15 text-white"
        : "bg-slate-900/60 border-white/5 text-slate-600 cursor-not-allowed"
    }`;
    btn.textContent = unlocked ? i : "🔒";
    if (unlocked) {
      btn.onclick = () => {
        closeLevelModal();
        startLevel(i);
      };
    }
    grid.appendChild(btn);
  }

  const modal = document.getElementById("levelModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeLevelModal() {
  document.getElementById("levelModal").classList.add("hidden");
  document.getElementById("levelModal").classList.remove("flex");
}

function openAuthModal() {
  const modal = document.getElementById("authModal");
  const loggedView = document.getElementById("loggedInView");
  const form = document.getElementById("authForm");

  if (playerState.username) {
    form.classList.add("hidden");
    loggedView.classList.remove("hidden");
    loggedView.classList.add("flex");
    document.getElementById("loggedUserDisplay").textContent = `@${playerState.username}`;
  } else {
    form.classList.remove("hidden");
    loggedView.classList.add("hidden");
    loggedView.classList.remove("flex");
  }

  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeAuthModal() {
  document.getElementById("authModal").classList.add("hidden");
  document.getElementById("authModal").classList.remove("flex");
}

function setAuthMode(mode) {
  authMode = mode;
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const feedback = document.getElementById("authFeedback");
  const username = document.getElementById("authUser").value.trim();
  const rawPassword = document.getElementById("authPass").value.trim();

  if (GAS_URL.includes("MASUKKAN_URL")) {
    feedback.textContent = "Error: URL Google Apps Script belum dipasang di game.js!";
    feedback.className = "text-xs text-rose-400";
    feedback.classList.remove("hidden");
    return;
  }

  feedback.textContent = "Mengenkripsi password & menghubungkan...";
  feedback.className = "text-xs text-sky-400";
  feedback.classList.remove("hidden");

  try {
    // Hash password dengan SHA-256 sebelum dikirim ke server
    const passwordHash = await hashPasswordClient(username, rawPassword);

    const res = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: authMode,
        username,
        password_hash: passwordHash,
        level: playerState.unlockedLevel,
        high_score: playerState.highScore,
        level_scores: playerState.levelScores,
        hint_enabled: playerState.hintEnabled,
        local_level: playerState.unlockedLevel,
        local_high_score: playerState.highScore,
        local_level_scores: playerState.levelScores
      })
    });
    const data = await res.json();

    if (data.status === "success") {
      playerState.username = data.user.username;
      playerState.passwordHash = passwordHash;
      playerState.unlockedLevel = data.user.level;
      playerState.highScore = data.user.high_score;
      playerState.levelScores = data.user.level_scores || {};
      playerState.hintEnabled = data.user.hint_enabled;

      document.getElementById("authPass").value = "";
      saveLocalState();
      updateHeaderUI();
      updateHintButtonUI();
      closeAuthModal();
      startLevel(playerState.unlockedLevel);
    } else {
      feedback.textContent = data.message;
      feedback.className = "text-xs text-rose-400";
    }
  } catch (err) {
    feedback.textContent = "Gagal terhubung ke server. Cek koneksi internet.";
    feedback.className = "text-xs text-rose-400";
  }
}

function logoutUser() {
  playerState.username = null;
  playerState.passwordHash = null;
  saveLocalState();
  updateHeaderUI();
  closeAuthModal();
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ==========================================
// START GAME
// ==========================================
loadLocalState();
startLevel(currentLevel);
