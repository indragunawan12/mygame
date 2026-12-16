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
    navigator.serviceWorker.register("./sw.js").then((reg) => reg.update()).catch(() => {});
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
    const installBtn = document.getElementById("installBtn");
    if (installBtn) installBtn.classList.add("hidden");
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
  { id: 0, name: "Hati Merah", grad: "url(#g-red)", stroke: "#fecdd3", color: "#fb7185", icon: "❤️" },
  { id: 1, name: "Heksagon Kuning", grad: "url(#g-yellow)", stroke: "#fef9c3", color: "#facc15", icon: "⬡" },
  { id: 2, name: "Zamrud Hijau", grad: "url(#g-green)", stroke: "#dcfce7", color: "#4ade80", icon: "🟩" },
  { id: 3, name: "Safir Biru", grad: "url(#g-blue)", stroke: "#e0f2fe", color: "#38bdf8", icon: "🔵" },
  { id: 4, name: "Berlian Ungu", grad: "url(#g-purple)", stroke: "#f3e8ff", color: "#c084fc", icon: "💎" },
  { id: 5, name: "Bintang Oranye", grad: "url(#g-orange)", stroke: "#ffedd5", color: "#fb923c", icon: "⭐" }
];

const OBSTACLE_DEFS = {
  "-2": { color: "#7dd3fc", points: 55, icon: "❄️" },
  "-3": { color: "#fde047", points: 50, icon: "🍯" },
  "-4": { color: "#fb923c", points: 75, icon: "📦" },
  "-5": { color: "#94a3b8", points: 110, icon: "🪨" }
};

const PARTICLE_COLORS = ["#fb7185", "#facc15", "#4ade80", "#38bdf8", "#c084fc", "#fb923c"];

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
  passwordHash: null,
  unlockedLevel: 1,
  highScore: 0,
  levelScores: {},
  hintEnabled: true,
  soundEnabled: true
};

let currentLevel = 1;
let levelConfig = null;
let board = [];
let score = 0;
let displayedScore = 0;
let scoreAnimFrame = null;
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
let activeRunId = 0;
let comboToastTimer = null;
let nextTileUid = 1;
const tileDomMap = new Map();
let cachedBoardSize = 360;

function allocUid() {
  return nextTileUid++;
}

// ==========================================
// GLOSSY SVG SPRITE GENERATOR (GAYA GAME ASLI)
// ==========================================
function getCandyShapeMarkup(type, grad) {
  switch (type) {
    case 0: // Ruby Strawberry / Heart Gem
      return `
        <path d="M32 56 C18 46 8 36 8 23 C8 14 15 8 23 8 C28 8 30.5 11 32 14 C33.5 11 36 8 41 8 C49 8 56 14 56 23 C56 36 46 46 32 56 Z" fill="${grad}" stroke="#fecdd3" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M16 20 C16 14 21 12 26 14 C23 16 20 20 18 26 C16.5 24 16 22 16 20 Z" fill="url(#g-shine)"/>
      `;
    case 1: // Sunny Lemon Drop Hexagon
      return `
        <polygon points="32,6 54,19 54,45 32,58 10,45 10,19" fill="${grad}" stroke="#fef9c3" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="32,12 48,22 48,42 32,52 16,42 16,22" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="1.5"/>
        <polygon points="32,6 54,19 42,24 22,24 10,19" fill="url(#g-shine)"/>
      `;
    case 2: // Emerald Apple Cushion Gem
      return `
        <rect x="9" y="9" width="46" height="46" rx="14" fill="${grad}" stroke="#dcfce7" stroke-width="2.2"/>
        <rect x="16" y="16" width="32" height="32" rx="9" fill="none" stroke="#ffffff" stroke-opacity="0.38" stroke-width="1.6"/>
        <path d="M15 15 Q32 11 49 15 L45 25 Q32 21 19 25 Z" fill="url(#g-shine)"/>
      `;
    case 3: // Sapphire Blueberry Orb
      return `
        <circle cx="32" cy="32" r="23" fill="${grad}" stroke="#e0f2fe" stroke-width="2.2"/>
        <ellipse cx="26" cy="20" rx="11" ry="6" transform="rotate(-24 26 20)" fill="url(#g-shine)"/>
        <circle cx="43" cy="43" r="3.5" fill="#ffffff" fill-opacity="0.35"/>
      `;
    case 4: // Amethyst Crystal Diamond
      return `
        <polygon points="32,5 56,26 45,56 19,56 8,26" fill="${grad}" stroke="#f3e8ff" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="32,5 44,26 32,42 20,26" fill="#ffffff" fill-opacity="0.2"/>
        <polygon points="32,5 56,26 44,26" fill="url(#g-shine)"/>
        <polygon points="32,5 8,26 20,26" fill="#ffffff" fill-opacity="0.36"/>
      `;
    default: // 5: Tangerine Star Candy
      return `
        <path d="M32 6 L39 20 L55 22 L43 33 L46 49 L32 41 L18 49 L21 33 L9 22 L25 20 Z" fill="${grad}" stroke="#ffedd5" stroke-width="2.6" stroke-linejoin="round"/>
        <circle cx="32" cy="29" r="9" fill="#ffffff" fill-opacity="0.22"/>
        <path d="M24 21 L32 10 L40 21 Z" fill="url(#g-shine)"/>
      `;
  }
}

function buildCandySvg(type, special) {
  const candy = CANDIES[type] || CANDIES[0];

  // Color Bomb (Cosmic Rainbow Sprinkle Orb)
  if (special === "bomb") {
    return `
      <svg viewBox="0 0 64 64" aria-label="Color Bomb">
        <circle cx="32" cy="32" r="24" fill="url(#g-bomb)" stroke="#ffffff" stroke-width="2.4"/>
        <ellipse cx="25" cy="18" rx="10" ry="5" transform="rotate(-22 25 18)" fill="url(#g-shine)"/>
        <g class="special-bomb-spin">
          <circle cx="32" cy="14" r="4" fill="#fb7185"/>
          <circle cx="47" cy="23" r="4" fill="#facc15"/>
          <circle cx="47" cy="41" r="4" fill="#4ade80"/>
          <circle cx="32" cy="50" r="4" fill="#38bdf8"/>
          <circle cx="17" cy="41" r="4" fill="#c084fc"/>
          <circle cx="17" cy="23" r="4" fill="#fb923c"/>
          <circle cx="32" cy="32" r="6" fill="#ffffff" fill-opacity="0.9"/>
        </g>
      </svg>
    `;
  }

  // Armed Bomb (Fase Meledak ke-2)
  if (special === "wrapped_armed") {
    return `
      <svg viewBox="0 0 64 64" aria-label="Bomb Armed">
        <polygon points="32,3 40,18 57,12 47,27 61,36 45,42 52,58 36,48 27,61 23,45 6,49 17,35 4,25 20,21 15,6 28,16" fill="#f97316" stroke="#fef08a" stroke-width="2.4" stroke-linejoin="round"/>
        <circle cx="32" cy="32" r="13" fill="#fef08a"/>
        <circle cx="32" cy="32" r="6" fill="#ffffff"/>
      </svg>
    `;
  }

  // Rocket / Fish Candy
  if (special === "fish") {
    return `
      <svg viewBox="0 0 64 64" aria-label="Roket ${candy.name}">
        <circle cx="32" cy="32" r="25" fill="${candy.grad}" fill-opacity="0.28" stroke="${candy.stroke}" stroke-width="2" stroke-dasharray="4 3"/>
        <g transform="rotate(-35 32 32)">
          <path d="M32 9 C42 20 44 35 40 48 L24 48 C20 35 22 20 32 9 Z" fill="${candy.grad}" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M23 36 L14 48 L24 45 Z" fill="${candy.color}" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
          <path d="M41 36 L50 48 L40 45 Z" fill="${candy.color}" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
          <circle cx="32" cy="27" r="5" fill="#ffffff" fill-opacity="0.9"/>
          <path d="M27 49 L32 58 L37 49 Z" fill="#fde047"/>
        </g>
      </svg>
    `;
  }

  const baseShape = getCandyShapeMarkup(type, candy.grad);
  let overlay = "";

  if (special === "striped_h") {
    overlay = `
      <g opacity="0.9">
        <rect x="10" y="19" width="44" height="5" rx="2.5" fill="#ffffff" fill-opacity="0.88"/>
        <rect x="8" y="29.5" width="48" height="5" rx="2.5" fill="#ffffff" fill-opacity="0.94"/>
        <rect x="10" y="40" width="44" height="5" rx="2.5" fill="#ffffff" fill-opacity="0.88"/>
        <polygon points="6,32 13,26 13,38" fill="#38bdf8" stroke="#ffffff" stroke-width="1"/>
        <polygon points="58,32 51,26 51,38" fill="#38bdf8" stroke="#ffffff" stroke-width="1"/>
      </g>
    `;
  } else if (special === "striped_v") {
    overlay = `
      <g opacity="0.9">
        <rect x="19" y="10" width="5" height="44" rx="2.5" fill="#ffffff" fill-opacity="0.88"/>
        <rect x="29.5" y="8" width="5" height="48" rx="2.5" fill="#ffffff" fill-opacity="0.94"/>
        <rect x="40" y="10" width="5" height="44" rx="2.5" fill="#ffffff" fill-opacity="0.88"/>
        <polygon points="32,6 26,13 38,13" fill="#fb7185" stroke="#ffffff" stroke-width="1"/>
        <polygon points="32,58 26,51 38,51" fill="#fb7185" stroke="#ffffff" stroke-width="1"/>
      </g>
    `;
  } else if (special === "wrapped") {
    overlay = `
      <rect x="6" y="6" width="52" height="52" rx="14" fill="url(#g-foil)" fill-opacity="0.35" stroke="#fde047" stroke-width="2.6"/>
      <path d="M8 16 L16 8 M48 8 L56 16 M8 48 L16 56 M48 56 L56 48" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="14" cy="14" r="2.5" fill="#ffffff"/>
      <circle cx="50" cy="50" r="2.5" fill="#ffffff"/>
    `;
  }

  return `<svg viewBox="0 0 64 64" aria-label="${candy.name}">${baseShape}${overlay}</svg>`;
}

function buildObstacleSvg(type, hp) {
  if (type === -2) {
    // Es / Es Kristal
    const cracks = hp === 1
      ? `<path d="M18 14 L29 28 L22 39 L34 50 M45 18 L34 31 L48 44" stroke="#ffffff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`
      : `<path d="M16 20 L26 20 M21 15 L21 25 M41 36 L49 44 M49 36 L41 44" stroke="#ffffff" stroke-width="2" stroke-opacity="0.7" stroke-linecap="round"/>`;
    return `
      <svg viewBox="0 0 64 64" aria-label="Es">
        <rect x="6" y="6" width="52" height="52" rx="12" fill="url(#g-ice)" fill-opacity="${hp >= 2 ? 0.94 : 0.72}" stroke="#e0f2fe" stroke-width="2.5"/>
        <polygon points="10,10 50,10 38,24 10,24" fill="url(#g-shine)"/>
        ${cracks}
      </svg>
    `;
  }
  if (type === -3) {
    // Madu / Sarang Madu
    const detail = hp >= 2
      ? `<polygon points="32,14 44,21 44,35 32,42 20,35 20,21" fill="none" stroke="#fef08a" stroke-width="2.2"/><path d="M20 21 L32 28 L44 21 M32 28 L32 42" stroke="#fef08a" stroke-width="2" fill="none"/>`
      : `<path d="M18 22 Q32 34 46 22 Q44 46 32 48 Q20 46 18 22 Z" fill="#fef08a" fill-opacity="0.55"/>`;
    return `
      <svg viewBox="0 0 64 64" aria-label="Madu">
        <rect x="6" y="6" width="52" height="52" rx="13" fill="url(#g-honey)" fill-opacity="${hp >= 2 ? 0.94 : 0.76}" stroke="#fef08a" stroke-width="2.5"/>
        <path d="M12 12 Q32 8 52 12 L48 22 Q32 18 16 22 Z" fill="url(#g-shine)"/>
        ${detail}
      </svg>
    `;
  }
  if (type === -4) {
    // Peti Kayu
    const crack = hp === 1
      ? `<path d="M12 18 L34 32 L24 44 L50 52" stroke="#fef3c7" stroke-width="2.6" fill="none" stroke-linecap="round"/>`
      : "";
    return `
      <svg viewBox="0 0 64 64" aria-label="Peti Kayu">
        <rect x="6" y="6" width="52" height="52" rx="10" fill="url(#g-wood)" stroke="#fbbf24" stroke-width="2.2"/>
        <rect x="13" y="13" width="38" height="38" rx="5" fill="none" stroke="#78350f" stroke-width="3"/>
        <line x1="13" y1="13" x2="51" y2="51" stroke="#b45309" stroke-width="5" stroke-linecap="round"/>
        <line x1="51" y1="13" x2="13" y2="51" stroke="#d97706" stroke-width="4" stroke-linecap="round"/>
        <circle cx="11" cy="11" r="2" fill="#fde68a"/><circle cx="53" cy="11" r="2" fill="#fde68a"/>
        <circle cx="11" cy="53" r="2" fill="#fde68a"/><circle cx="53" cy="53" r="2" fill="#fde68a"/>
        ${crack}
      </svg>
    `;
  }
  // -5: Batu Obsidian
  const fracture = hp <= 2
    ? `<path d="M16 14 L31 30 L22 44 M46 18 L31 30 L48 46" stroke="#cbd5e1" stroke-width="${hp === 1 ? 3 : 2}" fill="none" stroke-linecap="round"/>`
    : "";
  const extraCrack = hp === 1
    ? `<path d="M12 34 L31 30 L34 52" stroke="#f8fafc" stroke-width="2.5" fill="none" stroke-linecap="round"/>`
    : "";
  return `
    <svg viewBox="0 0 64 64" aria-label="Batu Obsidian">
      <polygon points="16,7 48,7 57,16 57,48 48,57 16,57 7,48 7,16" fill="url(#g-stone)" stroke="#94a3b8" stroke-width="2.4" stroke-linejoin="round"/>
      <polygon points="18,12 46,12 52,18 52,24 12,24 12,18" fill="url(#g-shine)" fill-opacity="0.45"/>
      ${fracture}
      ${extraCrack}
    </svg>
  `;
}

// ==========================================
// AUDIO ENGINE SINTETIS (WEB AUDIO API)
// ==========================================
let _audioCtx = null;
function getAudioCtx() {
  if (!playerState.soundEnabled) return null;
  try {
    if (!_audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      _audioCtx = new Ctx();
    }
    if (_audioCtx.state === "suspended") {
      _audioCtx.resume().catch(() => {});
    }
    return _audioCtx;
  } catch (e) {
    return null;
  }
}

function playTone(freqStart, freqEnd, duration, type = "sine", vol = 0.12, delay = 0) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  } catch (e) {}
}

function playSelectSound() {
  playTone(540, 720, 0.055, "sine", 0.08);
}

function playSwapSound() {
  playTone(260, 460, 0.09, "triangle", 0.08);
}

function playInvalidSwapSound() {
  playTone(220, 140, 0.11, "triangle", 0.11);
  playTone(165, 110, 0.11, "sine", 0.09, 0.06);
}

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
function playPopSound(combo = 1) {
  const note = PENTATONIC[Math.min(Math.max(0, combo - 1), PENTATONIC.length - 1)];
  playTone(note, note * 1.25, 0.14, "triangle", 0.13);
  playTone(note * 2, note * 2.1, 0.09, "sine", 0.05, 0.02);
}

function playSpecialSpawnSound() {
  playTone(523.25, 523.25, 0.09, "triangle", 0.1, 0);
  playTone(659.25, 659.25, 0.09, "triangle", 0.1, 0.05);
  playTone(783.99, 783.99, 0.11, "triangle", 0.11, 0.1);
  playTone(1046.5, 1046.5, 0.16, "sine", 0.12, 0.15);
}

function playLaserSound() {
  playTone(980, 240, 0.2, "sawtooth", 0.075);
  playTone(680, 180, 0.18, "triangle", 0.09, 0.02);
}

function playExplosionSound() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  playTone(150, 38, 0.24, "sine", 0.2);
  playTone(95, 30, 0.22, "triangle", 0.16);
  try {
    const bufferSize = Math.floor(ctx.sampleRate * 0.18);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(650, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch (e) {}
}

function playRocketSound() {
  playTone(420, 1180, 0.22, "sine", 0.1);
}

function playColorBombSound() {
  [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((f, idx) => {
    playTone(f, f * 1.15, 0.22, "triangle", 0.08, idx * 0.04);
  });
}

function playCrackSound() {
  playTone(320, 130, 0.08, "square", 0.06);
}

function playBonusTickSound(step = 0) {
  const f = 520 + Math.min(step, 12) * 55;
  playTone(f, f * 1.15, 0.08, "triangle", 0.09);
}

function playWinSound() {
  playTone(523.25, 523.25, 0.12, "triangle", 0.13, 0);
  playTone(659.25, 659.25, 0.12, "triangle", 0.13, 0.1);
  playTone(783.99, 783.99, 0.14, "triangle", 0.14, 0.2);
  playTone(1046.5, 1046.5, 0.34, "triangle", 0.16, 0.31);
}

function playLoseSound() {
  playTone(392.0, 369.99, 0.16, "triangle", 0.11, 0);
  playTone(349.23, 329.63, 0.16, "triangle", 0.11, 0.16);
  playTone(293.66, 246.94, 0.32, "triangle", 0.12, 0.32);
}

function toggleSound() {
  playerState.soundEnabled = !playerState.soundEnabled;
  if (playerState.soundEnabled) playSelectSound();
  updateSoundButtonUI();
  saveLocalState();
}

function updateSoundButtonUI() {
  const icon = playerState.soundEnabled ? "🔊" : "🔇";
  const homeBtn = document.getElementById("homeSoundBtn");
  const gameBtn = document.getElementById("gameSoundBtn");
  if (homeBtn) homeBtn.textContent = icon;
  if (gameBtn) gameBtn.textContent = icon;

  const toggleBtn = document.getElementById("settingsSoundToggle");
  const knob = document.getElementById("settingsSoundKnob");
  if (!toggleBtn || !knob) return;

  if (playerState.soundEnabled) {
    toggleBtn.className = "relative w-12 h-7 rounded-full bg-emerald-500 transition-colors p-1 shrink-0";
    knob.className = "block w-5 h-5 rounded-full bg-white shadow transform translate-x-5 transition-transform";
  } else {
    toggleBtn.className = "relative w-12 h-7 rounded-full bg-slate-700 transition-colors p-1 shrink-0";
    knob.className = "block w-5 h-5 rounded-full bg-slate-300 shadow transform translate-x-0 transition-transform";
  }
}

// ==========================================
// EFEK VISUAL: PARTIKEL, SHOCKWAVE, ROKET & CONFETTI
// ==========================================
function getCellCenter(r, c) {
  const boardEl = document.getElementById("board");
  if (!boardEl) return null;
  const rect = boardEl.getBoundingClientRect();
  if (rect.width <= 0) return null;
  const cellW = rect.width / BOARD_SIZE;
  const cellH = rect.height / BOARD_SIZE;
  return {
    x: rect.left + (c + 0.5) * cellW,
    y: rect.top + (r + 0.5) * cellH,
    cellW,
    cellH
  };
}

function spawnParticles(r, c, colorHex, labelText = null, count = 7) {
  const pos = getCellCenter(r, c);
  if (!pos) return;

  for (let i = 0; i < count; i++) {
    const p = document.createElement("div");
    p.className = "particle";
    const size = 5 + Math.random() * 6;
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.45;
    const dist = 24 + Math.random() * 38;
    p.style.width = `${size}px`;
    p.style.height = `${size}px`;
    p.style.background = colorHex;
    p.style.boxShadow = `0 0 8px ${colorHex}`;
    p.style.left = `${pos.x}px`;
    p.style.top = `${pos.y}px`;
    p.style.setProperty("--tx", `${Math.cos(angle) * dist}px`);
    p.style.setProperty("--ty", `${Math.sin(angle) * dist}px`);
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 540);
  }

  if (labelText) {
    const lbl = document.createElement("div");
    lbl.className = "floating-score";
    lbl.textContent = labelText;
    lbl.style.left = `${pos.x}px`;
    lbl.style.top = `${pos.y - 8}px`;
    document.body.appendChild(lbl);
    setTimeout(() => lbl.remove(), 790);
  }
}

function spawnShockwave(r, c, colorHex = "#facc15", sizeMult = 1.4) {
  const pos = getCellCenter(r, c);
  if (!pos) return;
  const ring = document.createElement("div");
  ring.className = "shockwave-ring";
  const baseSize = pos.cellW * sizeMult;
  ring.style.width = `${baseSize}px`;
  ring.style.height = `${baseSize}px`;
  ring.style.left = `${pos.x}px`;
  ring.style.top = `${pos.y}px`;
  ring.style.borderColor = colorHex;
  ring.style.boxShadow = `0 0 18px ${colorHex}`;
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 440);
}

function spawnBeam(isHorizontal, index) {
  const boardEl = document.getElementById("board");
  if (!boardEl) return;
  const rect = boardEl.getBoundingClientRect();
  if (rect.width <= 0) return;

  const beam = document.createElement("div");
  beam.className = isHorizontal ? "beam-effect" : "beam-effect beam-effect-v";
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

function spawnColorZapBeam(fromR, fromC, toR, toC, colorHex = "#ec4899") {
  const start = getCellCenter(fromR, fromC);
  const end = getCellCenter(toR, toC);
  if (!start || !end) return;

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 4) return;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

  const beam = document.createElement("div");
  beam.className = "color-zap-beam";
  beam.style.left = `${start.x}px`;
  beam.style.top = `${start.y - 2}px`;
  beam.style.width = `${length}px`;
  beam.style.color = colorHex;
  beam.style.background = `linear-gradient(90deg, #ffffff, ${colorHex}, #ffffff)`;
  beam.style.setProperty("--ang", `${angleDeg}deg`);
  document.body.appendChild(beam);
  setTimeout(() => beam.remove(), 360);
}

function flyRocketToTarget(fromR, fromC, toR, toC) {
  const start = getCellCenter(fromR, fromC);
  const end = getCellCenter(toR, toC);
  if (!start || !end) return;

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 45;

  const rocket = document.createElement("div");
  rocket.className = "flying-rocket";
  rocket.textContent = "🚀";
  rocket.style.left = `${start.x - 13}px`;
  rocket.style.top = `${start.y - 13}px`;
  rocket.style.transform = `translate3d(0, 0, 0) rotate(${angleDeg}deg) scale(1.05)`;
  document.body.appendChild(rocket);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      rocket.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${angleDeg}deg) scale(1.25)`;
    });
  });

  setTimeout(() => {
    rocket.style.opacity = "0";
    spawnShockwave(toR, toC, "#34d399", 1.45);
    setTimeout(() => rocket.remove(), 140);
  }, 310);
}

function flyCollectToHud(r, c, svgMarkup) {
  const start = getCellCenter(r, c);
  const targetBox = document.getElementById("missionTargetsList");
  if (!start || !targetBox) return;
  const targetRect = targetBox.getBoundingClientRect();
  if (targetRect.width <= 0) return;

  const endX = targetRect.left + Math.min(24, targetRect.width * 0.25);
  const endY = targetRect.top + targetRect.height * 0.5;
  const dx = endX - start.x;
  const dy = endY - start.y;

  const item = document.createElement("div");
  item.className = "flying-collect";
  item.innerHTML = svgMarkup;
  item.style.left = `${start.x - 14}px`;
  item.style.top = `${start.y - 14}px`;
  item.style.transform = "translate3d(0, 0, 0) scale(1)";
  document.body.appendChild(item);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      item.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(0.7)`;
    });
  });

  setTimeout(() => {
    item.style.opacity = "0";
    targetBox.classList.remove("hud-pop");
    void targetBox.offsetWidth;
    targetBox.classList.add("hud-pop");
    setTimeout(() => item.remove(), 180);
  }, 420);
}

function spawnConfetti() {
  const colors = ["#f43f5e", "#facc15", "#34d399", "#38bdf8", "#a855f7", "#fb923c"];
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight * 0.35;

  for (let i = 0; i < 38; i++) {
    const el = document.createElement("div");
    el.className = "confetti-piece";
    const angle = Math.random() * Math.PI * 2;
    const dist = 120 + Math.random() * 240;
    const fallY = Math.sin(angle) * dist + 240 + Math.random() * 180;
    el.style.background = colors[i % colors.length];
    el.style.left = `${cx + (Math.random() - 0.5) * 80}px`;
    el.style.top = `${cy + (Math.random() - 0.5) * 40}px`;
    el.style.setProperty("--cx", `${Math.cos(angle) * dist}px`);
    el.style.setProperty("--cy", `${fallY}px`);
    el.style.setProperty("--cr", `${Math.floor(Math.random() * 720 - 360)}deg`);
    el.style.setProperty("--dur", `${1.2 + Math.random() * 0.8}s`);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2100);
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
  if (typeof playerState.soundEnabled !== "boolean") playerState.soundEnabled = true;
  if (typeof playerState.hintEnabled !== "boolean") playerState.hintEnabled = true;
  currentLevel = playerState.unlockedLevel || 1;
  updateHeaderUI();
  updateHintButtonUI();
  updateSoundButtonUI();
  pullFromCloudOnBoot();
}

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
        const gameScreen = document.getElementById("gameScreen");
        if (gameScreen && !gameScreen.classList.contains("hidden")) {
          startLevel(currentLevel);
        }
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

function resetSpriteStage() {
  const boardEl = document.getElementById("board");
  if (boardEl) boardEl.innerHTML = "";
  tileDomMap.clear();
}

function resumeOrStartLevel() {
  const savedSession = localStorage.getItem("mygame_active_board_v1");
  if (savedSession) {
    try {
      const s = JSON.parse(savedSession);
      if (s && s.board && s.board.length === BOARD_SIZE && s.moves > 0) {
        activeRunId++;
        currentLevel = s.currentLevel;
        levelConfig = getLevelConfig(currentLevel);
        board = s.board;
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            const cell = board[r][c];
            if (cell && cell.type !== -1 && cell.type !== null && !cell.uid) {
              cell.uid = allocUid();
            }
          }
        }
        score = s.score || 0;
        displayedScore = score;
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

        document.getElementById("resultModal").classList.add("hidden");
        document.getElementById("resultModal").classList.remove("flex");
        document.getElementById("headerLevel").textContent = currentLevel;
        document.getElementById("missionLvlNum").textContent = currentLevel;

        resetSpriteStage();
        updateMissionUI(true);
        resizeBoardToFit();
        renderBoardSockets();
        renderHoleLogos();
        syncBoardDOM({ instant: true });
        if (!findValidMove()) {
          shuffleBoard(false);
          syncBoardDOM({ swapMode: true });
        }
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
  if (statusEl) {
    statusEl.textContent = "Menyimpan progres...";
    statusEl.className = "text-xs text-amber-400 mt-1.5";
  }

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
    if (data.status === "success" && statusEl) {
      statusEl.textContent = `Halo, @${playerState.username}`;
      statusEl.className = "text-xs text-emerald-400 mt-1.5 font-semibold";
    }
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Halo, @${playerState.username}`;
      statusEl.className = "text-xs text-slate-400 mt-1.5";
    }
  }
}

// ==========================================
// INISIALISASI PAPAN & LOGIKA MATCH-3
// ==========================================
function syncObstacleCountsFromBoard() {
  let ice = 0, jelly = 0, box = 0, stone = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r]?.[c];
      if (!cell) continue;
      if (cell.type === -2) ice++;
      else if (cell.type === -3) jelly++;
      else if (cell.type === -4) box++;
      else if (cell.type === -5) stone++;
    }
  }
  iceRemaining = ice;
  jellyRemaining = jelly;
  boxRemaining = box;
  stoneRemaining = stone;
  return ice + jelly + box + stone;
}

function countTotalObstaclesRemaining() {
  return syncObstacleCountsFromBoard();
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

function getStarThresholds(lvl, cfg) {
  const base = cfg?.targetScore || (1200 + (lvl - 1) * 400);
  return [
    Math.round(base * 0.8),
    Math.round(base * 1.4),
    Math.round(base * 2.1)
  ];
}

function calculateStars(scoreVal, lvl, cfg) {
  const [s1, s2, s3] = getStarThresholds(lvl, cfg);
  if (scoreVal >= s3) return 3;
  if (scoreVal >= s2) return 2;
  if (scoreVal >= s1) return 1;
  return 1;
}

function pickSafeInitialCandy(r, c, candyTypes) {
  const forbidden = new Set();
  if (c >= 2 && board[r][c - 1]?.type >= 0 && board[r][c - 1].type === board[r][c - 2]?.type) {
    forbidden.add(board[r][c - 1].type);
  }
  if (r >= 2 && board[r - 1][c]?.type >= 0 && board[r - 1][c].type === board[r - 2][c]?.type) {
    forbidden.add(board[r - 1][c].type);
  }
  const allowed = [];
  for (let t = 0; t < candyTypes; t++) {
    if (!forbidden.has(t)) allowed.push(t);
  }
  const pool = allowed.length > 0 ? allowed : [0];
  return pool[Math.floor(Math.random() * pool.length)];
}

async function startLevel(lvl) {
  activeRunId++;
  clearHint();
  currentLevel = lvl;
  levelConfig = getLevelConfig(lvl);
  score = 0;
  displayedScore = 0;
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
      const chosenType = pickSafeInitialCandy(r, c, levelConfig.candyTypes);
      const naturalSp = rollNaturalSpecial(0.032);
      board[r][c] = {
        uid: allocUid(),
        type: chosenType,
        special: naturalSp,
        ice: false,
        jelly: false,
        spawnRow: r - BOARD_SIZE - 1
      };
    }
  }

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
        uid: allocUid(),
        type: obsType,
        hp,
        maxHp: hp,
        ice: obsType === -2,
        jelly: obsType === -3,
        special: null,
        spawnRow: ir - BOARD_SIZE - 1
      };
      if (obsType === -2) iceRemaining++;
      else if (obsType === -3) jellyRemaining++;
      else if (obsType === -4) boxRemaining++;
      else if (obsType === -5) stoneRemaining++;
      totalObstaclesStart++;
    }
  };

  let iceToSpawn = levelConfig.type === "ice" ? (levelConfig.iceCount || 6) : (levelConfig.iceCount || 0);
  let jellyToSpawn = levelConfig.type === "jelly" ? (levelConfig.jellyCount || 6) : (levelConfig.jellyCount || 0);
  let boxToSpawn = levelConfig.boxCount || (lvl >= 5 && lvl % 3 === 2 ? Math.min(5, 2 + Math.floor(lvl / 6)) : 0);
  let stoneToSpawn = levelConfig.stoneCount || (lvl >= 12 && lvl % 4 === 0 ? Math.min(4, 1 + Math.floor((lvl - 10) / 5)) : 0);

  if (lvl >= 10 && lvl % 5 === 0) {
    levelConfig = { ...levelConfig, type: "mixed", name: `Tantangan Campuran Lv.${lvl}` };
    iceToSpawn = Math.max(iceToSpawn, 4);
    jellyToSpawn = Math.max(jellyToSpawn, 4);
    boxToSpawn = Math.max(boxToSpawn, 3);
    stoneToSpawn = Math.max(stoneToSpawn, 2);
  }

  placeObstacles(-2, iceToSpawn, () => {
    if (lvl >= 14) return Math.random() < 0.75 ? 2 : 1;
    if (lvl >= 7) return Math.random() < 0.45 ? 2 : 1;
    return 1;
  });

  placeObstacles(-3, jellyToSpawn, () => {
    if (lvl >= 16) return Math.random() < 0.75 ? 2 : 1;
    if (lvl >= 10) return Math.random() < 0.45 ? 2 : 1;
    return 1;
  });

  placeObstacles(-4, boxToSpawn, () => 2);
  placeObstacles(-5, stoneToSpawn, () => 3);

  if (analyzeMatches().cells.length > 0 || !findValidMove()) {
    shuffleBoard(false);
  }

  resetSpriteStage();
  updateMissionUI(true);
  resizeBoardToFit();
  renderBoardSockets();
  renderHoleLogos();
  syncBoardDOM({ gravityMode: true });
  saveBoardSession();
  scheduleHint();
}

function triggerBoardShake() {
  const trayEl = document.getElementById("boardTray");
  if (!trayEl) return;
  trayEl.classList.remove("board-shake");
  void trayEl.offsetWidth;
  trayEl.classList.add("board-shake");
}

function renderBoardSockets() {
  const socketsEl = document.getElementById("boardSockets");
  if (!socketsEl) return;
  socketsEl.innerHTML = "";
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r]?.[c];
      const div = document.createElement("div");
      div.className = cell && cell.type === -1 ? "w-full h-full hole-tile" : "w-full h-full board-socket";
      socketsEl.appendChild(div);
    }
  }
}

// ==========================================
// KEYED SPRITE ENGINE (ZERO-FLICKER TRANSFORM PHYSICS!)
// ==========================================
function getCellSizePx() {
  const boardEl = document.getElementById("board");
  if (boardEl) {
    const rect = boardEl.getBoundingClientRect();
    if (rect.width > 0) return rect.width / BOARD_SIZE;
  }
  return cachedBoardSize / BOARD_SIZE;
}

function getVisualSignature(cell) {
  return `${cell.type}|${cell.special || ""}|${cell.hp || 0}`;
}

function populateSpriteContent(el, cell) {
  const hitArea = el.querySelector(".tile-hitarea");
  if (!hitArea) return;
  hitArea.innerHTML = "";

  const inner = document.createElement("div");
  inner.className = "tile-inner";

  if (isObstacleType(cell.type)) {
    inner.innerHTML = buildObstacleSvg(cell.type, cell.hp || 1);
    hitArea.appendChild(inner);

    const hp = cell.hp || 1;
    if (hp > 1) {
      const hpBadge = document.createElement("span");
      hpBadge.className =
        "absolute bottom-0.5 right-0.5 px-1.5 py-0.2 rounded-md bg-slate-950/85 border border-white/25 text-[10px] font-black text-white leading-tight shadow tabular-nums z-10 pointer-events-none";
      hpBadge.textContent = hp;
      hitArea.appendChild(hpBadge);
    }
    el.classList.remove("tile-special-glow", "special-wrapped-armed");
    hitArea.style.cursor = "default";
  } else {
    inner.innerHTML = buildCandySvg(cell.type, cell.special);
    hitArea.appendChild(inner);
    el.classList.toggle("tile-special-glow", Boolean(cell.special && cell.special !== "wrapped_armed"));
    el.classList.toggle("special-wrapped-armed", cell.special === "wrapped_armed");
    hitArea.style.cursor = "pointer";
  }
  el.dataset.sig = getVisualSignature(cell);
}

function createTileSprite(cell, r, c) {
  const el = document.createElement("div");
  el.className = "tile-sprite";
  el.dataset.uid = String(cell.uid);
  el.dataset.r = String(r);
  el.dataset.c = String(c);

  const hitArea = document.createElement("div");
  hitArea.className = "tile-hitarea";
  el.appendChild(hitArea);

  populateSpriteContent(el, cell);

  el.addEventListener("pointerdown", (e) => {
    const curR = Number(el.dataset.r);
    const curC = Number(el.dataset.c);
    if (!isSwappableCell(curR, curC)) return;
    handlePointerDown(e, curR, curC, el);
  });

  return el;
}

function triggerLandingBounce(el, delayMs) {
  setTimeout(() => {
    if (!el || !el.isConnected) return;
    el.classList.remove("tile-land-bounce");
    void el.offsetWidth;
    el.classList.add("tile-land-bounce");
    setTimeout(() => el.classList.remove("tile-land-bounce"), 240);
  }, delayMs);
}

function syncBoardDOM({ instant = false, swapMode = false, gravityMode = false, shuffleMode = false } = {}) {
  const boardEl = document.getElementById("board");
  if (!boardEl) return;
  const activeUids = new Set();
  const newlyAdded = [];
  const toReflowMove = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r]?.[c];
      if (!cell || cell.type === -1 || cell.type === null) continue;
      if (!cell.uid) cell.uid = allocUid();

      activeUids.add(cell.uid);
      let el = tileDomMap.get(cell.uid);
      const targetPctX = c * 100;
      const targetPctY = r * 100;

      if (!el) {
        el = createTileSprite(cell, r, c);
        tileDomMap.set(cell.uid, el);

        if (!instant && cell.spawnRow !== undefined && cell.spawnRow !== null) {
          const startPctY = cell.spawnRow * 100;
          el.style.transition = "none";
          el.style.transform = `translate3d(${targetPctX}%, ${startPctY}%, 0)`;
          boardEl.appendChild(el);
          newlyAdded.push({ el, c, targetPctX, targetPctY, dropDist: r - cell.spawnRow });
        } else {
          el.style.transition = "none";
          el.style.transform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;
          boardEl.appendChild(el);
        }
        cell.spawnRow = null;
      } else {
        el.dataset.r = String(r);
        el.dataset.c = String(c);

        if (el.dataset.sig !== getVisualSignature(cell)) {
          populateSpriteContent(el, cell);
        }

        const prevR = Number(el.dataset.prevR ?? r);
        const dropDist = Math.max(0, r - prevR);

        if (instant) {
          el.style.transition = "none";
          el.style.transform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;
        } else if (swapMode) {
          if (el.style.transition === "none" || el.style.transition.startsWith("none")) {
            toReflowMove.push({
              el,
              transition: "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)",
              transform: `translate3d(${targetPctX}%, ${targetPctY}%, 0)`
            });
          } else {
            el.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
            el.style.transform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;
          }
        } else if (shuffleMode) {
          el.style.transition = "transform 420ms cubic-bezier(0.34, 1.22, 0.64, 1)";
          el.style.transform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;
        } else if (gravityMode && dropDist > 0) {
          const dur = Math.min(440, 210 + dropDist * 38);
          const delay = c * 14;
          el.style.transition = `transform ${dur}ms cubic-bezier(0.22, 1.08, 0.36, 1) ${delay}ms`;
          el.style.transform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;
          triggerLandingBounce(el, dur + delay - 20);
        } else {
          el.style.transition = "transform 185ms cubic-bezier(0.22, 1, 0.36, 1)";
          el.style.transform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;
        }
      }

      el.dataset.prevR = String(r);
      el.dataset.prevC = String(c);

      const isSelected = selectedTile && selectedTile.r === r && selectedTile.c === c;
      el.classList.toggle("tile-selected", Boolean(isSelected));
      el.classList.toggle("tile-destroying", Boolean(cell.destroying));

      if (cell.spawnSpecial) {
        el.classList.remove("tile-spawn-special");
        void el.offsetWidth;
        el.classList.add("tile-spawn-special");
        cell.spawnSpecial = false;
      }
      if (cell.justHit) {
        el.classList.remove("tile-hit-crack");
        void el.offsetWidth;
        el.classList.add("tile-hit-crack");
        cell.justHit = false;
      }
    }
  }

  if (toReflowMove.length > 0) {
    void boardEl.offsetHeight;
    toReflowMove.forEach(({ el, transition, transform }) => {
      el.style.transition = transition;
      el.style.transform = transform;
    });
  }

  if (newlyAdded.length > 0) {
    requestAnimationFrame(() => {
      void boardEl.offsetHeight;
      newlyAdded.forEach(({ el, c, targetPctX, targetPctY, dropDist }) => {
        if (!el.isConnected) return;
        const dur = Math.min(460, 220 + Math.max(1, dropDist) * 34);
        const delay = c * 14;
        el.style.transition = `transform ${dur}ms cubic-bezier(0.22, 1.08, 0.36, 1) ${delay}ms`;
        el.style.transform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;
        triggerLandingBounce(el, dur + delay - 20);
      });
    });
  }

  for (const [uid, el] of tileDomMap.entries()) {
    if (!activeUids.has(uid)) {
      el.remove();
      tileDomMap.delete(uid);
    }
  }

  updateSelectionAndHintDOM();
}

function updateSelectionAndHintDOM() {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r]?.[c];
      if (!cell || !cell.uid) continue;
      const el = tileDomMap.get(cell.uid);
      if (!el) continue;

      const isSelected = selectedTile && selectedTile.r === r && selectedTile.c === c;
      el.classList.toggle("tile-selected", Boolean(isSelected));

      let isHint = false;
      let hintDx = 0;
      let hintDy = 0;
      if (playerState.hintEnabled && hintPair && !isAnimating) {
        if (hintPair[0].r === r && hintPair[0].c === c) {
          isHint = true;
          hintDx = (hintPair[1].c - hintPair[0].c) * 6;
          hintDy = (hintPair[1].r - hintPair[0].r) * 6;
        } else if (hintPair[1].r === r && hintPair[1].c === c) {
          isHint = true;
          hintDx = (hintPair[0].c - hintPair[1].c) * 6;
          hintDy = (hintPair[0].r - hintPair[1].r) * 6;
        }
      }

      el.classList.toggle("tile-hint", isHint);
      if (isHint) {
        el.style.setProperty("--hint-dx", `${hintDx}px`);
        el.style.setProperty("--hint-dy", `${hintDy}px`);
      }
    }
  }
}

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
// KONTROL SWIPE & TAP (LIVE DRAG FOLLOW)
// ==========================================
let startX = 0, startY = 0, activeDrag = null;

function handlePointerDown(e, r, c, tileEl) {
  if (isAnimating || moves <= 0) return;
  if (e.cancelable) e.preventDefault();

  const cellSize = getCellSizePx();
  const basePctX = c * 100;
  const basePctY = r * 100;

  startX = e.clientX;
  startY = e.clientY;
  activeDrag = { r, c, pointerId: e.pointerId, tileEl };

  if (tileEl) {
    tileEl.style.zIndex = "30";
    tileEl.style.transition = "transform 0.06s ease-out";
    tileEl.style.transform = `translate3d(${basePctX}%, ${basePctY}%, 0) scale(1.08)`;
  }

  if (e.currentTarget && e.currentTarget.setPointerCapture) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {}
  }

  const resetDragTile = () => {
    if (tileEl) {
      tileEl.style.zIndex = "";
      tileEl.style.transition = "transform 150ms cubic-bezier(0.22, 1, 0.36, 1)";
      tileEl.style.transform = `translate3d(${basePctX}%, ${basePctY}%, 0)`;
    }
  };

  const onPointerMove = (moveEvent) => {
    if (!activeDrag) return;
    const dx = moveEvent.clientX - startX;
    const dy = moveEvent.clientY - startY;

    if (tileEl) {
      tileEl.style.transition = "none";
      if (Math.abs(dx) > Math.abs(dy)) {
        const clampedX = Math.max(-cellSize * 0.45, Math.min(cellSize * 0.45, dx * 0.78));
        tileEl.style.transform = `translate3d(calc(${basePctX}% + ${clampedX}px), ${basePctY}%, 0) scale(1.1)`;
      } else {
        const clampedY = Math.max(-cellSize * 0.45, Math.min(cellSize * 0.45, dy * 0.78));
        tileEl.style.transform = `translate3d(${basePctX}%, calc(${basePctY}% + ${clampedY}px), 0) scale(1.1)`;
      }
    }

    const threshold = Math.max(16, cellSize * 0.36);
    if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
      const originR = activeDrag.r;
      const originC = activeDrag.c;
      let targetR = originR;
      let targetC = originC;

      if (Math.abs(dx) > Math.abs(dy)) {
        targetC += dx > 0 ? 1 : -1;
      } else {
        targetR += dy > 0 ? 1 : -1;
      }

      cleanup(false);
      if (isSwappableCell(originR, originC) && isSwappableCell(targetR, targetC)) {
        selectedTile = null;
        attemptSwap(originR, originC, targetR, targetC);
      } else {
        resetDragTile();
        if (tileEl) {
          tileEl.classList.remove("tile-invalid");
          void tileEl.offsetWidth;
          tileEl.classList.add("tile-invalid");
          playInvalidSwapSound();
        }
      }
    }
  };

  const onPointerUp = () => {
    if (activeDrag) {
      const { r: tapR, c: tapC } = activeDrag;
      cleanup(true);
      handleTileClick(tapR, tapC);
    }
  };

  const cleanup = (shouldReset = true) => {
    activeDrag = null;
    if (shouldReset) resetDragTile();
    else if (tileEl) tileEl.style.zIndex = "";
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onCancel);
  };

  const onCancel = () => cleanup(true);

  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onCancel);
}

function handleTileClick(r, c) {
  if (isAnimating || moves <= 0) return;

  if (!selectedTile) {
    selectedTile = { r, c };
    playSelectSound();
    updateSelectionAndHintDOM();
    return;
  }
  if (selectedTile.r === r && selectedTile.c === c) {
    selectedTile = null;
    updateSelectionAndHintDOM();
    if (board[r][c]?.special) {
      activateSingleSpecial(r, c);
    }
    return;
  }
  const isAdjacent = Math.abs(selectedTile.r - r) + Math.abs(selectedTile.c - c) === 1;
  if (isAdjacent && isSwappableCell(selectedTile.r, selectedTile.c) && isSwappableCell(r, c)) {
    const prev = selectedTile;
    selectedTile = null;
    updateSelectionAndHintDOM();
    attemptSwap(prev.r, prev.c, r, c);
  } else if (isSwappableCell(r, c)) {
    selectedTile = { r, c };
    playSelectSound();
    updateSelectionAndHintDOM();
  }
}

async function activateSingleSpecial(r, c) {
  if (isAnimating || moves <= 0 || !board[r][c]?.special) return;
  const runId = activeRunId;
  isAnimating = true;
  clearHint();
  moves--;
  updateMovesUI();

  const coordSet = new Set([`${r},${c}`]);
  await destroySetWithChainReaction(coordSet, 1, runId);
  if (runId !== activeRunId) return;
  await applyGravityAndCascade(2, runId);
  if (runId !== activeRunId) return;
  await finishTurn(runId);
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
  const tempUid = board[r1][c1].uid;

  board[r1][c1].type = board[r2][c2].type;
  board[r1][c1].special = board[r2][c2].special || null;
  board[r1][c1].uid = board[r2][c2].uid;

  board[r2][c2].type = tempType;
  board[r2][c2].special = tempSpecial;
  board[r2][c2].uid = tempUid;
}

async function attemptSwap(r1, c1, r2, c2) {
  const runId = activeRunId;
  isAnimating = true;
  clearHint();
  lastSwapCoords = [
    { r: r1, c: c1 },
    { r: r2, c: c2 }
  ];

  playSwapSound();
  const movedUid = board[r1][c1]?.uid;
  const partnerUid = board[r2][c2]?.uid;

  swapData(r1, c1, r2, c2);
  const elTop = tileDomMap.get(movedUid);
  const elBottom = tileDomMap.get(partnerUid);
  if (elTop) {
    elTop.classList.remove("tile-swap-top", "tile-swap-bottom");
    void elTop.offsetWidth;
    elTop.classList.add("tile-swap-top");
  }
  if (elBottom) {
    elBottom.classList.remove("tile-swap-top", "tile-swap-bottom");
    void elBottom.offsetWidth;
    elBottom.classList.add("tile-swap-bottom");
  }

  spawnParticles((r1 + r2) / 2, (c1 + c2) / 2, "#ffffff", null, 4);
  syncBoardDOM({ swapMode: true });
  await sleep(210);
  if (elTop) elTop.classList.remove("tile-swap-top");
  if (elBottom) elBottom.classList.remove("tile-swap-bottom");
  if (runId !== activeRunId) return;

  const cellA = board[r1][c1];
  const cellB = board[r2][c2];

  // 1. Cek Kombinasi Permen Spesial atau Color Bomb
  const comboHandled = await handleSpecialSwapCombo(r1, c1, r2, c2, cellA, cellB, runId);
  if (runId !== activeRunId) return;
  if (comboHandled) {
    moves--;
    updateMovesUI();
    await applyGravityAndCascade(2, runId);
    if (runId !== activeRunId) return;
    await finishTurn(runId);
    return;
  }

  // 2. Cek Match Biasa / Pembentukan Permen Spesial
  const matchData = analyzeMatches();
  if (matchData.cells.length === 0) {
    playInvalidSwapSound();
    swapData(r1, c1, r2, c2);
    if (elTop) elTop.classList.add("tile-swap-top");
    if (elBottom) elBottom.classList.add("tile-swap-bottom");
    syncBoardDOM({ swapMode: true });
    await sleep(205);
    if (elTop) elTop.classList.remove("tile-swap-top");
    if (elBottom) elBottom.classList.remove("tile-swap-bottom");
    if (runId !== activeRunId) return;

    const backEl1 = tileDomMap.get(board[r1][c1]?.uid);
    const backEl2 = tileDomMap.get(board[r2][c2]?.uid);
    [backEl1, backEl2].forEach((el) => {
      if (el) {
        el.classList.remove("tile-invalid");
        void el.offsetWidth;
        el.classList.add("tile-invalid");
      }
    });

    await sleep(210);
    if (runId !== activeRunId) return;
    isAnimating = false;
    scheduleHint();
    return;
  }

  moves--;
  updateMovesUI();
  await processMatchesCascade(matchData, 1, runId);
  if (runId !== activeRunId) return;
  await finishTurn(runId);
}

async function finishTurn(runId) {
  if (runId !== activeRunId) return;

  let leftoverBombs = new Set();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c]?.special === "wrapped_armed") {
        leftoverBombs.add(`${r},${c}`);
      }
    }
  }
  if (leftoverBombs.size > 0) {
    await destroySetWithChainReaction(leftoverBombs, 2, runId);
    if (runId !== activeRunId) return;
    await applyGravityAndCascade(2, runId);
    if (runId !== activeRunId) return;
  }

  if (!findValidMove()) {
    showCombo("ACAK PAPAN! 🔀");
    shuffleBoard(true);
    syncBoardDOM({ shuffleMode: true });
    await sleep(450);
    if (runId !== activeRunId) return;
  }

  isAnimating = false;
  saveBoardSession();
  await checkGameState(runId);
  if (runId === activeRunId && moves > 0 && !isAnimating) {
    scheduleHint();
  }
}

// ==========================================
// KOMBINASI 2 PERMEN SPESIAL & COLOR BOMB
// ==========================================
async function handleSpecialSwapCombo(r1, c1, r2, c2, cellA, cellB, runId) {
  const spA = cellA.special;
  const spB = cellB.special;

  if (!spA && !spB) return false;

  let toDestroy = new Set();
  const addCoord = (r, c) => {
    if (isValidCell(r, c)) toDestroy.add(`${r},${c}`);
  };

  if (spA === "bomb" && spB === "bomb") {
    showCombo("MEGA NOVA! 🌈");
    playColorBombSound();
    playExplosionSound();
    spawnShockwave(r2, c2, "#ffffff", 4.5);
    for (let r = 0; r < BOARD_SIZE; r++) {
      spawnBeam(true, r);
      for (let c = 0; c < BOARD_SIZE; c++) addCoord(r, c);
    }
  } else if (spA === "bomb" || spB === "bomb") {
    const bombCell = spA === "bomb" ? { r: r1, c: c1 } : { r: r2, c: c2 };
    const otherCell = spA === "bomb" ? cellB : cellA;
    const targetColor = otherCell.type;
    const inheritedSpecial = otherCell.special;

    addCoord(bombCell.r, bombCell.c);
    showCombo(inheritedSpecial ? "SUPER COLOR COMBO! ✨" : "COLOR BOMB! 🌈");
    playColorBombSound();
    spawnShockwave(bombCell.r, bombCell.c, "#ec4899", 2.4);

    const beamColor = PARTICLE_COLORS[targetColor] || "#ec4899";
    const matchedTargets = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board[r][c].type === targetColor) {
          matchedTargets.push({ r, c });
        }
      }
    }

    // Animasi tembak sinar pelangi satu per satu & transformasi spesial ala Candy Crush
    for (let i = 0; i < matchedTargets.length; i++) {
      if (runId !== activeRunId) return true;
      const t = matchedTargets[i];
      spawnColorZapBeam(bombCell.r, bombCell.c, t.r, t.c, beamColor);
      if (inheritedSpecial) {
        board[t.r][t.c].special = inheritedSpecial === "bomb" ? "wrapped" : inheritedSpecial;
        board[t.r][t.c].spawnSpecial = true;
        syncBoardDOM();
      }
      addCoord(t.r, t.c);
      if (i % 2 === 0) await sleep(28);
    }
    await sleep(inheritedSpecial ? 220 : 120);
    if (runId !== activeRunId) return true;
  } else if (spA && spB) {
    addCoord(r1, c1);
    addCoord(r2, c2);

    if (spA.startsWith("striped") && spB.startsWith("striped")) {
      showCombo("CROSS LASER! ⚡");
      playLaserSound();
      spawnShockwave(r2, c2, "#38bdf8", 2.0);
      spawnBeam(true, r2);
      spawnBeam(false, c2);
      for (let i = 0; i < BOARD_SIZE; i++) {
        addCoord(r2, i);
        addCoord(i, c2);
      }
    } else if ((spA.startsWith("striped") && spB === "wrapped") || (spA === "wrapped" && spB.startsWith("striped"))) {
      showCombo("GIANT BLAST! 💥");
      playLaserSound();
      playExplosionSound();
      spawnShockwave(r2, c2, "#fb923c", 3.2);
      for (let d = -1; d <= 1; d++) {
        if (r2 + d >= 0 && r2 + d < BOARD_SIZE) spawnBeam(true, r2 + d);
        if (c2 + d >= 0 && c2 + d < BOARD_SIZE) spawnBeam(false, c2 + d);
        for (let i = 0; i < BOARD_SIZE; i++) {
          addCoord(r2 + d, i);
          addCoord(i, c2 + d);
        }
      }
    } else if (spA === "wrapped" && spB === "wrapped") {
      showCombo("ULTRA BOOM! 💣");
      playExplosionSound();
      spawnShockwave(r2, c2, "#facc15", 3.6);
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) addCoord(r2 + dr, c2 + dc);
      }
    } else if (spA === "fish" && spB === "fish") {
      showCombo("TRIPLE ROCKET! 🚀");
      playRocketSound();
      const targets = pickSmartTargets(3, toDestroy);
      targets.forEach((t) => {
        flyRocketToTarget(r2, c2, t.r, t.c);
        addCoord(t.r, t.c);
      });
      await sleep(250);
      if (runId !== activeRunId) return true;
    } else if (spA === "fish" || spB === "fish") {
      const otherSp = spA === "fish" ? spB : spA;
      showCombo("ROCKET BLAST! 🚀");
      playRocketSound();
      const targets = pickSmartTargets(1, toDestroy);
      targets.forEach((t) => {
        board[t.r][t.c].special = otherSp;
        flyRocketToTarget(r2, c2, t.r, t.c);
        addCoord(t.r, t.c);
      });
      await sleep(250);
      if (runId !== activeRunId) return true;
    }
  } else {
    return false;
  }

  await destroySetWithChainReaction(toDestroy, 2, runId);
  return true;
}

// ==========================================
// DETEKSI MATCH, COMBO & GRAVITASI
// ==========================================
function analyzeMatches() {
  let matchedSet = new Set();
  let hGroups = [];
  let vGroups = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    let c = 0;
    while (c < BOARD_SIZE - 2) {
      const t = board[r][c]?.type;
      if (t === null || t === undefined || t < 0 || board[r][c].special === "bomb") {
        c++;
        continue;
      }
      if (
        board[r][c + 1]?.type === t &&
        board[r][c + 1]?.special !== "bomb" &&
        board[r][c + 2]?.type === t &&
        board[r][c + 2]?.special !== "bomb"
      ) {
        let group = [];
        let k = c;
        while (k < BOARD_SIZE && board[r][k]?.type === t && board[r][k]?.special !== "bomb") {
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

  for (let c = 0; c < BOARD_SIZE; c++) {
    let r = 0;
    while (r < BOARD_SIZE - 2) {
      const t = board[r][c]?.type;
      if (t === null || t === undefined || t < 0 || board[r][c].special === "bomb") {
        r++;
        continue;
      }
      if (
        board[r + 1][c]?.type === t &&
        board[r + 1][c]?.special !== "bomb" &&
        board[r + 2][c]?.type === t &&
        board[r + 2][c]?.special !== "bomb"
      ) {
        let group = [];
        let k = r;
        while (k < BOARD_SIZE && board[k][c]?.type === t && board[k][c]?.special !== "bomb") {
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

  let specialSpawns = [];
  let usedInSpecial = new Set();

  [...hGroups, ...vGroups].forEach((g) => {
    if (g.cells.length >= 5) {
      const pivot = pickPivotCell(g.cells);
      specialSpawns.push({ r: pivot.r, c: pivot.c, type: g.type, special: "bomb" });
      g.cells.forEach((cell) => usedInSpecial.add(`${cell.r},${cell.c}`));
    }
  });

  hGroups.forEach((hg) => {
    vGroups.forEach((vg) => {
      if (hg.type !== vg.type) return;
      const intersect = hg.cells.find((hc) => vg.cells.some((vc) => vc.r === hc.r && vc.c === hc.c));
      if (intersect && !usedInSpecial.has(`${intersect.r},${intersect.c}`)) {
        specialSpawns.push({ r: intersect.r, c: intersect.c, type: hg.type, special: "wrapped" });
        hg.cells.forEach((cell) => usedInSpecial.add(`${cell.r},${cell.c}`));
        vg.cells.forEach((cell) => usedInSpecial.add(`${cell.r},${cell.c}`));
      }
    });
  });

  hGroups.forEach((g) => {
    if (g.cells.length === 4 && !g.cells.some((cell) => usedInSpecial.has(`${cell.r},${cell.c}`))) {
      const pivot = pickPivotCell(g.cells);
      specialSpawns.push({ r: pivot.r, c: pivot.c, type: g.type, special: "striped_v" });
      g.cells.forEach((cell) => usedInSpecial.add(`${cell.r},${cell.c}`));
    }
  });
  vGroups.forEach((g) => {
    if (g.cells.length === 4 && !g.cells.some((cell) => usedInSpecial.has(`${cell.r},${cell.c}`))) {
      const pivot = pickPivotCell(g.cells);
      specialSpawns.push({ r: pivot.r, c: pivot.c, type: g.type, special: "striped_h" });
      g.cells.forEach((cell) => usedInSpecial.add(`${cell.r},${cell.c}`));
    }
  });

  for (let r = 0; r < BOARD_SIZE - 1; r++) {
    for (let c = 0; c < BOARD_SIZE - 1; c++) {
      const t = board[r][c]?.type;
      if (t === null || t === undefined || t < 0 || board[r][c].special === "bomb") continue;

      const squareCells = [
        { r, c },
        { r, c: c + 1 },
        { r: r + 1, c },
        { r: r + 1, c: c + 1 }
      ];

      const isSquareMatch = squareCells.every(
        (sc) => board[sc.r][sc.c]?.type === t && board[sc.r][sc.c]?.special !== "bomb"
      );

      if (isSquareMatch) {
        squareCells.forEach((sc) => matchedSet.add(`${sc.r},${sc.c}`));
        const alreadySpecial = squareCells.some((sc) => usedInSpecial.has(`${sc.r},${sc.c}`));
        if (!alreadySpecial) {
          const pivot = pickPivotCell(squareCells);
          specialSpawns.push({ r: pivot.r, c: pivot.c, type: t, special: "fish" });
          squareCells.forEach((sc) => usedInSpecial.add(`${sc.r},${sc.c}`));
        }
      }
    }
  }

  const cells = Array.from(matchedSet).map((str) => {
    const [r, c] = str.split(",").map(Number);
    return { r, c };
  });

  return { cells, specialSpawns };
}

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
    const swapped = cells.find(
      (cell) =>
        (cell.r === lastSwapCoords[0].r && cell.c === lastSwapCoords[0].c) ||
        (cell.r === lastSwapCoords[1].r && cell.c === lastSwapCoords[1].c)
    );
    if (swapped) return swapped;
  }
  return cells[Math.floor(cells.length / 2)];
}

async function destroySetWithChainReaction(coordSet, combo, runId) {
  let queue = Array.from(coordSet);
  let processed = new Set();
  let hadLaser = false;
  let hadBomb = false;
  let hadRocket = false;
  let hadColorBomb = false;
  let hadObstacleHit = false;

  while (queue.length > 0) {
    const key = queue.shift();
    if (processed.has(key)) continue;
    processed.add(key);

    const [r, c] = key.split(",").map(Number);
    const cell = board[r]?.[c];
    if (!cell || cell.type === -1 || cell.type === null) continue;

    if (cell.special === "striped_h") {
      hadLaser = true;
      spawnBeam(true, r);
      spawnShockwave(r, c, "#38bdf8", 1.5);
      for (let i = 0; i < BOARD_SIZE; i++) queue.push(`${r},${i}`);
    } else if (cell.special === "striped_v") {
      hadLaser = true;
      spawnBeam(false, c);
      spawnShockwave(r, c, "#fb7185", 1.5);
      for (let i = 0; i < BOARD_SIZE; i++) queue.push(`${i},${c}`);
    } else if (cell.special === "wrapped" || cell.special === "wrapped_armed") {
      hadBomb = true;
      spawnShockwave(r, c, "#facc15", 2.3);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (isValidCell(r + dr, c + dc)) queue.push(`${r + dr},${c + dc}`);
        }
      }
    } else if (cell.special === "fish") {
      hadRocket = true;
      const targets = pickSmartTargets(1, processed);
      targets.forEach((t) => {
        flyRocketToTarget(r, c, t.r, t.c);
        queue.push(`${t.r},${t.c}`);
      });
    } else if (cell.special === "bomb") {
      hadColorBomb = true;
      const randColor = Math.floor(Math.random() * levelConfig.candyTypes);
      const beamColor = PARTICLE_COLORS[randColor] || "#ec4899";
      spawnShockwave(r, c, "#ec4899", 2.0);
      for (let rr = 0; rr < BOARD_SIZE; rr++) {
        for (let cc = 0; cc < BOARD_SIZE; cc++) {
          if (board[rr][cc]?.type === randColor) {
            spawnColorZapBeam(r, c, rr, cc, beamColor);
            queue.push(`${rr},${cc}`);
          }
        }
      }
    }
  }

  const initialTargets = Array.from(processed);
  initialTargets.forEach((key) => {
    const [r, c] = key.split(",").map(Number);
    const neighbors = [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1]
    ];
    neighbors.forEach(([nr, nc]) => {
      if (isValidCell(nr, nc) && isObstacleType(board[nr][nc].type)) {
        processed.add(`${nr},${nc}`);
      }
    });
  });

  if (hadLaser) playLaserSound();
  if (hadBomb) playExplosionSound();
  if (hadRocket) playRocketSound();
  if (hadColorBomb) playColorBombSound();
  playPopSound(combo);

  if (processed.size >= 5 || combo >= 2 || hadBomb || hadLaser) {
    triggerBoardShake();
  }

  let totalPointsEarned = 0;
  let labelAnchor = null;

  processed.forEach((key) => {
    const [r, c] = key.split(",").map(Number);
    const cell = board[r][c];
    if (!cell || cell.type === -1 || cell.type === null) return;

    const pts = 35 * combo;

    if (isObstacleType(cell.type)) {
      hadObstacleHit = true;
      const def = OBSTACLE_DEFS[String(cell.type)];
      cell.hp = (cell.hp || 1) - 1;
      spawnParticles(r, c, def.color, cell.hp > 0 ? "RETAK!" : `+${def.points}`, 8);

      if (cell.hp > 0) {
        cell.justHit = true;
        score += 25;
      } else {
        const obsSvg = buildObstacleSvg(cell.type, 1);
        if (cell.type === -2) iceRemaining = Math.max(0, iceRemaining - 1);
        else if (cell.type === -3) jellyRemaining = Math.max(0, jellyRemaining - 1);
        else if (cell.type === -4) boxRemaining = Math.max(0, boxRemaining - 1);
        else if (cell.type === -5) stoneRemaining = Math.max(0, stoneRemaining - 1);

        flyCollectToHud(r, c, obsSvg);
        cell.ice = false;
        cell.jelly = false;
        cell.destroying = true;
        score += def.points;
      }
      return;
    }

    const color = PARTICLE_COLORS[cell.type] || "#ffffff";
    if (levelConfig.type === "collect" && cell.type === levelConfig.targetCandy) {
      collectedCount++;
      flyCollectToHud(r, c, buildCandySvg(cell.type, null));
    }

    if (!labelAnchor) labelAnchor = { r, c, color };

    const wasWrapped = cell.special === "wrapped";
    spawnParticles(r, c, color, null, 7);

    if (wasWrapped) {
      cell.special = "wrapped_armed";
      cell.spawnSpecial = true;
    } else {
      cell.destroying = true;
    }

    totalPointsEarned += pts;
    score += pts;
  });

  if (hadObstacleHit) playCrackSound();
  if (labelAnchor && totalPointsEarned > 0) {
    spawnParticles(labelAnchor.r, labelAnchor.c, labelAnchor.color, `+${totalPointsEarned}`, 2);
  }

  updateMissionUI();
  syncBoardDOM();
  await sleep(240);
  if (runId !== activeRunId) return;

  processed.forEach((key) => {
    const [r, c] = key.split(",").map(Number);
    const cell = board[r][c];
    if (!cell || !cell.destroying) return;
    cell.destroying = false;
    cell.type = null;
    cell.special = null;
    cell.uid = null;
    cell.hp = 0;
  });
}

async function processMatchesCascade(matchData, combo, runId) {
  if (runId !== activeRunId) return;
  if (combo > 1) showCombo(combo);
  lastSwapCoords = null;

  // Jika membentuk item spesial (4 sebaris / L / T / 5 sebaris / 2x2), tarik item cocok masuk ke titik spawn!
  if (matchData.specialSpawns.length > 0) {
    const pivot = matchData.specialSpawns[0];
    const pxPct = pivot.c * 100;
    const pyPct = pivot.r * 100;
    matchData.cells.forEach((m) => {
      if (m.r === pivot.r && m.c === pivot.c) return;
      const cell = board[m.r]?.[m.c];
      if (!cell || cell.special || !cell.uid) return;
      const el = tileDomMap.get(cell.uid);
      if (el) {
        el.style.zIndex = "22";
        el.style.transition = "transform 135ms cubic-bezier(0.3, 0, 0.8, 0.5), opacity 135ms ease";
        el.style.transform = `translate3d(${pxPct}%, ${pyPct}%, 0) scale(0.42)`;
        el.style.opacity = "0.35";
      }
    });
    await sleep(130);
    if (runId !== activeRunId) return;
  }

  const coordSet = new Set(matchData.cells.map((m) => `${m.r},${m.c}`));
  await destroySetWithChainReaction(coordSet, combo, runId);
  if (runId !== activeRunId) return;

  if (matchData.specialSpawns.length > 0) {
    playSpecialSpawnSound();
    matchData.specialSpawns.forEach((sp) => {
      if (board[sp.r]?.[sp.c] && board[sp.r][sp.c].type !== -1) {
        board[sp.r][sp.c].uid = allocUid();
        board[sp.r][sp.c].type = sp.type;
        board[sp.r][sp.c].special = sp.special;
        board[sp.r][sp.c].spawnSpecial = true;
        board[sp.r][sp.c].hp = 0;
        board[sp.r][sp.c].ice = false;
        board[sp.r][sp.c].jelly = false;
        spawnShockwave(sp.r, sp.c, "#ffffff", 1.25);
      }
    });
    syncBoardDOM();
    await sleep(170);
    if (runId !== activeRunId) return;
  }

  await applyGravityAndCascade(combo + 1, runId);
}

async function applyGravityAndCascade(nextCombo, runId) {
  if (runId !== activeRunId) return;
  let maxDropDistance = 0;

  for (let c = 0; c < BOARD_SIZE; c++) {
    let validCells = [];
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c].type !== -1 && board[r][c].type !== null) {
        validCells.push({
          fromRow: r,
          uid: board[r][c].uid || allocUid(),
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

    // Hitung jumlah kotak baru yang muncul di kolom ini agar bisa ditempatkan di atas papan
    let emptySlotsInCol = 0;
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c].type !== -1) emptySlotsInCol++;
    }
    const newCount = emptySlotsInCol - validCells.length;

    let idx = 0;
    let spawnIdx = 0;
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c].type === -1) continue;
      if (idx < validCells.length) {
        const dropDist = r - validCells[idx].fromRow;
        if (dropDist > maxDropDistance) maxDropDistance = dropDist;
        board[r][c].uid = validCells[idx].uid;
        board[r][c].type = validCells[idx].type;
        board[r][c].hp = validCells[idx].hp;
        board[r][c].maxHp = validCells[idx].maxHp;
        board[r][c].special = validCells[idx].special;
        board[r][c].spawnSpecial = validCells[idx].spawnSpecial;
        board[r][c].ice = validCells[idx].ice;
        board[r][c].jelly = validCells[idx].jelly;
        board[r][c].spawnRow = null;
        idx++;
      } else {
        spawnIdx++;
        const spawnRow = -(spawnIdx);
        const dropDist = r - spawnRow;
        if (dropDist > maxDropDistance) maxDropDistance = dropDist;
        board[r][c].uid = allocUid();
        board[r][c].type = Math.floor(Math.random() * levelConfig.candyTypes);
        board[r][c].special = rollNaturalSpecial(0.05);
        board[r][c].spawnSpecial = false;
        board[r][c].hp = 0;
        board[r][c].maxHp = 0;
        board[r][c].ice = false;
        board[r][c].jelly = false;
        board[r][c].spawnRow = -newCount + (newCount - spawnIdx) - 0.5;
      }
    }
  }

  syncBoardDOM({ gravityMode: true });
  const waitMs = Math.min(480, 230 + maxDropDistance * 34);
  await sleep(waitMs);
  if (runId !== activeRunId) return;

  let secondBlastSet = new Set();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].special === "wrapped_armed") {
        secondBlastSet.add(`${r},${c}`);
      }
    }
  }

  if (secondBlastSet.size > 0) {
    await sleep(130);
    if (runId !== activeRunId) return;
    await destroySetWithChainReaction(secondBlastSet, nextCombo, runId);
    if (runId !== activeRunId) return;
    await applyGravityAndCascade(nextCombo + 1, runId);
    return;
  }

  const nextMatchData = analyzeMatches();
  if (nextMatchData.cells.length > 0) {
    await processMatchesCascade(nextMatchData, nextCombo, runId);
  }
}

// ==========================================
// SMART HINT SYSTEM & SAFE SHUFFLE
// ==========================================
function findValidMove() {
  let bestMove = null;
  let maxScore = -1;

  const dirs = [
    [0, 1],
    [1, 0]
  ];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!isSwappableCell(r, c)) continue;

      for (const [dr, dc] of dirs) {
        const nr = r + dr,
          nc = c + dc;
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

          analysis.cells.forEach((m) => {
            const cell = board[m.r][m.c];
            if (cell.special) movePriority += 40;
            if (levelConfig.type === "collect" && cell.type === levelConfig.targetCandy) {
              movePriority += 30;
            }

            const adj = [
              [m.r - 1, m.c],
              [m.r + 1, m.c],
              [m.r, m.c - 1],
              [m.r, m.c + 1]
            ];
            adj.forEach(([ar, ac]) => {
              if (isValidCell(ar, ac) && isObstacleType(board[ar][ac].type)) {
                movePriority += 45 + (board[ar][ac].hp || 1) * 10;
              }
            });
          });
        }

        if (movePriority > 0 && movePriority > maxScore) {
          maxScore = movePriority;
          bestMove = [
            { r, c },
            { r: nr, c: nc }
          ];
        }
      }
    }
  }
  return bestMove;
}

function scheduleHint() {
  clearHint();
  if (!playerState.hintEnabled) return;
  const gameScreen = document.getElementById("gameScreen");
  if (!gameScreen || gameScreen.classList.contains("hidden")) return;
  hintTimer = setTimeout(() => {
    if (isAnimating || moves <= 0) return;
    hintPair = findValidMove();
    updateSelectionAndHintDOM();
  }, 1800);
}

function clearHint() {
  if (hintTimer) clearTimeout(hintTimer);
  hintTimer = null;
  if (hintPair) {
    hintPair = null;
    updateSelectionAndHintDOM();
  }
}

function toggleHint() {
  playerState.hintEnabled = !playerState.hintEnabled;
  updateHintButtonUI();
  if (playerState.hintEnabled) {
    hintPair = findValidMove();
  } else {
    clearHint();
  }
  updateSelectionAndHintDOM();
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
  updateSoundButtonUI();
  const modal = document.getElementById("settingsModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeSettingsModal() {
  document.getElementById("settingsModal").classList.add("hidden");
  document.getElementById("settingsModal").classList.remove("flex");
}

// Acak HANYA permen (type >= 0) beserta uid-nya sehingga sprite bergeser mulus ke posisi baru!
function shuffleBoard(markAnimation = true) {
  let coords = [];
  let pool = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c]?.type >= 0) {
        coords.push([r, c]);
        pool.push({
          uid: board[r][c].uid || allocUid(),
          type: board[r][c].type,
          special: board[r][c].special || null
        });
      }
    }
  }

  if (coords.length < 3) return;

  for (let attempt = 0; attempt < 25; attempt++) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    coords.forEach(([r, c], idx) => {
      board[r][c].uid = pool[idx].uid;
      board[r][c].type = pool[idx].type;
      board[r][c].special = pool[idx].special;
      if (markAnimation) board[r][c].spawnSpecial = false;
    });

    if (analyzeMatches().cells.length === 0 && findValidMove()) {
      return;
    }
  }

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c <= BOARD_SIZE - 4; c++) {
      if (
        isSwappableCell(r, c) &&
        isSwappableCell(r, c + 1) &&
        isSwappableCell(r, c + 2) &&
        isSwappableCell(r, c + 3)
      ) {
        const t = board[r][c].type;
        board[r][c + 1].type = t;
        board[r][c + 3].type = t;
        if (board[r][c + 2].type === t) {
          board[r][c + 2].type = (t + 1) % levelConfig.candyTypes;
        }
        return;
      }
    }
  }
}

// ==========================================
// UPDATE UI, SKOR ROLLING, BINTANG & MENANG/KALAH
// ==========================================
function animateScoreDisplay(instant = false) {
  const scoreEl = document.getElementById("currentScore");
  if (!scoreEl) return;

  if (instant) {
    if (scoreAnimFrame) cancelAnimationFrame(scoreAnimFrame);
    displayedScore = score;
    scoreEl.textContent = score.toLocaleString("id-ID");
    return;
  }

  if (scoreAnimFrame) cancelAnimationFrame(scoreAnimFrame);
  const step = () => {
    const diff = score - displayedScore;
    if (Math.abs(diff) <= 3) {
      displayedScore = score;
      scoreEl.textContent = displayedScore.toLocaleString("id-ID");
      scoreAnimFrame = null;
      return;
    }
    displayedScore += Math.ceil(diff * 0.25);
    scoreEl.textContent = displayedScore.toLocaleString("id-ID");
    scoreAnimFrame = requestAnimationFrame(step);
  };
  scoreAnimFrame = requestAnimationFrame(step);
}

function updateMovesUI() {
  const movesEl = document.getElementById("movesLeft");
  if (!movesEl) return;
  movesEl.textContent = moves;
  movesEl.classList.toggle("moves-low", moves > 0 && moves <= 5);
}

function updateLiveStarsUI() {
  const starsEl = document.getElementById("liveStars");
  if (!starsEl || !levelConfig) return;
  const [s1, s2, s3] = getStarThresholds(currentLevel, levelConfig);
  const count = score >= s3 ? 3 : score >= s2 ? 2 : score >= s1 ? 1 : 0;
  starsEl.textContent = "⭐".repeat(count) + "☆".repeat(3 - count);
}

function updateMissionUI(instantScore = false) {
  syncObstacleCountsFromBoard();
  updateMovesUI();
  animateScoreDisplay(instantScore);
  updateLiveStarsUI();
  document.getElementById("missionTitle").textContent = levelConfig.name || `Level ${currentLevel}`;

  const listEl = document.getElementById("missionTargetsList");
  const barEl = document.getElementById("missionProgress");
  if (!listEl) return;

  const items = [];
  let totalGoalUnits = 0;
  let totalDoneUnits = 0;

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
    items.push({ svg: buildObstacleSvg(-2, 1), rem: iceRemaining, done: iceRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - iceRemaining);
  }
  if (hasJelly) {
    const startVal = Math.max(initJelly, jellyRemaining, currentLevel >= 10 && currentLevel % 5 === 0 ? 4 : 0);
    items.push({ svg: buildObstacleSvg(-3, 1), rem: jellyRemaining, done: jellyRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - jellyRemaining);
  }
  if (hasBox) {
    const startVal = Math.max(initBox, boxRemaining, currentLevel >= 10 && currentLevel % 5 === 0 ? 3 : 0);
    items.push({ svg: buildObstacleSvg(-4, 2), rem: boxRemaining, done: boxRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - boxRemaining);
  }
  if (hasStone) {
    const startVal = Math.max(initStone, stoneRemaining, currentLevel >= 10 && currentLevel % 5 === 0 ? 2 : 0);
    items.push({ svg: buildObstacleSvg(-5, 3), rem: stoneRemaining, done: stoneRemaining === 0 });
    totalGoalUnits += startVal;
    totalDoneUnits += Math.max(0, startVal - stoneRemaining);
  }

  if (levelConfig.type === "collect") {
    const rem = Math.max(0, levelConfig.targetCandyCount - collectedCount);
    items.push({ svg: buildCandySvg(levelConfig.targetCandy, null), rem, done: rem === 0 });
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

  listEl.innerHTML = items
    .map((item) => {
      if (item.isScore) {
        return `
          <div class="relative flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 border ${item.done ? "border-emerald-400/50 bg-emerald-500/15" : "border-white/15"}">
            <span class="text-xl leading-none">${item.icon}</span>
            <span class="text-xs font-extrabold tabular-nums ${item.done ? "text-emerald-300" : "text-white"}">
              ${item.done ? "✓ Selesai" : item.rem}
            </span>
          </div>
        `;
      }
      return `
        <div class="relative w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/10 border ${item.done ? "border-emerald-400/60 bg-emerald-500/15" : "border-white/15"} flex items-center justify-center shadow-inner p-1.5">
          <div class="w-full h-full flex items-center justify-center">${item.svg}</div>
          ${
            item.done
              ? `<span class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black flex items-center justify-center shadow">✓</span>`
              : `<span class="absolute -bottom-1 -right-1.5 min-w-[18px] px-1 rounded-md bg-slate-950/90 border border-white/25 text-[11px] font-black text-white text-center leading-tight shadow tabular-nums">${item.rem}</span>`
          }
        </div>
      `;
    })
    .join("");

  const pct = totalGoalUnits > 0 ? Math.min(100, (totalDoneUnits / totalGoalUnits) * 100) : 0;
  barEl.style.width = `${pct}%`;
}

async function checkGameState(runId) {
  if (runId !== activeRunId) return;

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
    isAnimating = true;
    clearHint();
    clearBoardSession();

    const remainingMoves = Math.max(0, moves);
    const bonus = remainingMoves * 60;

    if (remainingMoves > 0) {
      showCombo("BONUS LANGKAH! ✨");
      const visualPops = Math.min(remainingMoves, 8);
      const candyCells = [];
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (board[r][c]?.type >= 0) candyCells.push({ r, c });
        }
      }
      candyCells.sort(() => Math.random() - 0.5);

      for (let i = 0; i < visualPops; i++) {
        if (runId !== activeRunId) return;
        const target = candyCells[i % Math.max(1, candyCells.length)];
        if (target) {
          const color = PARTICLE_COLORS[i % PARTICLE_COLORS.length];
          spawnParticles(target.r, target.c, color, "+60", 6);
          spawnShockwave(target.r, target.c, color, 1.3);
        }
        playBonusTickSound(i);
        await sleep(75);
      }
      if (runId !== activeRunId) return;
    }

    const finalScore = score + bonus;
    score = finalScore;
    updateMissionUI();

    if (finalScore > playerState.highScore) playerState.highScore = finalScore;
    if (!playerState.levelScores[currentLevel] || finalScore > playerState.levelScores[currentLevel]) {
      playerState.levelScores[currentLevel] = finalScore;
    }
    if (currentLevel >= playerState.unlockedLevel) {
      playerState.unlockedLevel = currentLevel + 1;
    }

    updateHeaderUI();
    syncToCloud();

    const starsEarned = calculateStars(finalScore, currentLevel, levelConfig);
    const starsContainer = document.getElementById("resultStars");
    if (starsContainer) {
      starsContainer.innerHTML = [1, 2, 3]
        .map(
          (n, idx) =>
            `<span class="star-pop inline-block" style="animation-delay: ${idx * 140}ms">${n <= starsEarned ? "⭐" : "☆"}</span>`
        )
        .join("");
      starsContainer.classList.remove("hidden");
      starsContainer.classList.add("flex");
    }

    document.getElementById("resultIcon").textContent = "🏆";
    document.getElementById("resultTitle").textContent = `Level ${currentLevel} Selesai!`;
    document.getElementById("resultSub").textContent =
      bonus > 0
        ? `Skor: ${finalScore.toLocaleString("id-ID")} (Bonus Sisa Langkah +${bonus.toLocaleString("id-ID")})`
        : `Skor akhir kamu: ${finalScore.toLocaleString("id-ID")}`;
    document.getElementById("nextLevelBtn").classList.remove("hidden");

    playWinSound();
    spawnConfetti();
    showResultModal();
  } else if (moves <= 0) {
    clearBoardSession();
    const starsContainer = document.getElementById("resultStars");
    if (starsContainer) {
      starsContainer.classList.add("hidden");
      starsContainer.classList.remove("flex");
    }
    document.getElementById("resultIcon").textContent = "😢";
    document.getElementById("resultTitle").textContent = "Langkah Habis!";
    document.getElementById("resultSub").textContent = "Coba lagi, manfaatkan kombo permen spesial untuk skor lebih tinggi!";
    document.getElementById("nextLevelBtn").classList.add("hidden");
    playLoseSound();
    showResultModal();
  }
}

function showResultModal() {
  const modal = document.getElementById("resultModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function restartLevel() {
  startLevel(currentLevel);
}

function nextLevel() {
  startLevel(currentLevel + 1);
}

function showCombo(val) {
  const toast = document.getElementById("comboToast");
  const textEl = document.getElementById("comboText");
  if (!toast || !textEl) return;

  if (typeof val === "number") {
    const labels = ["MANIS!", "KEREN!", "HEBAT!", "LUAR BIASA!", "SENSASIONAL!"];
    const title = labels[Math.min(Math.max(0, val - 2), labels.length - 1)];
    textEl.textContent = `${title} x${val} 🔥`;
  } else {
    textEl.textContent = val;
  }

  toast.classList.remove("opacity-0", "combo-pop-active");
  void toast.offsetWidth;
  toast.classList.add("combo-pop-active");

  if (comboToastTimer) clearTimeout(comboToastTimer);
  comboToastTimer = setTimeout(() => {
    toast.classList.remove("combo-pop-active");
    toast.classList.add("opacity-0");
  }, 950);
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
    btn.className = `py-2.5 rounded-xl text-xs font-extrabold border transition active:scale-95 tabular-nums ${
      i === currentLevel
        ? "bg-amber-400 text-slate-950 border-amber-300"
        : unlocked
        ? "bg-white/10 hover:bg-white/20 border-white/15 text-white"
        : "bg-slate-900/60 border-white/5 text-slate-600 cursor-not-allowed"
    }`;
    btn.textContent = unlocked ? i : "🔒";
    if (unlocked) {
      btn.onclick = () => {
        playSelectSound();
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
      const gameScreen = document.getElementById("gameScreen");
      if (gameScreen && !gameScreen.classList.contains("hidden")) {
        startLevel(playerState.unlockedLevel);
      }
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
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ==========================================
// NAVIGASI OPENING <-> GAMEPLAY & START
// ==========================================
function resizeBoardToFit() {
  const wrapper = document.getElementById("boardWrapper");
  if (!wrapper) return;

  const rect = wrapper.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const availW = rect.width - 16;
  const availH = rect.height - 16;
  const finalSize = Math.floor(Math.max(220, Math.min(availW, availH, 500)));
  cachedBoardSize = finalSize;

  document.documentElement.style.setProperty("--board-size", `${finalSize}px`);
}

if (typeof ResizeObserver !== "undefined") {
  const wrapperEl = document.getElementById("boardWrapper");
  if (wrapperEl) {
    const boardRo = new ResizeObserver(() => resizeBoardToFit());
    boardRo.observe(wrapperEl);
  }
}

window.addEventListener("resize", resizeBoardToFit);
window.addEventListener("load", resizeBoardToFit);
window.addEventListener("orientationchange", () => setTimeout(resizeBoardToFit, 120));

function showGameScreen() {
  document.getElementById("homeScreen").classList.add("hidden");
  const gameScreen = document.getElementById("gameScreen");
  gameScreen.classList.remove("hidden");
  gameScreen.classList.add("flex");
  requestAnimationFrame(resizeBoardToFit);
}

function enterGameFromHome() {
  playSelectSound();
  showGameScreen();
  resumeOrStartLevel();
}

function backToHome() {
  activeRunId++;
  isAnimating = false;
  saveBoardSession();
  clearHint();
  document.getElementById("gameScreen").classList.add("hidden");
  document.getElementById("gameScreen").classList.remove("flex");
  document.getElementById("homeScreen").classList.remove("hidden");
  updateHeaderUI();
}

window.__MYGAME_V4_READY__ = true;
loadLocalState();
