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

const SPECIAL_ITEMS = {
  fish:          { icon: "🚀", bg: "from-emerald-500/45 to-teal-600/45 border-emerald-300" },
  striped_h:     { icon: "↔️", bg: "from-sky-500/45 to-blue-600/45 border-sky-300" },
  striped_v:     { icon: "↕️", bg: "from-rose-500/45 to-pink-600/45 border-rose-300" },
  wrapped:       { icon: "💣", bg: "from-amber-500/45 to-orange-600/45 border-amber-300" },
  wrapped_armed: { icon: "💥", bg: "from-orange-500/60 to-red-600/60 border-orange-300" },
  bomb:          { icon: "🌈", bg: "" }
};


const OBSTACLE_DEFS = {
  "-2": {
    getIcon: (hp) => (hp >= 2 ? "🧊" : "❄️"),
    getClass: (hp) => (hp >= 2 ? "ice-thick-layer" : "ice-layer"),
    color: "#7dd3fc",
    points: 55
  },
  "-3": {
    getIcon: (hp) => (hp >= 2 ? "🧇" : "🍯"),
    getClass: (hp) => (hp >= 2 ? "jelly-thick-layer" : "jelly-layer"),
    color: "#fde047",
    points: 50
  },
  "-4": {
    getIcon: () => "📦",
    getClass: () => "wood-layer",
    color: "#fb923c",
    points: 75
  },
  "-5": {
    getIcon: () => "🪨",
    getClass: () => "stone-layer",
    color: "#94a3b8",
    points: 110
  }
};

function isObstacleType(t) {
  return t === -2 || t === -3 || t === -4 || t === -5;
}

function rollNaturalSpecial(chance = 0.045) {
  if (Math.random() > chance) return null;
  const r = Math.random();
  if (r < 0.34) return "fish";
  if (r < 0.56) return "striped_h";
  if (r < 0.78) return "striped_v";
  if (r < 0.93) return "wrapped";
  return "bomb";
}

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
let boxRemaining = 0;
let stoneRemaining = 0;
let totalObstaclesStart = 0;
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
  pullFromCloudOnBoot();
}

// Tarik progres terbaru otomatis dari Cloud saat app dibuka / pindah device
async function pullFromCloudOnBoot() {
  if (!playerState.username || !playerState.passwordHash || GAS_URL.includes("MASUKKAN_URL")) return;

  const statusEl = document.getElementById("syncStatus");
  if (statusEl) {
    statusEl.textContent = "Menyinkronkan progres...";
    statusEl.className = "text-xs text-amber-400 mt-1.5";
  }

  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "login",
        username: playerState.username,
        password_hash: playerState.passwordHash,
        local_level: playerState.unlockedLevel,
        local_high_score: playerState.highScore,
        local_level_scores: playerState.levelScores
      })
    });
    const data = await res.json();

    if (data.status === "success" && data.user) {
      const cloudLevel = Number(data.user.level) || 1;
      const cloudHigh = Number(data.user.high_score) || 0;
      const prevUnlocked = playerState.unlockedLevel;

      playerState.unlockedLevel = Math.max(playerState.unlockedLevel, cloudLevel);
      playerState.highScore = Math.max(playerState.highScore, cloudHigh);
      playerState.levelScores = { ...(data.user.level_scores || {}), ...playerState.levelScores };
      if (typeof data.user.hint_enabled === "boolean") {
        playerState.hintEnabled = data.user.hint_enabled;
      }

      saveLocalState();
      updateHeaderUI();
      updateHintButtonUI();

      if (playerState.unlockedLevel > prevUnlocked) {
        clearBoardSession();
        currentLevel = playerState.unlockedLevel;
        updateHeaderUI();
        startLevel(currentLevel);
      }
    }
  } catch (err) {
    updateHeaderUI();
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && playerState.username) {
    pullFromCloudOnBoot();
  }
});

function saveLocalState() {
  localStorage.setItem("mygame_save_v1", JSON.stringify(playerState));
}

// Simpan kondisi papan saat ini agar bisa langsung lanjut saat refresh/keluar app
function saveBoardSession() {
  if (!board || board.length === 0) return;
  const sessionData = {
    currentLevel,
    board,
    score,
    moves,
    collectedCount,
    iceRemaining,
    jellyRemaining,
    boxRemaining,
    stoneRemaining,
    totalObstaclesStart
  };
  localStorage.setItem("mygame_active_board_v1", JSON.stringify(sessionData));
}

function clearBoardSession() {
  localStorage.removeItem("mygame_active_board_v1");
}

function resumeOrStartLevel() {
  const savedSession = localStorage.getItem("mygame_active_board_v1");
  if (savedSession) {
    try {
      const s = JSON.parse(savedSession);
      if (s && s.board && s.board.length === BOARD_SIZE && s.moves > 0) {
        currentLevel = s.currentLevel;
        levelConfig = getLevelConfig(currentLevel);
        board = s.board;
        score = s.score;
        moves = s.moves;
        collectedCount = s.collectedCount || 0;
        iceRemaining = s.iceRemaining || 0;
        jellyRemaining = s.jellyRemaining || 0;
        boxRemaining = s.boxRemaining || 0;
        stoneRemaining = s.stoneRemaining || 0;
        totalObstaclesStart = s.totalObstaclesStart || countTotalObstaclesRemaining();
        selectedTile = null;
        hintPair = null;
        isAnimating = false;

        document.getElementById("headerLevel").textContent = currentLevel;
        document.getElementById("missionLvlNum").textContent = currentLevel;
        updateMissionUI();
        renderBoard();
        scheduleHint();
        return;
      }
    } catch (e) {}
  }
  startLevel(currentLevel);
}

async function syncToCloud() {
  saveLocalState();
  if (!playerState.username || !playerState.passwordHash || GAS_URL.includes("MASUKKAN_URL")) return;

 const statusEl = document.getElementById("syncStatus");
  statusEl.textContent = "Menyimpan progres...";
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
      statusEl.textContent = `Halo, @${playerState.username}`;
      statusEl.className = "text-[11px] text-emerald-400 mt-0.5";
    }
  } catch (err) {
    statusEl.textContent = `Halo, @${playerState.username}`;
    statusEl.className = "text-[11px] text-slate-400 mt-0.5";
  }
}

// ==========================================
// INISIALISASI PAPAN & LOGIKA MATCH-3
// ==========================================
function countTotalObstaclesRemaining() {
  return iceRemaining + jellyRemaining + boxRemaining + stoneRemaining;
}

function calculateDynamicMoves(lvl, cfg) {
  const baseMoves = cfg.moves || 22;
  const difficultyPenalty = Math.floor((lvl - 1) / 5);
  const varietyPenalty = Math.max(0, (cfg.candyTypes - 4) * 2);
  let missionBonus = 0;

  if (cfg.type === "ice" || cfg.type === "jelly" || cfg.type === "mixed") {
    const obsCount = (cfg.iceCount || 0) + (cfg.jellyCount || 0) + (cfg.boxCount || 0) + (cfg.stoneCount || 0);
    const hardBonus = lvl >= 7 ? Math.ceil(obsCount * 0.35) : 0;
    missionBonus = Math.ceil(obsCount * 0.5) + hardBonus;
  } else if (cfg.type === "collect") {
    missionBonus = Math.ceil((cfg.targetCandyCount || 12) * 0.3);
  }

  const computed = baseMoves - difficultyPenalty - varietyPenalty + missionBonus;
  return Math.max(14, Math.min(38, computed));
}

async function startLevel(lvl) {
  currentLevel = lvl;
  levelConfig = getLevelConfig(lvl);
  score = 0;
  moves = calculateDynamicMoves(lvl, levelConfig);
  collectedCount = 0;
  iceRemaining = 0;
  jellyRemaining = 0;
  boxRemaining = 0;
  stoneRemaining = 0;
  totalObstaclesStart = 0;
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
        board[r][c] = { type: -1, ice: false, jelly: false };
        continue;
      }
      const chosenType = Math.floor(Math.random() * levelConfig.candyTypes);
      const naturalSp = rollNaturalSpecial(0.035);
      board[r][c] = { type: chosenType, special: naturalSp, ice: false, jelly: false, fallRows: r + 2, isNew: true };
    }
  }

// Rintangan Multi-Hit: Es (-2), Madu (-3), Peti Kayu (-4), dan Batu Obsidian (-5)
  let candidates = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].type >= 0) candidates.push([r, c]);
    }
  }
  candidates.sort(() => Math.random() - 0.5);

  const placeObstacles = (obsType, count, getHpFn) => {
    for (let i = 0; i < count && candidates.length > 0; i++) {
      const [ir, ic] = candidates.pop();
      const hp = getHpFn(i);
      board[ir][ic] = {
        type: obsType,
        hp,
        maxHp: hp,
        ice: obsType === -2,
        jelly: obsType === -3,
        special: null,
        isNew: true
      };
      if (obsType === -2) iceRemaining++;
      else if (obsType === -3) jellyRemaining++;
      else if (obsType === -4) boxRemaining++;
      else if (obsType === -5) stoneRemaining++;
      totalObstaclesStart++;
    }
  };

  // Hitung komposisi rintangan sesuai level
  let iceToSpawn = levelConfig.type === "ice" ? (levelConfig.iceCount || 6) : (levelConfig.iceCount || 0);
  let jellyToSpawn = levelConfig.type === "jelly" ? (levelConfig.jellyCount || 6) : (levelConfig.jellyCount || 0);
  let boxToSpawn = levelConfig.boxCount || (lvl >= 5 && lvl % 3 === 2 ? Math.min(5, 2 + Math.floor(lvl / 6)) : 0);
  let stoneToSpawn = levelConfig.stoneCount || (lvl >= 12 && lvl % 4 === 0 ? Math.min(4, 1 + Math.floor((lvl - 10) / 5)) : 0);

  // Level kelipatan 5 setelah level 10 jadi mode Campuran (Mixed Obstacles)
  if (lvl >= 10 && lvl % 5 === 0) {
    levelConfig = { ...levelConfig, type: "mixed", name: `Tantangan Campuran Lv.${lvl}` };
    iceToSpawn = Math.max(iceToSpawn, 4);
    jellyToSpawn = Math.max(jellyToSpawn, 4);
    boxToSpawn = Math.max(boxToSpawn, 3);
    stoneToSpawn = Math.max(stoneToSpawn, 2);
  }

  // Mulai level 7+, sebagian Es menjadi Es Kristal (2 HP); level 14+ mayoritas 2 HP
  placeObstacles(-2, iceToSpawn, () => {
    if (lvl >= 14) return Math.random() < 0.75 ? 2 : 1;
    if (lvl >= 7) return Math.random() < 0.45 ? 2 : 1;
    return 1;
  });

  // Mulai level 10+, sebagian Madu menjadi Sarang Madu Kental (2 HP)
  placeObstacles(-3, jellyToSpawn, () => {
    if (lvl >= 16) return Math.random() < 0.75 ? 2 : 1;
    if (lvl >= 10) return Math.random() < 0.45 ? 2 : 1;
    return 1;
  });

  // Peti Kayu (selalu 2 HP) & Batu Obsidian (selalu 3 HP)
  placeObstacles(-4, boxToSpawn, () => 2);
  placeObstacles(-5, stoneToSpawn, () => 3);

  updateMissionUI();
  renderBoard();

  const initialMatches = analyzeMatches();
  if (initialMatches.cells.length > 0) {
    isAnimating = true;
    await sleep(420);
    await processMatchesCascade(initialMatches, 1);
  await finishTurn();
  return;
  }

  if (!findValidMove()) {
    shuffleBoard();
    renderBoard();
  }
  saveBoardSession();
  scheduleHint();
}

function triggerBoardShake() {
  const boardEl = document.getElementById("board");
  if (!boardEl) return;
  boardEl.classList.remove("board-shake");
  void boardEl.offsetWidth;
  boardEl.classList.add("board-shake");
}

// Animasi tukar posisi fisik 2 kotak sebelum data papan ditukar
async function animateSwapTiles(r1, c1, r2, c2) {
  const boardEl = document.getElementById("board");
  const idx1 = r1 * BOARD_SIZE + c1;
  const idx2 = r2 * BOARD_SIZE + c2;
  const el1 = boardEl.children[idx1];
  const el2 = boardEl.children[idx2];

  if (!el1 || !el2) return;

  const rect1 = el1.getBoundingClientRect();
  const rect2 = el2.getBoundingClientRect();
  const dx = rect2.left - rect1.left;
  const dy = rect2.top - rect1.top;

  el1.style.zIndex = "30";
  el2.style.zIndex = "25";
  el1.style.transition = "transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)";
  el2.style.transition = "transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)";
  el1.style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`;
  el2.style.transform = `translate(${-dx}px, ${-dy}px) scale(0.95)`;

  await sleep(205);

  el1.style.transition = "";
  el2.style.transition = "";
  el1.style.transform = "";
  el2.style.transform = "";
  el1.style.zIndex = "";
  el2.style.zIndex = "";
}

function applyFallAnimation(el, cell, c) {
  if (!cell.fallRows || cell.fallRows <= 0) return;
  const distPct = cell.fallRows * 108;
  const dur = Math.min(0.48, 0.24 + cell.fallRows * 0.045);
  const delay = c * 18; // Efek gelombang halus antar kolom
  el.style.setProperty("--fall-offset", `-${distPct}%`);
  el.style.setProperty("--fall-dur", `${dur}s`);
  el.style.setProperty("--fall-delay", `${delay}ms`);
  el.classList.add("tile-fall");
  cell.fallRows = 0;
}

function renderBoard() {
  const boardEl = document.getElementById("board");
  boardEl.innerHTML = "";

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r][c];
      const tileEl = document.createElement("div");

      // Jika sedang kosong sementara (null) saat jatuh
      if (!cell || cell.type === null) {
        tileEl.className = "w-full h-full rounded-xl opacity-0 pointer-events-none";
        boardEl.appendChild(tileEl);
        continue;
      }

      // Jika lubang permanen (hole)
      if (cell.type === -1) {
        tileEl.className = "w-full h-full rounded-xl hole-tile pointer-events-none";
        boardEl.appendChild(tileEl);
        continue;
      }

      const destroyClass = cell.destroying ? "tile-destroying" : "";
      const hitCrackClass = cell.justHit ? "tile-hit-crack" : "";

      // Render Semua Blok Rintangan Murni (-2 Es, -3 Madu, -4 Peti Kayu, -5 Batu Obsidian)
      if (isObstacleType(cell.type)) {
        const def = OBSTACLE_DEFS[String(cell.type)];
        const hp = cell.hp || 1;
        tileEl.className = `tile tile-emoji relative w-full h-full rounded-xl ${def.getClass(hp)} flex items-center justify-center select-none ${destroyClass} ${hitCrackClass}`;
        tileEl.textContent = def.getIcon(hp);

        // Tampilkan badge angka sisa ketahanan jika HP > 1
        if (hp > 1) {
          const hpBadge = document.createElement("span");
          hpBadge.className = "absolute bottom-0.5 right-1 px-1.5 py-0.2 rounded-md bg-slate-950/80 border border-white/25 text-[10px] font-black text-white leading-tight shadow";
          hpBadge.textContent = hp;
          tileEl.appendChild(hpBadge);
        }

        applyFallAnimation(tileEl, cell, c);
        cell.isNew = false;
        cell.justHit = false;
        boardEl.appendChild(tileEl);
        continue;
      }

      const isSelected = selectedTile && selectedTile.r === r && selectedTile.c === c;
      const isHint = playerState.hintEnabled && hintPair &&
        ((hintPair[0].r === r && hintPair[0].c === c) || (hintPair[1].r === r && hintPair[1].c === c));

      const baseCandy = CANDIES[cell.type] || CANDIES[0];
      const spInfo = cell.special ? SPECIAL_ITEMS[cell.special] : null;
      const displayIcon = spInfo ? spInfo.icon : baseCandy.icon;
      const displayBg = spInfo ? (spInfo.bg || baseCandy.bg) : baseCandy.bg;

      let specialClass = "";
      if (cell.special === "striped_h") specialClass = "special-striped-h";
      else if (cell.special === "striped_v") specialClass = "special-striped-v";
      else if (cell.special === "wrapped") specialClass = "special-wrapped";
      else if (cell.special === "wrapped_armed") specialClass = "special-wrapped-armed";
      else if (cell.special === "fish") specialClass = "special-fish";
      else if (cell.special === "bomb") specialClass = "special-bomb";

      const spawnClass = cell.spawnSpecial ? "tile-spawn-special" : "";
      tileEl.className = `tile tile-emoji relative w-full h-full rounded-xl bg-gradient-to-br ${displayBg} border flex items-center justify-center cursor-pointer select-none ${isSelected ? "tile-selected" : ""} ${isHint ? "tile-hint" : ""} ${specialClass} ${spawnClass} ${destroyClass}`;
      tileEl.textContent = displayIcon;

      applyFallAnimation(tileEl, cell, c);
      cell.isNew = false;
      cell.spawnSpecial = false;

      if (spInfo && cell.special !== "bomb") {
        const colorDot = document.createElement("span");
        colorDot.className = "absolute bottom-0.5 right-1 text-[10px] leading-none drop-shadow pointer-events-none";
        colorDot.textContent = baseCandy.icon;
        tileEl.appendChild(colorDot);
      }

      tileEl.addEventListener("pointerdown", (e) => handlePointerDown(e, r, c));
      boardEl.appendChild(tileEl);
    }
  }
  renderHoleLogos();
  resizeBoardToFit();
}

// Pasang logo game (icon.svg) secara otomatis di tengah lubang papan
function renderHoleLogos() {
  const layer = document.getElementById("boardHoleBadges");
  if (!layer) return;
  layer.innerHTML = "";

  const isHole = (r, c) =>
    r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r]?.[c]?.type === -1;

  const visited = new Set();

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const key = `${r},${c}`;
      if (!isHole(r, c) || visited.has(key)) continue;

      // Cek apakah lubang membentuk blok 2x2 (seperti tengah papan Level 42)
      if (
        isHole(r, c + 1) &&
        isHole(r + 1, c) &&
        isHole(r + 1, c + 1) &&
        !visited.has(`${r},${c + 1}`) &&
        !visited.has(`${r + 1},${c}`) &&
        !visited.has(`${r + 1},${c + 1}`)
      ) {
        visited.add(key);
        visited.add(`${r},${c + 1}`);
        visited.add(`${r + 1},${c}`);
        visited.add(`${r + 1},${c + 1}`);

        const badge = document.createElement("div");
        badge.style.position = "absolute";
        badge.style.left = `${(c / BOARD_SIZE) * 100}%`;
        badge.style.top = `${(r / BOARD_SIZE) * 100}%`;
        badge.style.width = `${(2 / BOARD_SIZE) * 100}%`;
        badge.style.height = `${(2 / BOARD_SIZE) * 100}%`;
        badge.className = "flex items-center justify-center p-1.5";
        badge.innerHTML = `
          <div class="w-full h-full rounded-2xl bg-slate-900/80 border border-indigo-400/25 shadow-inner flex items-center justify-center p-2">
            <img src="icon.svg" alt="MyGame" class="w-full h-full object-contain opacity-85 drop-shadow" />
          </div>
        `;
        layer.appendChild(badge);
      } else {
        visited.add(key);
        const badge = document.createElement("div");
        badge.style.position = "absolute";
        badge.style.left = `${(c / BOARD_SIZE) * 100}%`;
        badge.style.top = `${(r / BOARD_SIZE) * 100}%`;
        badge.style.width = `${(1 / BOARD_SIZE) * 100}%`;
        badge.style.height = `${(1 / BOARD_SIZE) * 100}%`;
        badge.className = "flex items-center justify-center p-1";
        badge.innerHTML = `
          <img src="icon.svg" alt="MyGame" class="w-3/4 h-3/4 object-contain opacity-45" />
        `;
        layer.appendChild(badge);
      }
    }
  }
}
// ==========================================
// KONTROL SWIPE & TAP (RESPONSIF MOBILE & DESKTOP)
// ==========================================
let startX = 0, startY = 0, activeDrag = null;

function handlePointerDown(e, r, c) {
  if (isAnimating || moves <= 0) return;
  if (e.cancelable) e.preventDefault();

  startX = e.clientX;
  startY = e.clientY;
  activeDrag = { r, c, pointerId: e.pointerId };

  if (e.currentTarget && e.currentTarget.setPointerCapture) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {}
  }

  const onPointerMove = (moveEvent) => {
    if (!activeDrag) return;
    const dx = moveEvent.clientX - startX;
    const dy = moveEvent.clientY - startY;

    if (Math.abs(dx) > 16 || Math.abs(dy) > 16) {
      const originR = activeDrag.r;
      const originC = activeDrag.c;
      let targetR = originR;
      let targetC = originC;

      if (Math.abs(dx) > Math.abs(dy)) {
        targetC += dx > 0 ? 1 : -1;
      } else {
        targetR += dy > 0 ? 1 : -1;
      }

      cleanup();
      if (isSwappableCell(originR, originC) && isSwappableCell(targetR, targetC)) {
        selectedTile = null;
        attemptSwap(originR, originC, targetR, targetC);
      }
    }
  };

  const onPointerUp = () => {
    if (activeDrag) {
      const { r: tapR, c: tapC } = activeDrag;
      cleanup();
      handleTileClick(tapR, tapC);
    }
  };

  const cleanup = () => {
    activeDrag = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", cleanup);
  };

  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", cleanup);
}

function handleTileClick(r, c) {
  if (!selectedTile) {
    selectedTile = { r, c };
    renderBoard();
    return;
  }
  if (selectedTile.r === r && selectedTile.c === c) {
    selectedTile = null;
    if (board[r][c]?.special) {
      activateSingleSpecial(r, c);
      return;
    }
    renderBoard();
    return;
  }
  const isAdjacent = Math.abs(selectedTile.r - r) + Math.abs(selectedTile.c - c) === 1;
  if (isAdjacent && isSwappableCell(selectedTile.r, selectedTile.c) && isSwappableCell(r, c)) {
    const prev = selectedTile;
    selectedTile = null;
    attemptSwap(prev.r, prev.c, r, c);
  } else if (isSwappableCell(r, c)) {
    selectedTile = { r, c };
    renderBoard();
  }
}

async function activateSingleSpecial(r, c) {
  if (isAnimating || moves <= 0 || !board[r][c]?.special) return;
  isAnimating = true;
  clearHint();
  moves--;

  const coordSet = new Set([`${r},${c}`]);
  await destroySetWithChainReaction(coordSet, 1);
await applyGravityAndCascade(2);
await finishTurn();
}

function isValidCell(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r][c].type !== -1;
}

function isSwappableCell(r, c) {
  return isValidCell(r, c) && board[r][c].type >= 0;
}

let lastSwapCoords = null;

function swapData(r1, c1, r2, c2) {
  const tempType = board[r1][c1].type;
  const tempSpecial = board[r1][c1].special || null;
  board[r1][c1].type = board[r2][c2].type;
  board[r1][c1].special = board[r2][c2].special || null;
  board[r2][c2].type = tempType;
  board[r2][c2].special = tempSpecial;
}

async function attemptSwap(r1, c1, r2, c2) {
  isAnimating = true;
  clearHint();
  lastSwapCoords = [{ r: r1, c: c1 }, { r: r2, c: c2 }];

  // Animasi fisik meluncur saling bertukar
  await animateSwapTiles(r1, c1, r2, c2);
  swapData(r1, c1, r2, c2);
  renderBoard();

  const cellA = board[r1][c1];
  const cellB = board[r2][c2];

  // 1. Cek Kombinasi Permen Spesial atau Color Bomb
  const comboHandled = await handleSpecialSwapCombo(r1, c1, r2, c2, cellA, cellB);
  if (comboHandled) {
  moves--;
  await applyGravityAndCascade(2);
  await finishTurn();
  return;
}

  // 2. Cek Match Biasa / Pembentukan Permen Spesial
  const matchData = analyzeMatches();
  if (matchData.cells.length === 0) {
    await animateSwapTiles(r1, c1, r2, c2);
    swapData(r1, c1, r2, c2);
    renderBoard();
    isAnimating = false;
    scheduleHint();
    return;
  }

  moves--;
await processMatchesCascade(matchData, 1);
await finishTurn();
}

async function finishTurn() {
  // Pengaman: pastikan tidak ada sisa wrapped_armed yang tertinggal di papan
  let leftoverBombs = new Set();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c]?.special === "wrapped_armed") {
        leftoverBombs.add(`${r},${c}`);
      }
    }
  }
  if (leftoverBombs.size > 0) {
    await destroySetWithChainReaction(leftoverBombs, 2);
    await applyGravityAndCascade(2);
  }

  if (!findValidMove()) {
    shuffleBoard();
    renderBoard();
  }
  isAnimating = false;
  saveBoardSession();
  checkGameState();
  if (moves > 0) scheduleHint();
}

// Efek visual sinar laser baris/kolom
function spawnBeam(isHorizontal, index) {
  const boardEl = document.getElementById("board");
  const rect = boardEl.getBoundingClientRect();
  const beam = document.createElement("div");
  beam.className = "beam-effect";
  if (isHorizontal) {
    const cellH = rect.height / BOARD_SIZE;
    beam.style.left = `${rect.left}px`;
    beam.style.top = `${rect.top + index * cellH + cellH * 0.2}px`;
    beam.style.width = `${rect.width}px`;
    beam.style.height = `${cellH * 0.6}px`;
  } else {
    const cellW = rect.width / BOARD_SIZE;
    beam.style.top = `${rect.top}px`;
    beam.style.left = `${rect.left + index * cellW + cellW * 0.2}px`;
    beam.style.height = `${rect.height}px`;
    beam.style.width = `${cellW * 0.6}px`;
  }
  document.body.appendChild(beam);
  setTimeout(() => beam.remove(), 360);
}

// Logika Kombinasi 2 Permen Spesial & Color Bomb
async function handleSpecialSwapCombo(r1, c1, r2, c2, cellA, cellB) {
  const spA = cellA.special;
  const spB = cellB.special;

  if (!spA && !spB) return false;

  let toDestroy = new Set();
  const addCoord = (r, c) => {
    if (isValidCell(r, c)) toDestroy.add(`${r},${c}`);
  };

  // KASUS 1: Color Bomb + Color Bomb (Hancurkan seluruh papan!)
  if (spA === "bomb" && spB === "bomb") {
    showCombo("MEGA NOVA!");
    for (let r = 0; r < BOARD_SIZE; r++) {
      spawnBeam(true, r);
      for (let c = 0; c < BOARD_SIZE; c++) addCoord(r, c);
    }
  }
  // KASUS 2: Color Bomb + Permen Biasa / Spesial
  else if (spA === "bomb" || spB === "bomb") {
    const bombCell = spA === "bomb" ? { r: r1, c: c1 } : { r: r2, c: c2 };
    const otherCell = spA === "bomb" ? cellB : cellA;
    const targetColor = otherCell.type;
    const inheritedSpecial = otherCell.special;

    addCoord(bombCell.r, bombCell.c);
    showCombo(inheritedSpecial ? "SUPER COLOR COMBO!" : "COLOR BOMB!");

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board[r][c].type === targetColor) {
          if (inheritedSpecial) {
            board[r][c].special = inheritedSpecial;
          }
          addCoord(r, c);
        }
      }
    }
  }
  // KASUS 3: Dua Permen Spesial Saling Ditukar (Striped/Wrapped)
  else if (spA && spB) {
    addCoord(r1, c1);
    addCoord(r2, c2);

    // Striped + Striped -> Hancurkan baris & kolom sekaligus
    if (spA.startsWith("striped") && spB.startsWith("striped")) {
      showCombo("CROSS LASER!");
      spawnBeam(true, r2);
      spawnBeam(false, c2);
      for (let i = 0; i < BOARD_SIZE; i++) {
        addCoord(r2, i);
        addCoord(i, c2);
      }
    }
    // Striped + Wrapped -> Raksasa 3 baris & 3 kolom!
    else if ((spA.startsWith("striped") && spB === "wrapped") || (spA === "wrapped" && spB.startsWith("striped"))) {
      showCombo("GIANT BLAST!");
      for (let d = -1; d <= 1; d++) {
        if (r2 + d >= 0 && r2 + d < BOARD_SIZE) spawnBeam(true, r2 + d);
        if (c2 + d >= 0 && c2 + d < BOARD_SIZE) spawnBeam(false, c2 + d);
        for (let i = 0; i < BOARD_SIZE; i++) {
          addCoord(r2 + d, i);
          addCoord(i, c2 + d);
        }
      }
    }
    // Wrapped + Wrapped -> Ledakan area 5x5!
    else if (spA === "wrapped" && spB === "wrapped") {
      showCombo("ULTRA BOOM!");
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) addCoord(r2 + dr, c2 + dc);
      }
    }
    // Fish + Fish -> 3 Roket Pencari Target sekaligus!
    else if (spA === "fish" && spB === "fish") {
      showCombo("TRIPLE ROCKET!");
      const targets = pickSmartTargets(3, toDestroy);
      targets.forEach(t => {
        spawnParticles(t.r, t.c, "#34d399", "🚀");
        addCoord(t.r, t.c);
      });
    }
    // Fish + Striped / Wrapped -> Roket bawa efek ledakan ke target!
    else if (spA === "fish" || spB === "fish") {
      const otherSp = spA === "fish" ? spB : spA;
      showCombo("ROCKET BLAST!");
      const targets = pickSmartTargets(1, toDestroy);
      targets.forEach(t => {
        board[t.r][t.c].special = otherSp;
        spawnParticles(t.r, t.c, "#34d399", "🚀");
        addCoord(t.r, t.c);
      });
    }
  } else {
    return false;
  }

  // Eksekusi penghancuran berantai jika mengenai permen spesial lain
  await destroySetWithChainReaction(toDestroy, 2);
  return true;
}

// ==========================================
// DETEKSI MATCH, COMBO & GRAVITASI
// ==========================================
// Analisis kecocokan lengkap dengan pembentukan Permen Spesial
function analyzeMatches() {
  let matchedSet = new Set();
  let hGroups = [];
  let vGroups = [];

  // Cek Horizontal
  for (let r = 0; r < BOARD_SIZE; r++) {
    let c = 0;
    while (c < BOARD_SIZE - 2) {
      const t = board[r][c].type;
      if (t === -1 || t === null || board[r][c].special === "bomb") { c++; continue; }
      if (board[r][c+1].type === t && board[r][c+2].type === t) {
        let group = [];
        let k = c;
        while (k < BOARD_SIZE && board[r][k].type === t && board[r][k].special !== "bomb") {
          group.push({ r, c: k });
          matchedSet.add(`${r},${k}`);
          k++;
        }
        hGroups.push({ type: t, cells: group });
        c = k;
      } else {
        c++;
      }
    }
  }

  // Cek Vertical
  for (let c = 0; c < BOARD_SIZE; c++) {
    let r = 0;
    while (r < BOARD_SIZE - 2) {
      const t = board[r][c].type;
      if (t === -1 || t === null || board[r][c].special === "bomb") { r++; continue; }
      if (board[r+1][c].type === t && board[r+2][c].type === t) {
        let group = [];
        let k = r;
        while (k < BOARD_SIZE && board[k][c].type === t && board[k][c].special !== "bomb") {
          group.push({ r: k, c });
          matchedSet.add(`${k},${c}`);
          k++;
        }
        vGroups.push({ type: t, cells: group });
        r = k;
      } else {
        r++;
      }
    }
  }

  // Tentukan Permen Spesial yang terbentuk
  let specialSpawns = [];
  let usedInSpecial = new Set();

  // 1. Cek Match-5 Lurus -> Color Bomb
  [...hGroups, ...vGroups].forEach(g => {
    if (g.cells.length >= 5) {
      const pivot = pickPivotCell(g.cells);
      specialSpawns.push({ r: pivot.r, c: pivot.c, type: g.type, special: "bomb" });
      g.cells.forEach(cell => usedInSpecial.add(`${cell.r},${cell.c}`));
    }
  });

  // 2. Cek Bentuk L / T (Perpotongan H & V) -> Wrapped Candy
  hGroups.forEach(hg => {
    vGroups.forEach(vg => {
      if (hg.type !== vg.type) return;
      const intersect = hg.cells.find(hc => vg.cells.some(vc => vc.r === hc.r && vc.c === hc.c));
      if (intersect && !usedInSpecial.has(`${intersect.r},${intersect.c}`)) {
        specialSpawns.push({ r: intersect.r, c: intersect.c, type: hg.type, special: "wrapped" });
        hg.cells.forEach(cell => usedInSpecial.add(`${cell.r},${cell.c}`));
        vg.cells.forEach(cell => usedInSpecial.add(`${cell.r},${cell.c}`));
      }
    });
  });

  // 3. Cek Match-4 Lurus -> Striped Candy
  hGroups.forEach(g => {
    if (g.cells.length === 4 && !g.cells.some(cell => usedInSpecial.has(`${cell.r},${cell.c}`))) {
      const pivot = pickPivotCell(g.cells);
      specialSpawns.push({ r: pivot.r, c: pivot.c, type: g.type, special: "striped_v" });
      g.cells.forEach(cell => usedInSpecial.add(`${cell.r},${cell.c}`));
    }
  });
  vGroups.forEach(g => {
    if (g.cells.length === 4 && !g.cells.some(cell => usedInSpecial.has(`${cell.r},${cell.c}`))) {
      const pivot = pickPivotCell(g.cells);
      specialSpawns.push({ r: pivot.r, c: pivot.c, type: g.type, special: "striped_h" });
      g.cells.forEach(cell => usedInSpecial.add(`${cell.r},${cell.c}`));
    }
  });

  // 4. Cek Bentuk Persegi 2x2 -> Roket Pencari Target (Fish)
  for (let r = 0; r < BOARD_SIZE - 1; r++) {
    for (let c = 0; c < BOARD_SIZE - 1; c++) {
      const t = board[r][c].type;
      if (t === -1 || t === null || board[r][c].special === "bomb") continue;

      const squareCells = [
        { r, c },
        { r, c: c + 1 },
        { r: r + 1, c },
        { r: r + 1, c: c + 1 }
      ];

      const isSquareMatch = squareCells.every(
        sc => board[sc.r][sc.c].type === t && board[sc.r][sc.c].special !== "bomb"
      );

      if (isSquareMatch) {
        squareCells.forEach(sc => matchedSet.add(`${sc.r},${sc.c}`));
        const alreadySpecial = squareCells.some(sc => usedInSpecial.has(`${sc.r},${sc.c}`));
        if (!alreadySpecial) {
          const pivot = pickPivotCell(squareCells);
          specialSpawns.push({ r: pivot.r, c: pivot.c, type: t, special: "fish" });
          squareCells.forEach(sc => usedInSpecial.add(`${sc.r},${sc.c}`));
        }
      }
    }
  }

  const cells = Array.from(matchedSet).map(str => {
    const [r, c] = str.split(",").map(Number);
    return { r, c };
  });

  return { cells, specialSpawns };
}

// Cari target prioritas misi untuk Roket Persegi (Es > Jelly > Permen Target > Acak)
function pickSmartTargets(count = 1, excludeSet = new Set()) {
  let priority = [];
  let fallback = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const key = `${r},${c}`;
      const cell = board[r][c];
      if (!cell || cell.type === -1 || cell.type === null || excludeSet.has(key)) continue;

      if (
        isObstacleType(cell.type) ||
        (levelConfig.type === "collect" && cell.type === levelConfig.targetCandy)
      ) {
        priority.push({ r, c });
      } else {
        fallback.push({ r, c });
      }
    }
  }

  priority.sort(() => Math.random() - 0.5);
  fallback.sort(() => Math.random() - 0.5);
  return [...priority, ...fallback].slice(0, count);
}

function pickPivotCell(cells) {
  if (lastSwapCoords) {
    const swapped = cells.find(cell =>
      (cell.r === lastSwapCoords[0].r && cell.c === lastSwapCoords[0].c) ||
      (cell.r === lastSwapCoords[1].r && cell.c === lastSwapCoords[1].c)
    );
    if (swapped) return swapped;
  }
  return cells[Math.floor(cells.length / 2)];
}

// Helper kompatibilitas untuk findValidMove
function findAllMatches() {
  return analyzeMatches().cells;
}

const PARTICLE_COLORS = ["#fb7185", "#facc15", "#4ade80", "#38bdf8", "#c084fc", "#fb923c"];

// Reaksi Berantai Ledakan Permen Spesial
async function destroySetWithChainReaction(coordSet, combo) {
  let queue = Array.from(coordSet);
  let processed = new Set();

  while (queue.length > 0) {
    const key = queue.shift();
    if (processed.has(key)) continue;
    processed.add(key);

    const [r, c] = key.split(",").map(Number);
    const cell = board[r]?.[c];
    if (!cell || cell.type === -1 || cell.type === null) continue;

    // Jika kotak ini punya efek spesial, picu ledakannya!
    if (cell.special === "striped_h") {
      spawnBeam(true, r);
      for (let i = 0; i < BOARD_SIZE; i++) queue.push(`${r},${i}`);
    } else if (cell.special === "striped_v") {
      spawnBeam(false, c);
      for (let i = 0; i < BOARD_SIZE; i++) queue.push(`${i},${c}`);
    } else if (cell.special === "wrapped" || cell.special === "wrapped_armed") {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (isValidCell(r + dr, c + dc)) queue.push(`${r + dr},${c + dc}`);
        }
      }
    } else if (cell.special === "fish") {
      const targets = pickSmartTargets(1, processed);
      targets.forEach(t => {
        spawnParticles(t.r, t.c, "#34d399", "🚀");
        queue.push(`${t.r},${t.c}`);
      });
    } else if (cell.special === "bomb") {
      const randColor = Math.floor(Math.random() * levelConfig.candyTypes);
      for (let rr = 0; rr < BOARD_SIZE; rr++) {
        for (let cc = 0; cc < BOARD_SIZE; cc++) {
          if (board[rr][cc].type === randColor) queue.push(`${rr},${cc}`);
        }
      }
    }
  }

  // Sertakan rintangan yang bersentuhan langsung dengan buah yang meledak/cocok
  const initialTargets = Array.from(processed);
  initialTargets.forEach(key => {
    const [r, c] = key.split(",").map(Number);
    const neighbors = [[r-1, c], [r+1, c], [r, c-1], [r, c+1]];
    neighbors.forEach(([nr, nc]) => {
      if (isValidCell(nr, nc) && isObstacleType(board[nr][nc].type)) {
        processed.add(`${nr},${nc}`);
      }
    });
  });

  if (processed.size >= 5 || combo >= 2) {
    triggerBoardShake();
  }

  playPopSound(combo);
  let idx = 0;
  processed.forEach(key => {
    const [r, c] = key.split(",").map(Number);
    const cell = board[r][c];
    if (!cell || cell.type === -1 || cell.type === null) return;

    const pts = 35 * combo;

    // Jika kotak adalah Blok Rintangan Multi-Hit (-2, -3, -4, -5)
    if (isObstacleType(cell.type)) {
      const def = OBSTACLE_DEFS[String(cell.type)];
      cell.hp = (cell.hp || 1) - 1;
      spawnParticles(r, c, def.color, cell.hp > 0 ? "CRACK!" : `+${def.points}`);

      if (cell.hp > 0) {
        // Belum pecah sepenuhnya -> retak & turun tingkat
        cell.justHit = true;
        score += 25;
      } else {
        // HP habis -> hancur total!
        if (cell.type === -2) iceRemaining = Math.max(0, iceRemaining - 1);
        else if (cell.type === -3) jellyRemaining = Math.max(0, jellyRemaining - 1);
        else if (cell.type === -4) boxRemaining = Math.max(0, boxRemaining - 1);
        else if (cell.type === -5) stoneRemaining = Math.max(0, stoneRemaining - 1);

        cell.ice = false;
        cell.jelly = false;
        cell.destroying = true;
        score += def.points;
      }
      idx++;
      return;
    }

    const color = PARTICLE_COLORS[cell.type] || "#ffffff";
    if (levelConfig.type === "collect" && cell.type === levelConfig.targetCandy) {
      collectedCount++;
    }

    const wasWrapped = cell.special === "wrapped";
    spawnParticles(r, c, color, idx === 0 ? `+${pts * processed.size}` : null);

    if (wasWrapped) {
      // Ubah ke fase ledakan kedua (💥) lalu ikut terhapus di siklus berikutnya
      cell.special = "wrapped_armed";
      cell.spawnSpecial = true;
    } else {
      cell.destroying = true;
    }

    score += pts;
    idx++;
  });

  // Render fase animasi retak / mengecil dulu sebelum kotak dikosongkan
  updateMissionUI();
  renderBoard();
  await sleep(250);

  // Kosongkan kotak yang sudah selesai beranimasi hancur
  processed.forEach(key => {
    const [r, c] = key.split(",").map(Number);
    const cell = board[r][c];
    if (!cell || !cell.destroying) return;
    cell.destroying = false;
    cell.type = null;
    cell.special = null;
    cell.hp = 0;
  });
}

async function processMatchesCascade(matchData, combo) {
  if (combo > 1) showCombo(combo);
  lastSwapCoords = null;

  const coordSet = new Set(matchData.cells.map(m => `${m.r},${m.c}`));
  await destroySetWithChainReaction(coordSet, combo);

  // Munculkan Permen Spesial hasil Match-4 / L / T / Match-5 dengan efek pop
  matchData.specialSpawns.forEach(sp => {
    if (board[sp.r]?.[sp.c] && board[sp.r][sp.c].type !== -1) {
      board[sp.r][sp.c].type = sp.type;
      board[sp.r][sp.c].special = sp.special;
      board[sp.r][sp.c].spawnSpecial = true;
      board[sp.r][sp.c].isNew = true;
    }
  });

  await applyGravityAndCascade(combo + 1);
}

async function applyGravityAndCascade(nextCombo) {
  let maxDropDistance = 0;

  // Gravitasi jatuh ke bawah beserta perhitungan jarak jatuh tiap kotak
  for (let c = 0; c < BOARD_SIZE; c++) {
    let validCells = [];
   for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c].type !== -1 && board[r][c].type !== null) {
        validCells.push({
          fromRow: r,
          type: board[r][c].type,
          hp: board[r][c].hp || 0,
          maxHp: board[r][c].maxHp || 0,
          special: board[r][c].special || null,
          spawnSpecial: board[r][c].spawnSpecial || false,
          ice: board[r][c].type === -2,
          jelly: board[r][c].type === -3
        });
      }
    }
    let idx = 0;
    let spawnCount = 0;
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c].type === -1) continue;
      if (idx < validCells.length) {
        const dropDist = r - validCells[idx].fromRow;
        if (dropDist > maxDropDistance) maxDropDistance = dropDist;
        board[r][c].type = validCells[idx].type;
        board[r][c].hp = validCells[idx].hp;
        board[r][c].maxHp = validCells[idx].maxHp;
        board[r][c].special = validCells[idx].special;
        board[r][c].spawnSpecial = validCells[idx].spawnSpecial;
        board[r][c].ice = validCells[idx].ice;
        board[r][c].jelly = validCells[idx].jelly;
        board[r][c].fallRows = dropDist;
        board[r][c].isNew = dropDist > 0;
        idx++;
      } else {
        spawnCount++;
        const dropDist = r + spawnCount + 1;
        if (dropDist > maxDropDistance) maxDropDistance = dropDist;
        board[r][c].type = Math.floor(Math.random() * levelConfig.candyTypes);
        board[r][c].special = rollNaturalSpecial(0.05);
        board[r][c].spawnSpecial = false;
        board[r][c].ice = false;
        board[r][c].jelly = false;
        board[r][c].fallRows = dropDist;
        board[r][c].isNew = true;
      }
    }
  }

  renderBoard();
  const waitMs = Math.min(480, 260 + maxDropDistance * 32);
  await sleep(waitMs);

  // Picu ledakan kedua untuk semua Bom yang sudah aktif (fase wrapped_armed / 💥)
  let secondBlastSet = new Set();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].special === "wrapped_armed") {
        secondBlastSet.add(`${r},${c}`);
      }
    }
  }

  if (secondBlastSet.size > 0) {
    await sleep(160);
    await destroySetWithChainReaction(secondBlastSet, nextCombo);
    await applyGravityAndCascade(nextCombo + 1);
    return;
  }

  const nextMatchData = analyzeMatches();
  if (nextMatchData.cells.length > 0) {
    await processMatchesCascade(nextMatchData, nextCombo);
    return;
  }
}

// ==========================================
// SMART HINT SYSTEM (PENUNJUK LANGKAH MENANG)
// ==========================================
function findValidMove() {
  let bestMove = null;
  let maxScore = -1;

  const dirs = [[0, 1], [1, 0]];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!isSwappableCell(r, c)) continue;

      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (!isSwappableCell(nr, nc)) continue;

        const spA = board[r][c].special;
        const spB = board[nr][nc].special;
        let movePriority = 0;

        if (spA === "bomb" && spB === "bomb") {
          movePriority += 200;
        } else if (spA && spB) {
          movePriority += 120;
        } else if (spA === "bomb" || spB === "bomb") {
          const targetType = spA === "bomb" ? board[nr][nc].type : board[r][c].type;
          let countTarget = 0;
          for (let rr = 0; rr < BOARD_SIZE; rr++) {
            for (let cc = 0; cc < BOARD_SIZE; cc++) {
              if (board[rr][cc].type === targetType) countTarget++;
            }
          }
          movePriority += 75 + countTarget * 4;
        }

        swapData(r, c, nr, nc);
        const analysis = analyzeMatches();
        swapData(r, c, nr, nc);

        if (analysis.cells.length > 0) {
          movePriority += analysis.cells.length * 5;
          movePriority += analysis.specialSpawns.length * 35;

          analysis.cells.forEach(m => {
            const cell = board[m.r][m.c];
            if (cell.special) movePriority += 40;
            if (levelConfig.type === "collect" && cell.type === levelConfig.targetCandy) {
              movePriority += 30;
            }

            const adj = [[m.r-1, m.c], [m.r+1, m.c], [m.r, m.c-1], [m.r, m.c+1]];
            adj.forEach(([ar, ac]) => {
              if (isValidCell(ar, ac) && isObstacleType(board[ar][ac].type)) {
                movePriority += 45 + (board[ar][ac].hp || 1) * 10;
              }
            });
          });
        }

        if (movePriority > 0 && movePriority > maxScore) {
          maxScore = movePriority;
          bestMove = [{ r, c }, { r: nr, c: nc }];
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
  const toggleBtn = document.getElementById("settingsHintToggle");
  const knob = document.getElementById("settingsHintKnob");
  if (!toggleBtn || !knob) return;

  if (playerState.hintEnabled) {
    toggleBtn.className = "relative w-12 h-7 rounded-full bg-sky-500 transition-colors p-1 shrink-0";
    knob.className = "block w-5 h-5 rounded-full bg-white shadow transform translate-x-5 transition-transform";
  } else {
    toggleBtn.className = "relative w-12 h-7 rounded-full bg-slate-700 transition-colors p-1 shrink-0";
    knob.className = "block w-5 h-5 rounded-full bg-slate-300 shadow transform translate-x-0 transition-transform";
  }
}

function openSettingsModal() {
  updateHintButtonUI();
  const modal = document.getElementById("settingsModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeSettingsModal() {
  document.getElementById("settingsModal").classList.add("hidden");
  document.getElementById("settingsModal").classList.remove("flex");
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

  const listEl = document.getElementById("missionTargetsList");
  const barEl = document.getElementById("missionProgress");
  if (!listEl) return;

  // Kumpulkan semua target level secara konsisten (tidak berubah-ubah di tengah permainan)
  const items = [];
  let totalGoalUnits = 0;
  let totalDoneUnits = 0;

  // Hitung jumlah awal tiap rintangan agar item yang sudah selesai tetap tampil dengan tanda ✓
  const initIce = levelConfig.type === "ice" ? (levelConfig.iceCount || 6) : (levelConfig.iceCount || 0);
  const initJelly = levelConfig.type === "jelly" ? (levelConfig.jellyCount || 6) : (levelConfig.jellyCount || 0);
  const initBox = levelConfig.boxCount || (currentLevel >= 5 && currentLevel % 3 === 2 ? Math.min(5, 2 + Math.floor(currentLevel / 6)) : 0);
  const initStone = levelConfig.stoneCount || (currentLevel >= 12 && currentLevel % 4 === 0 ? Math.min(4, 1 + Math.floor((currentLevel - 10) / 5)) : 0);

  const hasIce = initIce > 0 || iceRemaining > 0 || (currentLevel >= 10 && currentLevel % 5 === 0);
  const hasJelly = initJelly > 0 || jellyRemaining > 0 || (currentLevel >= 10 && currentLevel % 5 === 0);
  const hasBox = initBox > 0 || boxRemaining > 0 || (currentLevel >= 10 && currentLevel % 5 === 0);
  const hasStone = initStone > 0 || stoneRemaining > 0 || (currentLevel >= 10 && currentLevel % 5 === 0);

  if (hasIce) {
    const startVal = Math.max(initIce, iceRemaining, currentLevel >= 10 && currentLevel % 5 === 0 ? 4 : 0);
    items.push({ icon: "❄️", rem: iceRemaining, done: iceRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - iceRemaining);
  }
  if (hasJelly) {
    const startVal = Math.max(initJelly, jellyRemaining, currentLevel >= 10 && currentLevel % 5 === 0 ? 4 : 0);
    items.push({ icon: "🍯", rem: jellyRemaining, done: jellyRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - jellyRemaining);
  }
  if (hasBox) {
    const startVal = Math.max(initBox, boxRemaining, currentLevel >= 10 && currentLevel % 5 === 0 ? 3 : 0);
    items.push({ icon: "📦", rem: boxRemaining, done: boxRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - boxRemaining);
  }
  if (hasStone) {
    const startVal = Math.max(initStone, stoneRemaining, currentLevel >= 10 && currentLevel % 5 === 0 ? 2 : 0);
    items.push({ icon: "🪨", rem: stoneRemaining, done: stoneRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - stoneRemaining);
  }

  if (levelConfig.type === "collect") {
    const icon = CANDIES[levelConfig.targetCandy].icon;
    const rem = Math.max(0, levelConfig.targetCandyCount - collectedCount);
    items.push({ icon, rem, done: rem === 0 });
    totalGoalUnits += levelConfig.targetCandyCount;
    totalDoneUnits += Math.min(levelConfig.targetCandyCount, collectedCount);
  }

  if (levelConfig.type === "score") {
    const remScore = Math.max(0, levelConfig.targetScore - score);
    items.push({
      icon: "🎯",
      rem: remScore > 0 ? levelConfig.targetScore.toLocaleString("id-ID") : 0,
      done: remScore === 0,
      isScore: true
    });
    totalGoalUnits += levelConfig.targetScore;
    totalDoneUnits += Math.min(levelConfig.targetScore, score);
  }

  // Render kartu ikon + badge angka sisa di pojok kanan bawah (gaya gambar referensi)
  listEl.innerHTML = items
    .map((item) => {
      if (item.isScore) {
        return `
          <div class="relative flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 border ${item.done ? "border-emerald-400/50 bg-emerald-500/15" : "border-white/15"}">
            <span class="text-xl leading-none">${item.icon}</span>
            <span class="text-xs font-extrabold ${item.done ? "text-emerald-300" : "text-white"}">
              ${item.done ? "✓ Selesai" : item.rem}
            </span>
          </div>
        `;
      }
      return `
        <div class="relative w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/10 border ${item.done ? "border-emerald-400/60 bg-emerald-500/15" : "border-white/15"} flex items-center justify-center shadow-inner">
          <span class="text-2xl leading-none select-none">${item.icon}</span>
          ${
            item.done
              ? `<span class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black flex items-center justify-center shadow">✓</span>`
              : `<span class="absolute -bottom-1 -right-1.5 min-w-[18px] px-1 rounded-md bg-slate-950/90 border border-white/25 text-[11px] font-black text-white text-center leading-tight shadow">${item.rem}</span>`
          }
        </div>
      `;
    })
    .join("");

  const pct = totalGoalUnits > 0 ? Math.min(100, (totalDoneUnits / totalGoalUnits) * 100) : 0;
  barEl.style.width = `${pct}%`;
}

function checkGameState() {
  let isWin = false;
  const totalObsRem = countTotalObstaclesRemaining();

  if (levelConfig.type === "score") {
    isWin = score >= levelConfig.targetScore && totalObsRem === 0;
  } else if (levelConfig.type === "ice" || levelConfig.type === "jelly" || levelConfig.type === "mixed") {
    isWin = totalObsRem === 0;
  } else if (levelConfig.type === "collect") {
    isWin = collectedCount >= levelConfig.targetCandyCount && totalObsRem === 0;
  }

  if (isWin) {
    clearBoardSession();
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
    clearBoardSession();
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
  const highStr = playerState.highScore.toLocaleString("id-ID");
  document.getElementById("highScore").textContent = highStr;
  document.getElementById("homeHighScore").textContent = highStr;
  document.getElementById("homeLevelDisplay").textContent = playerState.unlockedLevel;

  const authLabel = document.getElementById("authBtnLabel");
  const statusEl = document.getElementById("syncStatus");

  if (playerState.username) {
    authLabel.textContent = `@${playerState.username}`;
    statusEl.textContent = `Halo, @${playerState.username}`;
    statusEl.className = "text-xs text-emerald-400 mt-1.5 font-semibold";
  } else {
    authLabel.textContent = "Login";
    statusEl.textContent = "Main sebagai Tamu";
    statusEl.className = "text-xs text-slate-400 mt-1.5";
  }

  const playBtnText = document.getElementById("playBtnText");
  const savedSession = localStorage.getItem("mygame_active_board_v1");
  if (savedSession) {
    try {
      const s = JSON.parse(savedSession);
      if (s && s.moves > 0) {
        playBtnText.textContent = `LANJUTKAN LEVEL ${s.currentLevel}`;
        return;
      }
    } catch (e) {}
  }
  playBtnText.textContent = `MAIN LEVEL ${playerState.unlockedLevel}`;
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
        showGameScreen();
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
    feedback.textContent = "Layanan akun sedang tidak tersedia.";
    feedback.className = "text-xs text-rose-400";
    feedback.classList.remove("hidden");
    return;
  }

  feedback.textContent = "Memproses...";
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
// NAVIGASI OPENING <-> GAMEPLAY & START
// ==========================================
function resizeBoardToFit() {
  const wrapper = document.getElementById("boardWrapper");
  const boardEl = document.getElementById("board");
  if (!wrapper || !boardEl) return;

  const rect = wrapper.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const availW = rect.width - 12;
  const availH = rect.height - 12;
  const finalSize = Math.floor(Math.max(250, Math.min(availW, availH, 500)));

  boardEl.style.setProperty("--board-size", `${finalSize}px`);

  const singleTile = (finalSize - 28) / BOARD_SIZE;
  const fontPx = Math.floor(singleTile * 0.66);
  boardEl.style.setProperty("--tile-font", `${fontPx}px`);
}

window.addEventListener("resize", resizeBoardToFit);
window.addEventListener("orientationchange", () => setTimeout(resizeBoardToFit, 120));

function resizeBoardToFit() {
  const wrapper = document.getElementById("boardWrapper");
  const boardEl = document.getElementById("board");
  if (!wrapper || !boardEl) return;

  const rect = wrapper.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const availW = rect.width - 12;
  const availH = rect.height - 12;
  const finalSize = Math.floor(Math.max(250, Math.min(availW, availH, 500)));

  boardEl.style.setProperty("--board-size", `${finalSize}px`);

  const singleTile = (finalSize - 28) / BOARD_SIZE;
  const fontPx = Math.floor(singleTile * 0.66);
  boardEl.style.setProperty("--tile-font", `${fontPx}px`);
}

window.addEventListener("resize", resizeBoardToFit);
window.addEventListener("orientationchange", () => setTimeout(resizeBoardToFit, 120));

function showGameScreen() {
  document.getElementById("homeScreen").classList.add("hidden");
  const gameScreen = document.getElementById("gameScreen");
  gameScreen.classList.remove("hidden");
  gameScreen.classList.add("flex");
  requestAnimationFrame(resizeBoardToFit);
}

function enterGameFromHome() {
  showGameScreen();
  resumeOrStartLevel();
}

function backToHome() {
  saveBoardSession();
  clearHint();
  document.getElementById("gameScreen").classList.add("hidden");
  document.getElementById("gameScreen").classList.remove("flex");
  document.getElementById("homeScreen").classList.remove("hidden");
  updateHeaderUI();
}

loadLocalState();
resumeOrStartLevel();
