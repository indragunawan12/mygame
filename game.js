// ==========================================
// KONFIGURASI
// ==========================================
const GAS_URL = "https://script.google.com/macros/s/AKfycbwtyU-BNCheQ9z601mZX50cb0rSNjTkplv1W9dOn3h1zl6p5L5ylgqGvJHVccQqib5L0g/exec";
const ANDROID_APK_URL = "https://github.com/indragunawan12/mygame/releases/download/latest-apk/MyGame.apk";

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

const MAX_LIVES = 5;
const LIFE_REGEN_MS = 5 * 60 * 1000;
const EXTRA_MOVES_COST = 60;
const REFILL_LIVES_COST = 50;
const STAR_CHEST_GOAL = 10;

const BOOSTER_DEFS = {
  hammer: {
    key: "hammer",
    name: "Palu",
    fullName: "Palu Penghancur",
    desc: "Hancurkan 1 permata atau pukul keras rintangan apa saja.",
    price: 40,
    color: "#f59e0b",
    svg: `<svg viewBox="0 0 48 48" class="w-7 h-7"><g transform="rotate(-32 24 24)"><rect x="21" y="18" width="6" height="23" rx="3" fill="#b45309" stroke="#fde68a" stroke-width="1.6"/><rect x="11" y="9" width="26" height="12" rx="4" fill="url(#g-yellow)" stroke="#ffffff" stroke-width="1.8"/><rect x="14" y="11" width="20" height="3.5" rx="1.5" fill="#ffffff" fill-opacity="0.55"/></g><circle cx="36" cy="11" r="2.5" fill="#fef08a"/></svg>`
  },
  glove: {
    key: "glove",
    name: "Tukar",
    fullName: "Sarung Tangan Tukar",
    desc: "Tukar bebas 2 permata bersebelahan tanpa harus langsung cocok.",
    price: 50,
    color: "#38bdf8",
    svg: `<svg viewBox="0 0 48 48" class="w-7 h-7"><circle cx="24" cy="24" r="18" fill="url(#g-blue)" fill-opacity="0.22" stroke="#7dd3fc" stroke-width="1.8"/><path d="M14 19 H32 M27 14 L33 19 L27 24" fill="none" stroke="#fef08a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M34 29 H16 M21 24 L15 29 L21 34" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  },
  shuffle: {
    key: "shuffle",
    name: "Acak",
    fullName: "Acak Papan",
    desc: "Acak ulang seluruh posisi permata di papan tanpa batas langkah.",
    price: 30,
    color: "#34d399",
    svg: `<svg viewBox="0 0 48 48" class="w-7 h-7"><circle cx="24" cy="24" r="18" fill="url(#g-green)" fill-opacity="0.22" stroke="#86efac" stroke-width="1.8"/><path d="M13 18 C18 18 22 29 29 29 H34 M30 25 L35 29 L30 33" fill="none" stroke="#86efac" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 29 C18 29 22 18 29 18 H34 M30 14 L35 18 L30 22" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  },
  bomb: {
    key: "bomb",
    name: "Pelangi",
    fullName: "Bom Pelangi",
    desc: "Pilih 1 permata untuk meledakkan semua warna yang sama.",
    price: 60,
    color: "#e879f9",
    svg: `<svg viewBox="0 0 48 48" class="w-7 h-7"><circle cx="24" cy="24" r="17" fill="url(#g-bomb)" stroke="#ffffff" stroke-width="2"/><circle cx="24" cy="12" r="2.8" fill="#fb7185"/><circle cx="34" cy="18" r="2.8" fill="#facc15"/><circle cx="34" cy="30" r="2.8" fill="#4ade80"/><circle cx="24" cy="36" r="2.8" fill="#38bdf8"/><circle cx="14" cy="30" r="2.8" fill="#c084fc"/><circle cx="14" cy="18" r="2.8" fill="#fb923c"/><circle cx="24" cy="24" r="4.5" fill="#ffffff"/></svg>`
  }
};

const DAILY_REWARDS = [
  { day: 1, coins: 100, booster: "hammer", qty: 1, title: "100 Koin + 1 Palu" },
  { day: 2, coins: 120, booster: "shuffle", qty: 1, title: "120 Koin + 1 Acak" },
  { day: 3, coins: 150, booster: "glove", qty: 1, title: "150 Koin + 1 Tukar" },
  { day: 4, coins: 180, booster: "hammer", qty: 2, title: "180 Koin + 2 Palu" },
  { day: 5, coins: 220, booster: "bomb", qty: 1, title: "220 Koin + 1 Pelangi" },
  { day: 6, coins: 260, booster: "glove", qty: 2, title: "260 Koin + 2 Tukar" },
  { day: 7, coins: 500, allBoosters: 2, title: "500 Koin + Semua ×2" }
];

let playerState = {
  username: null,
  passwordHash: null,
  unlockedLevel: 1,
  highScore: 0,
  levelScores: {},
  levelStars: {},
  hintEnabled: true,
  soundEnabled: true,
  coins: 250,
  lives: MAX_LIVES,
  lastLifeTs: Date.now(),
  boosters: {
    hammer: 3,
    glove: 2,
    shuffle: 3,
    bomb: 2
  },
  dailyReward: {
    lastClaimDate: null,
    streak: 0
  },
  claimedStarChests: 0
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
let initialObstacles = { ice: 0, jelly: 0, box: 0, stone: 0 };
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
let activeBooster = null;
let boosterSwapFirst = null;
let lifeLossCharged = false;
let clutchAssistUsed = false;

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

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
        <g>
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
    // Es / Es Kristal: Blok Es Salju Penuh Petak + Kepingan Salju
    const thickFrame =
      hp >= 2
        ? `<rect x="2" y="2" width="60" height="60" rx="9" fill="none" stroke="#e0f2fe" stroke-width="3.2"/><path d="M2 2 L14 14 M62 2 L50 14 M2 62 L14 50 M62 62 L50 50" stroke="#bae6fd" stroke-width="2.4" stroke-linecap="round"/>`
        : "";
    const cracks =
      hp === 1
        ? `<path d="M10 18 L24 31 L18 45 L30 58 M52 20 L38 35 L49 52" stroke="#ffffff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
        : "";
    return `
      <svg viewBox="0 0 64 64" aria-label="Es">
        <rect x="2" y="2" width="60" height="60" rx="9" fill="url(#g-ice)" fill-opacity="${hp >= 2 ? 0.96 : 0.82}" stroke="#7dd3fc" stroke-width="2.2"/>
        <path d="M3 16 Q13 23 22 15 Q32 22 42 14 Q52 21 61 15 L61 6 Q61 3 58 3 L6 3 Q3 3 3 6 Z" fill="#f0f9ff" fill-opacity="0.92"/>
        <g stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity="0.9">
          <line x1="32" y1="22" x2="32" y2="50"/>
          <line x1="20" y1="29" x2="44" y2="43"/>
          <line x1="44" y1="29" x2="20" y2="43"/>
          <circle cx="32" cy="36" r="4.5" fill="#bae6fd" stroke="#ffffff" stroke-width="1.8"/>
        </g>
        ${thickFrame}
        ${cracks}
      </svg>
    `;
  }
  if (type === -3) {
    // Madu / Sarang Madu: Blok Madu Meleleh + Sarang Lebah Penuh Petak
    const waxCrust =
      hp >= 2
        ? `<rect x="2" y="2" width="60" height="60" rx="9" fill="none" stroke="#78350f" stroke-width="3.2"/><rect x="4.5" y="4.5" width="55" height="55" rx="7" fill="none" stroke="#fef08a" stroke-width="1.6"/>`
        : "";
    return `
      <svg viewBox="0 0 64 64" aria-label="Madu">
        <rect x="2" y="2" width="60" height="60" rx="9" fill="url(#g-honey)" fill-opacity="${hp >= 2 ? 0.96 : 0.86}" stroke="#fbbf24" stroke-width="2.2"/>
        <g fill="#78350f" fill-opacity="0.28" stroke="#fef08a" stroke-width="1.6" stroke-linejoin="round">
          <polygon points="22,26 29,30 29,38 22,42 15,38 15,30"/>
          <polygon points="42,26 49,30 49,38 42,42 35,38 35,30"/>
          <polygon points="32,39 39,43 39,51 32,55 25,51 25,43"/>
        </g>
        <path d="M3 16 C8 28 15 28 19 18 C23 11 27 29 33 29 C39 29 42 13 47 21 C51 28 57 25 61 16 L61 6 Q61 3 58 3 L6 3 Q3 3 3 6 Z" fill="#fef08a" fill-opacity="0.94"/>
        <circle cx="15" cy="12" r="2.2" fill="#ffffff" fill-opacity="0.7"/>
        <circle cx="38" cy="11" r="2.5" fill="#ffffff" fill-opacity="0.6"/>
        ${waxCrust}
      </svg>
    `;
  }
  if (type === -4) {
    // Peti Kayu: Peti Kayu Kasar dengan Bingkai Besi & Paku
    const crack =
      hp === 1
        ? `<path d="M12 16 L33 32 L22 46 L52 54" stroke="#fef3c7" stroke-width="2.8" fill="none" stroke-linecap="round"/>`
        : "";
    return `
      <svg viewBox="0 0 64 64" aria-label="Peti Kayu">
        <rect x="2" y="2" width="60" height="60" rx="6" fill="url(#g-wood)" stroke="#451a03" stroke-width="2.4"/>
        <line x1="4" y1="22" x2="60" y2="22" stroke="#451a03" stroke-width="2"/>
        <line x1="4" y1="42" x2="60" y2="42" stroke="#451a03" stroke-width="2"/>
        <rect x="9" y="9" width="46" height="46" rx="3" fill="none" stroke="#78350f" stroke-width="4.5"/>
        <line x1="11" y1="11" x2="53" y2="53" stroke="#92400e" stroke-width="6.5" stroke-linecap="round"/>
        <line x1="53" y1="11" x2="11" y2="53" stroke="#b45309" stroke-width="5.5" stroke-linecap="round"/>
        <rect x="2" y="2" width="11" height="11" rx="2" fill="#475569" stroke="#cbd5e1" stroke-width="1.2"/>
        <rect x="51" y="2" width="11" height="11" rx="2" fill="#475569" stroke="#cbd5e1" stroke-width="1.2"/>
        <rect x="2" y="51" width="11" height="11" rx="2" fill="#475569" stroke="#cbd5e1" stroke-width="1.2"/>
        <rect x="51" y="51" width="11" height="11" rx="2" fill="#475569" stroke="#cbd5e1" stroke-width="1.2"/>
        <circle cx="7.5" cy="7.5" r="1.6" fill="#e2e8f0"/><circle cx="56.5" cy="7.5" r="1.6" fill="#e2e8f0"/>
        <circle cx="7.5" cy="56.5" r="1.6" fill="#e2e8f0"/><circle cx="56.5" cy="56.5" r="1.6" fill="#e2e8f0"/>
        ${crack}
      </svg>
    `;
  }
  // -5: Batu Obsidian: Dinding Batu Pahat Berat dengan Sabuk Besi
  const fracture =
    hp <= 2
      ? `<path d="M12 12 L31 30 L20 48 M50 14 L31 30 L52 50" stroke="#f59e0b" stroke-width="${hp === 1 ? 3 : 2}" fill="none" stroke-linecap="round"/>`
      : "";
  const extraCrack =
    hp === 1
      ? `<path d="M8 34 L31 30 L34 58" stroke="#fef08a" stroke-width="2.6" fill="none" stroke-linecap="round"/>`
      : "";
  return `
    <svg viewBox="0 0 64 64" aria-label="Batu Obsidian">
      <polygon points="8,2 56,2 62,8 62,56 56,62 8,62 2,56 2,8" fill="url(#g-stone)" stroke="#334155" stroke-width="2.6" stroke-linejoin="round"/>
      <polygon points="14,10 50,10 54,16 54,48 50,54 14,54 10,48 10,16" fill="#1e293b" fill-opacity="0.55" stroke="#64748b" stroke-width="1.6"/>
      <rect x="2" y="27" width="60" height="10" fill="#334155" fill-opacity="0.85" stroke="#94a3b8" stroke-width="1.2"/>
      <circle cx="9" cy="32" r="2.2" fill="#cbd5e1"/><circle cx="55" cy="32" r="2.2" fill="#cbd5e1"/>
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
// EFEK VISUAL CANVAS TUNGGAL + LAYOUT CACHE (60FPS TANPA REFLOW)
// ==========================================
let cachedBoardRect = null;
let cachedMissionTargetPoint = null;
let lastMissionRenderKey = "";
let activeCollectFlyCount = 0;

let fxCanvasEl = null;
let fxCtx = null;
let fxCssW = 0;
let fxCssH = 0;
let fxDpr = 1;
let fxRafId = null;

const fxParticles = [];
const fxRings = [];
const fxBeams = [];
const fxZaps = [];
const fxRockets = [];
const fxFloats = [];
const fxConfetti = [];

function invalidateLayoutCache() {
  cachedBoardRect = null;
  cachedMissionTargetPoint = null;
}

function getBoardRectCached() {
  if (cachedBoardRect && cachedBoardRect.width > 0) {
    return cachedBoardRect;
  }
  const boardEl = document.getElementById("board");
  if (!boardEl) return null;
  const rect = boardEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  cachedBoardRect = {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    cellW: rect.width / BOARD_SIZE,
    cellH: rect.height / BOARD_SIZE
  };
  return cachedBoardRect;
}

function getMissionTargetPointCached() {
  if (cachedMissionTargetPoint) return cachedMissionTargetPoint;
  const targetBox = document.getElementById("missionTargetsList");
  if (!targetBox) return null;
  const targetRect = targetBox.getBoundingClientRect();
  if (targetRect.width <= 0) return null;
  cachedMissionTargetPoint = {
    x: targetRect.left + Math.min(24, targetRect.width * 0.25),
    y: targetRect.top + targetRect.height * 0.5
  };
  return cachedMissionTargetPoint;
}

function ensureFxCanvas() {
  if (!fxCanvasEl) {
    fxCanvasEl = document.getElementById("fxCanvas");
    if (fxCanvasEl) fxCtx = fxCanvasEl.getContext("2d");
  }
  if (fxCanvasEl && (fxCssW <= 0 || fxCssH <= 0)) {
    resizeFxCanvas();
  }
  return fxCtx;
}

function resizeFxCanvas() {
  if (!fxCanvasEl) fxCanvasEl = document.getElementById("fxCanvas");
  if (!fxCanvasEl) return;
  if (!fxCtx) fxCtx = fxCanvasEl.getContext("2d");
  if (!fxCtx) return;

  const w = Math.max(1, window.innerWidth || 360);
  const h = Math.max(1, window.innerHeight || 640);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

  if (w !== fxCssW || h !== fxCssH || dpr !== fxDpr) {
    fxCssW = w;
    fxCssH = h;
    fxDpr = dpr;
    fxCanvasEl.width = Math.round(w * dpr);
    fxCanvasEl.height = Math.round(h * dpr);
    fxCanvasEl.style.width = `${w}px`;
    fxCanvasEl.style.height = `${h}px`;
  }
}

function startFxLoop() {
  if (fxRafId !== null) return;
  if (!ensureFxCanvas()) return;
  fxRafId = requestAnimationFrame(tickFxCanvas);
}

function tickFxCanvas(now) {
  fxRafId = null;
  const ctx = ensureFxCanvas();
  if (!ctx) return;

  ctx.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);
  ctx.clearRect(0, 0, fxCssW, fxCssH);

  // 1. Beam (Laser Baris/Kolom)
  for (let i = fxBeams.length - 1; i >= 0; i--) {
    const b = fxBeams[i];
    const t = (now - b.t0) / b.dur;
    if (t >= 1) {
      fxBeams.splice(i, 1);
      continue;
    }
    const alpha = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65;
    const thickScale = t < 0.4 ? 0.8 + t * 0.85 : Math.max(0.25, 1.14 - (t - 0.4) * 1.4);
    const lenScale = t < 0.4 ? 0.2 + t * 2.0 : 1.04;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    if (b.isHorizontal) {
      const w = b.w * lenScale;
      const h = b.h * thickScale;
      const x = b.cx - w * 0.5;
      const y = b.cy - h * 0.5;
      ctx.fillStyle = "rgba(56, 189, 248, 0.38)";
      ctx.fillRect(x, y - 3, w, h + 6);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y + h * 0.22, w, h * 0.56);
    } else {
      const w = b.w * thickScale;
      const h = b.h * lenScale;
      const x = b.cx - w * 0.5;
      const y = b.cy - h * 0.5;
      ctx.fillStyle = "rgba(251, 113, 133, 0.38)";
      ctx.fillRect(x - 3, y, w + 6, h);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + w * 0.22, y, w * 0.56, h);
    }
    ctx.restore();
  }

  // 2. Color Zap Beams
  for (let i = fxZaps.length - 1; i >= 0; i--) {
    const z = fxZaps[i];
    const t = (now - z.t0) / z.dur;
    if (t >= 1) {
      fxZaps.splice(i, 1);
      continue;
    }
    const prog = Math.min(1, t / 0.45);
    const alpha = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;
    const ex = z.x1 + (z.x2 - z.x1) * prog;
    const ey = z.y1 + (z.y2 - z.y1) * prog;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.lineCap = "round";
    ctx.strokeStyle = z.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(z.x1, z.y1);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(z.x1, z.y1);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Shockwave Rings
  for (let i = fxRings.length - 1; i >= 0; i--) {
    const ring = fxRings[i];
    const t = (now - ring.t0) / ring.dur;
    if (t >= 1) {
      fxRings.splice(i, 1);
      continue;
    }
    const ease = 1 - Math.pow(1 - t, 3);
    const radius = ring.r0 + (ring.r1 - ring.r0) * ease;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 0.92 * (1 - t));
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = Math.max(1.2, 3.2 * (1 - t * 0.6));
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Particles
  for (let i = fxParticles.length - 1; i >= 0; i--) {
    const p = fxParticles[i];
    const t = (now - p.t0) / p.dur;
    if (t >= 1) {
      fxParticles.splice(i, 1);
      continue;
    }
    const ease = 1 - Math.pow(1 - t, 3);
    const x = p.x + p.vx * ease;
    const y = p.y + p.vy * ease;
    const rad = Math.max(0.5, p.size * (1 - t * 0.85));
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Flying Rockets
  for (let i = fxRockets.length - 1; i >= 0; i--) {
    const rk = fxRockets[i];
    const t = (now - rk.t0) / rk.dur;
    if (t >= 1) {
      fxRockets.splice(i, 1);
      spawnShockwaveXY(rk.x2, rk.y2, "#34d399", rk.cellW * 1.45);
      continue;
    }
    const ease = 1 - Math.pow(1 - t, 2.4);
    const x = rk.x1 + (rk.x2 - rk.x1) * ease;
    const y = rk.y1 + (rk.y2 - rk.y1) * ease;
    const sc = t < 0.8 ? 1 + t * 0.28 : 1.22 - (t - 0.8) * 2.5;
    const alpha = t < 0.82 ? 1 : Math.max(0, 1 - (t - 0.82) / 0.18);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rk.angleRad);
    ctx.scale(sc, sc);
    // Trail flame
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.moveTo(-14, -4);
    ctx.lineTo(-24, 0);
    ctx.lineTo(-14, 4);
    ctx.closePath();
    ctx.fill();
    // Rocket body
    ctx.fillStyle = "#34d399";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 6. Floating Score / Status Labels
  for (let i = fxFloats.length - 1; i >= 0; i--) {
    const fl = fxFloats[i];
    const t = (now - fl.t0) / fl.dur;
    if (t >= 1) {
      fxFloats.splice(i, 1);
      continue;
    }
    const ease = 1 - Math.pow(1 - t, 3);
    const y = fl.y - 44 * ease;
    const sc = t < 0.3 ? 0.8 + (t / 0.3) * 0.35 : 1.15 - (t - 0.3) * 0.2;
    const alpha = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(fl.x, y);
    ctx.scale(sc, sc);
    ctx.font = '800 14px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(9, 9, 11, 0.9)";
    ctx.strokeText(fl.text, 0, 0);
    ctx.fillStyle = "#fde047";
    ctx.fillText(fl.text, 0, 0);
    ctx.restore();
  }

  // 7. Confetti
  for (let i = fxConfetti.length - 1; i >= 0; i--) {
    const cf = fxConfetti[i];
    const t = (now - cf.t0) / cf.dur;
    if (t >= 1) {
      fxConfetti.splice(i, 1);
      continue;
    }
    const x = cf.x + cf.vx * t;
    const y = cf.y + cf.vy * t + 180 * t * t;
    const rot = cf.rot0 + cf.vr * t;
    const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = cf.color;
    ctx.fillRect(-4.5, -6.5, 9, 13);
    ctx.restore();
  }

  if (
    fxParticles.length > 0 ||
    fxRings.length > 0 ||
    fxBeams.length > 0 ||
    fxZaps.length > 0 ||
    fxRockets.length > 0 ||
    fxFloats.length > 0 ||
    fxConfetti.length > 0
  ) {
    fxRafId = requestAnimationFrame(tickFxCanvas);
  }
}

function getCellCenter(r, c) {
  const rect = getBoardRectCached();
  if (!rect) return null;
  return {
    x: rect.left + (c + 0.5) * rect.cellW,
    y: rect.top + (r + 0.5) * rect.cellH,
    cellW: rect.cellW,
    cellH: rect.cellH
  };
}

function spawnShockwaveXY(x, y, colorHex = "#facc15", baseSize = 56) {
  if (prefersReducedMotion()) return;
  if (fxRings.length >= 24) fxRings.shift();
  fxRings.push({
    x,
    y,
    r0: baseSize * 0.14,
    r1: baseSize * 1.15,
    color: colorHex,
    t0: performance.now(),
    dur: 340
  });
  startFxLoop();
}

function spawnParticles(r, c, colorHex, labelText = null, count = 6) {
  const pos = getCellCenter(r, c);
  if (!pos) return;
  const now = performance.now();

  if (!prefersReducedMotion()) {
    const actualCount = Math.min(count, 6);
    for (let i = 0; i < actualCount; i++) {
      if (fxParticles.length >= 140) fxParticles.shift();
      const angle = (Math.PI * 2 * i) / actualCount + Math.random() * 0.45;
      const dist = 20 + Math.random() * 32;
      fxParticles.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(angle) * dist,
        vy: Math.sin(angle) * dist,
        size: 2.8 + Math.random() * 2.8,
        color: colorHex,
        t0: now,
        dur: 420
      });
    }
  }

  if (labelText) {
    if (fxFloats.length >= 16) fxFloats.shift();
    fxFloats.push({
      x: pos.x,
      y: pos.y - 6,
      text: labelText,
      t0: now,
      dur: 680
    });
  }

  if (fxParticles.length > 0 || fxFloats.length > 0) {
    startFxLoop();
  }
}

function spawnShockwave(r, c, colorHex = "#facc15", sizeMult = 1.4) {
  if (prefersReducedMotion()) return;
  const pos = getCellCenter(r, c);
  if (!pos) return;
  spawnShockwaveXY(pos.x, pos.y, colorHex, pos.cellW * sizeMult);
}

function spawnBeam(isHorizontal, index) {
  if (prefersReducedMotion()) return;
  const rect = getBoardRectCached();
  if (!rect) return;
  if (fxBeams.length >= 18) fxBeams.shift();

  if (isHorizontal) {
    fxBeams.push({
      isHorizontal: true,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + (index + 0.5) * rect.cellH,
      w: rect.width,
      h: rect.cellH * 0.55,
      t0: performance.now(),
      dur: 280
    });
  } else {
    fxBeams.push({
      isHorizontal: false,
      cx: rect.left + (index + 0.5) * rect.cellW,
      cy: rect.top + rect.height * 0.5,
      w: rect.cellW * 0.55,
      h: rect.height,
      t0: performance.now(),
      dur: 280
    });
  }
  startFxLoop();
}

function spawnColorZapBeam(fromR, fromC, toR, toC, colorHex = "#ec4899") {
  if (prefersReducedMotion()) return;
  const start = getCellCenter(fromR, fromC);
  const end = getCellCenter(toR, toC);
  if (!start || !end) return;
  if (Math.hypot(end.x - start.x, end.y - start.y) < 4) return;
  if (fxZaps.length >= 32) fxZaps.shift();
  fxZaps.push({
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    color: colorHex,
    t0: performance.now(),
    dur: 290
  });
  startFxLoop();
}

function flyRocketToTarget(fromR, fromC, toR, toC) {
  const start = getCellCenter(fromR, fromC);
  const end = getCellCenter(toR, toC);
  if (!start || !end) return;

  if (prefersReducedMotion()) {
    spawnShockwave(toR, toC, "#34d399", 1.45);
    return;
  }

  if (fxRockets.length >= 12) fxRockets.shift();
  fxRockets.push({
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    angleRad: Math.atan2(end.y - start.y, end.x - start.x),
    cellW: start.cellW,
    t0: performance.now(),
    dur: 290
  });
  startFxLoop();
}

function flyCollectToHud(r, c, svgMarkup) {
  if (prefersReducedMotion() || activeCollectFlyCount >= 5) return;
  const start = getCellCenter(r, c);
  const targetPoint = getMissionTargetPointCached();
  const targetBox = document.getElementById("missionTargetsList");
  if (!start || !targetPoint || !targetBox) return;

  const dx = targetPoint.x - start.x;
  const dy = targetPoint.y - start.y;
  const item = document.createElement("div");
  item.className = "flying-collect";
  item.innerHTML = svgMarkup;
  item.style.left = `${start.x - 14}px`;
  item.style.top = `${start.y - 14}px`;

  if (!item.animate) return;
  activeCollectFlyCount++;
  document.body.appendChild(item);

  const anim = item.animate(
    [
      { transform: "translate3d(0, 0, 0) scale3d(1, 1, 1)", opacity: 1 },
      { transform: `translate3d(${dx * 0.5}px, ${dy * 0.5 - 14}px, 0) scale3d(1.08, 1.08, 1)`, opacity: 1, offset: 0.45 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale3d(0.65, 0.65, 1)`, opacity: 0.15 }
    ],
    { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
  );
  anim.onfinish = () => {
    activeCollectFlyCount = Math.max(0, activeCollectFlyCount - 1);
    item.remove();
    if (targetBox.animate && !targetBox._hudPopRunning) {
      targetBox._hudPopRunning = true;
      const pop = targetBox.animate(
        [
          { transform: "scale3d(1, 1, 1)" },
          { transform: "scale3d(1.14, 1.14, 1)", offset: 0.45 },
          { transform: "scale3d(1, 1, 1)" }
        ],
        { duration: 200, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
      );
      pop.onfinish = () => {
        targetBox._hudPopRunning = false;
      };
    }
  };
}

function spawnConfetti() {
  if (prefersReducedMotion()) return;
  const colors = ["#f43f5e", "#facc15", "#34d399", "#38bdf8", "#a855f7", "#fb923c"];
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight * 0.35;
  const now = performance.now();

  for (let i = 0; i < 32; i++) {
    if (fxConfetti.length >= 40) fxConfetti.shift();
    const angle = Math.random() * Math.PI * 2;
    const speed = 110 + Math.random() * 210;
    fxConfetti.push({
      x: cx + (Math.random() - 0.5) * 70,
      y: cy + (Math.random() - 0.5) * 36,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed + 60,
      rot0: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 10,
      color: colors[i % colors.length],
      t0: now,
      dur: 1200 + Math.random() * 650
    });
  }
  startFxLoop();
}

// ==========================================
// PENYIMPANAN LOKAL (CACHE) & CLOUD SYNC
// ==========================================
function backfillLevelStarsFromScores() {
  Object.entries(playerState.levelScores || {}).forEach(([lvlStr, sc]) => {
    const lNum = Number(lvlStr);
    const scoreNum = Number(sc) || 0;
    if (lNum > 0 && scoreNum > 0) {
      const calc = calculateStars(scoreNum, lNum, getLevelConfig(lNum));
      playerState.levelStars[lNum] = Math.max(Number(playerState.levelStars?.[lNum]) || 0, calc);
    }
  });
}

function mergeCloudLevelScores(cloudScores = {}, localScores = {}) {
  const merged = { ...(cloudScores || {}) };
  Object.entries(localScores || {}).forEach(([k, v]) => {
    merged[k] = Math.max(Number(merged[k]) || 0, Number(v) || 0);
  });
  return merged;
}

function applyCloudUserSnapshot(cloudUser) {
  if (!cloudUser) return;
  const cloudLevel = Number(cloudUser.level) || 1;
  const cloudHigh = Number(cloudUser.high_score) || 0;

  playerState.unlockedLevel = Math.max(playerState.unlockedLevel || 1, cloudLevel);
  playerState.highScore = Math.max(playerState.highScore || 0, cloudHigh);
  playerState.levelScores = mergeCloudLevelScores(cloudUser.level_scores, playerState.levelScores);
  if (typeof cloudUser.hint_enabled === "boolean") {
    playerState.hintEnabled = cloudUser.hint_enabled;
  }
  if (typeof cloudUser.coins === "number" && !Number.isNaN(cloudUser.coins)) {
    playerState.coins = cloudUser.coins;
  }
  if (typeof cloudUser.lives === "number" && !Number.isNaN(cloudUser.lives)) {
    playerState.lives = Math.max(0, Math.min(MAX_LIVES, cloudUser.lives));
  }
  if (typeof cloudUser.last_life_ts === "number" && !Number.isNaN(cloudUser.last_life_ts)) {
    playerState.lastLifeTs = cloudUser.last_life_ts;
  }
  if (cloudUser.boosters && typeof cloudUser.boosters === "object") {
    playerState.boosters = {
      hammer: Number(cloudUser.boosters.hammer ?? playerState.boosters.hammer ?? 3),
      glove: Number(cloudUser.boosters.glove ?? playerState.boosters.glove ?? 2),
      shuffle: Number(cloudUser.boosters.shuffle ?? playerState.boosters.shuffle ?? 3),
      bomb: Number(cloudUser.boosters.bomb ?? playerState.boosters.bomb ?? 2)
    };
  }
  if (cloudUser.daily_reward && typeof cloudUser.daily_reward === "object") {
    playerState.dailyReward = cloudUser.daily_reward;
  }
  if (typeof cloudUser.claimed_star_chests === "number" && !Number.isNaN(cloudUser.claimed_star_chests)) {
    playerState.claimedStarChests = Math.max(playerState.claimedStarChests || 0, cloudUser.claimed_star_chests);
  }
  if (cloudUser.level_stars && typeof cloudUser.level_stars === "object") {
    Object.entries(cloudUser.level_stars).forEach(([k, v]) => {
      playerState.levelStars[k] = Math.max(Number(playerState.levelStars?.[k]) || 0, Number(v) || 0);
    });
  }
  backfillLevelStarsFromScores();
  syncLivesRegen();
}

function loadLocalState() {
  const saved = localStorage.getItem("mygame_save_v1");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      playerState = { ...playerState, ...parsed };
      if (!parsed.boosters || typeof parsed.boosters !== "object") {
        playerState.boosters = { hammer: 3, glove: 2, shuffle: 3, bomb: 2 };
      } else {
        playerState.boosters = {
          hammer: Number(parsed.boosters.hammer ?? 3),
          glove: Number(parsed.boosters.glove ?? 2),
          shuffle: Number(parsed.boosters.shuffle ?? 3),
          bomb: Number(parsed.boosters.bomb ?? 2)
        };
      }
      if (!parsed.dailyReward || typeof parsed.dailyReward !== "object") {
        playerState.dailyReward = { lastClaimDate: null, streak: 0 };
      }
      if (!parsed.levelStars || typeof parsed.levelStars !== "object") {
        playerState.levelStars = {};
      }
    } catch (e) {}
  }
  if (typeof playerState.soundEnabled !== "boolean") playerState.soundEnabled = true;
  if (typeof playerState.hintEnabled !== "boolean") playerState.hintEnabled = true;
  if (typeof playerState.coins !== "number" || Number.isNaN(playerState.coins)) playerState.coins = 250;
  if (typeof playerState.lives !== "number" || Number.isNaN(playerState.lives)) playerState.lives = MAX_LIVES;
  if (typeof playerState.lastLifeTs !== "number") playerState.lastLifeTs = Date.now();
  if (typeof playerState.claimedStarChests !== "number") playerState.claimedStarChests = 0;

  backfillLevelStarsFromScores();
  syncLivesRegen();
  currentLevel = playerState.unlockedLevel || 1;
  updateHeaderUI();
  updateBoosterUI();
  updateHintButtonUI();
  updateSoundButtonUI();
  pullFromCloudOnBoot();
}

let lastCloudPullAt = 0;
const CLOUD_PULL_VISIBILITY_COOLDOWN_MS = 3 * 60 * 1000;

async function pullFromCloudOnBoot(force = false) {
  if (!playerState.username || !playerState.passwordHash || GAS_URL.includes("MASUKKAN_URL")) return;
  const now = Date.now();
  if (!force && now - lastCloudPullAt < CLOUD_PULL_VISIBILITY_COOLDOWN_MS) return;
  lastCloudPullAt = now;

  const statusEl = document.getElementById("syncStatus");
  if (statusEl) {
    statusEl.textContent = "Menyinkronkan progres...";
    statusEl.className = "text-xs text-amber-400 mt-1";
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
        local_level_scores: playerState.levelScores,
        coins: playerState.coins,
        lives: playerState.lives,
        last_life_ts: playerState.lastLifeTs,
        boosters: playerState.boosters,
        daily_reward: playerState.dailyReward,
        claimed_star_chests: playerState.claimedStarChests,
        level_stars: playerState.levelStars
      })
    });
    const data = await res.json();

    if (data.status === "success" && data.user) {
      const prevUnlocked = playerState.unlockedLevel;
      applyCloudUserSnapshot(data.user);

      saveLocalState();
      updateHeaderUI();
      updateBoosterUI();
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
    pullFromCloudOnBoot(false);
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
    totalObstaclesStart,
    initialObstacles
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

function finalizePendingBoardStateSync() {
  if (!Array.isArray(board) || board.length !== BOARD_SIZE) return;
  const candyCount = Math.max(3, levelConfig?.candyTypes || 5);
  let maxUid = nextTileUid - 1;

  for (let r = 0; r < BOARD_SIZE; r++) {
    if (!Array.isArray(board[r])) board[r] = Array(BOARD_SIZE).fill(null);
    for (let c = 0; c < BOARD_SIZE; c++) {
      let cell = board[r][c];
      if (!cell || typeof cell !== "object") {
        board[r][c] = { type: null, special: null, uid: null, hp: 0, ice: false, jelly: false };
        continue;
      }
      if (cell.type === -1) {
        cell.ice = false;
        cell.jelly = false;
        cell.destroying = false;
        continue;
      }
      if (cell.destroying || cell.type === null || cell.type === undefined) {
        cell.destroying = false;
        cell.type = null;
        cell.special = null;
        cell.uid = null;
        cell.hp = 0;
        cell.ice = false;
        cell.jelly = false;
        continue;
      }
      if (cell.special === "wrapped_armed") {
        cell.special = "wrapped";
      }
      cell.justHit = false;
      cell.spawnSpecial = false;
      cell.spawnRow = null;
      if (isObstacleType(cell.type)) {
        cell.special = null;
        if (!cell.hp || cell.hp < 1) cell.hp = 1;
        cell.ice = cell.type === -2;
        cell.jelly = cell.type === -3;
      } else {
        cell.ice = false;
        cell.jelly = false;
      }
      if (typeof cell.uid === "number" && cell.uid > maxUid) {
        maxUid = cell.uid;
      }
    }
  }

  nextTileUid = Math.max(nextTileUid, maxUid + 1);

  const seenUids = new Set();
  for (let c = 0; c < BOARD_SIZE; c++) {
    const validCells = [];
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      const cell = board[r][c];
      if (cell && cell.type !== -1 && cell.type !== null) {
        let uid = cell.uid;
        if (!uid || seenUids.has(uid)) uid = allocUid();
        seenUids.add(uid);
        validCells.push({
          uid,
          type: cell.type,
          hp: cell.hp || 0,
          maxHp: cell.maxHp || 0,
          special: cell.special || null,
          ice: cell.type === -2,
          jelly: cell.type === -3
        });
      }
    }

    let idx = 0;
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      if (board[r][c]?.type === -1) continue;
      if (idx < validCells.length) {
        const v = validCells[idx++];
        board[r][c] = {
          uid: v.uid,
          type: v.type,
          hp: v.hp,
          maxHp: v.maxHp,
          special: v.special,
          ice: v.ice,
          jelly: v.jelly,
          spawnSpecial: false,
          spawnRow: null,
          destroying: false,
          justHit: false
        };
      } else {
        const uid = allocUid();
        seenUids.add(uid);
        board[r][c] = {
          uid,
          type: Math.floor(Math.random() * candyCount),
          special: null,
          ice: false,
          jelly: false,
          hp: 0,
          maxHp: 0,
          spawnSpecial: false,
          spawnRow: null,
          destroying: false,
          justHit: false
        };
      }
    }
  }

  syncObstacleCountsFromBoard();
}

function resumeOrStartLevel() {
  const savedSession = localStorage.getItem("mygame_active_board_v1");
  if (savedSession) {
    try {
      const s = JSON.parse(savedSession);
      if (s && s.board && s.board.length === BOARD_SIZE && s.moves > 0 && (Number(s.currentLevel) || 1) >= (playerState.unlockedLevel || 1)) {
        activeRunId++;
        currentLevel = s.currentLevel;
        levelConfig = getLevelConfig(currentLevel);
        board = s.board;
        score = s.score || 0;
        displayedScore = score;
        moves = s.moves;
        collectedCount = s.collectedCount || 0;

        finalizePendingBoardStateSync();

        initialObstacles = s.initialObstacles && typeof s.initialObstacles === "object"
          ? {
              ice: Math.max(iceRemaining, Number(s.initialObstacles.ice) || 0),
              jelly: Math.max(jellyRemaining, Number(s.initialObstacles.jelly) || 0),
              box: Math.max(boxRemaining, Number(s.initialObstacles.box) || 0),
              stone: Math.max(stoneRemaining, Number(s.initialObstacles.stone) || 0)
            }
          : {
              ice: Math.max(iceRemaining, Number(s.iceRemaining) || 0),
              jelly: Math.max(jellyRemaining, Number(s.jellyRemaining) || 0),
              box: Math.max(boxRemaining, Number(s.boxRemaining) || 0),
              stone: Math.max(stoneRemaining, Number(s.stoneRemaining) || 0)
            };
        totalObstaclesStart = s.totalObstaclesStart || countTotalObstaclesRemaining();
        selectedTile = null;
        hintPair = null;
        isAnimating = false;
        activeBooster = null;
        boosterSwapFirst = null;
        lifeLossCharged = false;
        clutchAssistUsed = false;

        document.getElementById("resultModal").classList.add("hidden");
        document.getElementById("resultModal").classList.remove("flex");
        document.getElementById("headerLevel").textContent = currentLevel;
        document.getElementById("missionLvlNum").textContent = currentLevel;

        resetSpriteStage();
        lastMissionRenderKey = "";
        invalidateLayoutCache();
        updateMissionUI(true);
        updateBoosterUI();
        resizeBoardToFit();
        renderBoardSockets();
        renderHoleLogos();
        syncBoardDOM({ instant: true });
        if (countSwappableCells() < 8 || !findValidMove()) {
          if (countSwappableCells() >= 6) {
            shuffleBoard(false);
          }
          if (countSwappableCells() < 8 || !findValidMove()) {
            rescueWithExplosiveItems({ showToast: true });
          }
          syncBoardDOM({ instant: true });
        }
        saveBoardSession();
        scheduleHint();
        return;
      }
    } catch (e) {}
  }
  clearBoardSession();
  currentLevel = Math.max(currentLevel || 1, playerState.unlockedLevel || 1);
  startLevel(currentLevel);
}

let syncToCloudTimer = null;
let hasPendingCloudSync = false;
const SYNC_DEBOUNCE_MS = 1500;

function buildCloudSyncPayload() {
  return JSON.stringify({
    action: "sync",
    username: playerState.username,
    password_hash: playerState.passwordHash,
    level: playerState.unlockedLevel,
    high_score: playerState.highScore,
    level_scores: playerState.levelScores,
    hint_enabled: playerState.hintEnabled,
    coins: playerState.coins,
    lives: playerState.lives,
    last_life_ts: playerState.lastLifeTs,
    boosters: playerState.boosters,
    daily_reward: playerState.dailyReward,
    claimed_star_chests: playerState.claimedStarChests,
    level_stars: playerState.levelStars
  });
}

async function flushCloudSync(keepalive = false) {
  if (syncToCloudTimer) {
    clearTimeout(syncToCloudTimer);
    syncToCloudTimer = null;
  }
  hasPendingCloudSync = false;
  if (!playerState.username || !playerState.passwordHash || GAS_URL.includes("MASUKKAN_URL")) return;

  const statusEl = document.getElementById("syncStatus");
  if (statusEl && !keepalive) {
    statusEl.textContent = "Menyimpan progres...";
    statusEl.className = "text-xs text-amber-400 mt-1";
  }

  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: buildCloudSyncPayload(),
      keepalive
    });
    const data = await res.json();
    if (data.status === "success" && statusEl) {
      statusEl.textContent = `Halo, @${playerState.username}`;
      statusEl.className = "text-xs text-emerald-400 mt-1 font-semibold";
    }
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Halo, @${playerState.username}`;
      statusEl.className = "text-xs text-slate-400 mt-1";
    }
  }
}

function syncToCloud(immediate = false) {
  saveLocalState();
  if (!playerState.username || !playerState.passwordHash || GAS_URL.includes("MASUKKAN_URL")) return;

  if (immediate) {
    flushCloudSync(false);
    return;
  }

  hasPendingCloudSync = true;
  if (syncToCloudTimer) clearTimeout(syncToCloudTimer);
  syncToCloudTimer = setTimeout(() => {
    flushCloudSync(false);
  }, SYNC_DEBOUNCE_MS);
}

window.addEventListener("pagehide", () => {
  const gameScreen = document.getElementById("gameScreen");
  if (gameScreen && !gameScreen.classList.contains("hidden") && Array.isArray(board) && board.length === BOARD_SIZE && moves > 0 && !isLevelObjectiveMet()) {
    finalizePendingBoardStateSync();
    saveBoardSession();
  }
  if (hasPendingCloudSync && playerState.username && playerState.passwordHash) {
    flushCloudSync(true);
  }
});

// ==========================================
// INISIALISASI PAPAN & LOGIKA MATCH-3
// ==========================================
function syncObstacleCountsFromBoard() {
  let ice = 0, jelly = 0, box = 0, stone = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r]?.[c];
      if (!cell || cell.destroying) continue;
      if (cell.type === -2) {
        if (!cell.hp || cell.hp < 1) cell.hp = 1;
        ice++;
      } else if (cell.type === -3) {
        if (!cell.hp || cell.hp < 1) cell.hp = 1;
        jelly++;
      } else if (cell.type === -4) {
        if (!cell.hp || cell.hp < 1) cell.hp = 1;
        box++;
      } else if (cell.type === -5) {
        if (!cell.hp || cell.hp < 1) cell.hp = 1;
        stone++;
      }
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
  const baseMoves = cfg.moves || 24;
  let missionBonus = 4;

  if (cfg.type === "ice" || cfg.type === "jelly" || cfg.type === "mixed") {
    const obsCount = (cfg.iceCount || 0) + (cfg.jellyCount || 0) + (cfg.boxCount || 0) + (cfg.stoneCount || 0);
    missionBonus += Math.ceil(obsCount * 0.45);
  } else if (cfg.type === "collect") {
    missionBonus += Math.ceil((cfg.targetCandyCount || 12) * 0.25);
  }

  const computed = baseMoves + missionBonus;
  return Math.max(22, Math.min(45, computed));
}

function getLevelScoreMultiplier(lvl = currentLevel) {
  return 1 + Math.max(0, lvl - 1) * 0.15;
}

function getTileClearPoints(special, combo, hasSpecialBlast, lvl = currentLevel) {
  const mult = getLevelScoreMultiplier(lvl);
  let base = hasSpecialBlast ? 60 : 35;
  if (special === "striped_h" || special === "striped_v") base = 220;
  else if (special === "fish") base = 240;
  else if (special === "wrapped") base = 180;
  else if (special === "wrapped_armed") base = 260;
  else if (special === "bomb") base = 500;
  return Math.round(base * combo * mult);
}

function getSpecialSpawnBonus(special, combo, lvl = currentLevel) {
  const mult = getLevelScoreMultiplier(lvl);
  let base = 0;
  if (special === "striped_h" || special === "striped_v") base = 120;
  else if (special === "fish") base = 150;
  else if (special === "wrapped") base = 200;
  else if (special === "bomb") base = 350;
  return Math.round(base * combo * mult);
}

function getSpecialComboBonus(basePoints, lvl = currentLevel) {
  return Math.round(basePoints * getLevelScoreMultiplier(lvl));
}

function getObstacleHitPoints(basePoints = 25, lvl = currentLevel) {
  return Math.round(basePoints * getLevelScoreMultiplier(lvl));
}

function getObstacleDestroyPoints(basePoints, lvl = currentLevel) {
  return Math.round(basePoints * getLevelScoreMultiplier(lvl));
}

function getMoveBonusPoints(lvl = currentLevel) {
  return Math.round((60 * getLevelScoreMultiplier(lvl)) / 5) * 5;
}

function getDefaultTargetScore(lvl) {
  return Math.round(((1000 + (lvl - 1) * 320) * (1 + Math.max(0, lvl - 1) * 0.08)) / 50) * 50;
}

function getStarThresholds(lvl, cfg) {
  const base = cfg?.targetScore || getDefaultTargetScore(lvl);
  return [
    Math.round(base * 0.55),
    Math.round(base * 0.95),
    Math.round(base * 1.35)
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
  initialObstacles = { ice: 0, jelly: 0, box: 0, stone: 0 };
  selectedTile = null;
  hintPair = null;
  isAnimating = false;
  activeBooster = null;
  boosterSwapFirst = null;
  lifeLossCharged = false;
  clutchAssistUsed = false;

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
      const naturalSp = rollNaturalSpecial(0.08);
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

  let iceToSpawn = (levelConfig.type === "ice" || levelConfig.type === "mixed") ? (levelConfig.iceCount || 5) : (levelConfig.iceCount || 0);
  let jellyToSpawn = (levelConfig.type === "jelly" || levelConfig.type === "mixed") ? (levelConfig.jellyCount || 6) : (levelConfig.jellyCount || 0);
  let boxToSpawn = levelConfig.boxCount || (lvl >= 6 && lvl % 4 === 2 ? 2 : 0);
  let stoneToSpawn = levelConfig.stoneCount || (lvl >= 15 && lvl % 5 === 0 ? 1 : 0);

  if (lvl >= 10 && lvl % 5 === 0) {
    levelConfig = { ...levelConfig, type: "mixed", name: `Tantangan Santai Lv.${lvl}` };
    iceToSpawn = Math.max(iceToSpawn, 3);
    jellyToSpawn = Math.max(jellyToSpawn, 3);
    boxToSpawn = Math.max(boxToSpawn, 2);
    stoneToSpawn = Math.max(stoneToSpawn, 1);
  }

  // Pastikan minimal 62% papan (min 32 petak) selalu permata aktif yang mudah dicocokkan
  const playableSlots = candidates.length;
  const minOpenCandies = Math.max(32, Math.ceil(playableSlots * 0.62));
  const maxTotalObstacles = Math.max(4, playableSlots - minOpenCandies);
  const totalObsRequested = iceToSpawn + jellyToSpawn + boxToSpawn + stoneToSpawn;

  if (totalObsRequested > maxTotalObstacles) {
    const ratio = maxTotalObstacles / totalObsRequested;
    const scaleKeepMin = (val) => (val > 0 ? Math.max(1, Math.floor(val * ratio)) : 0);
    iceToSpawn = scaleKeepMin(iceToSpawn);
    jellyToSpawn = scaleKeepMin(jellyToSpawn);
    boxToSpawn = scaleKeepMin(boxToSpawn);
    stoneToSpawn = scaleKeepMin(stoneToSpawn);

    let currentSum = iceToSpawn + jellyToSpawn + boxToSpawn + stoneToSpawn;
    while (currentSum > maxTotalObstacles) {
      if (jellyToSpawn >= iceToSpawn && jellyToSpawn > 1) jellyToSpawn--;
      else if (iceToSpawn > 1) iceToSpawn--;
      else if (boxToSpawn > 1) boxToSpawn--;
      else if (stoneToSpawn > 1) stoneToSpawn--;
      else if (stoneToSpawn > 0) stoneToSpawn--;
      else if (boxToSpawn > 0) boxToSpawn--;
      else break;
      currentSum = iceToSpawn + jellyToSpawn + boxToSpawn + stoneToSpawn;
    }
  }

  placeObstacles(-2, iceToSpawn, () => (lvl >= 12 && Math.random() < 0.25 ? 2 : 1));
  placeObstacles(-3, jellyToSpawn, () => (lvl >= 14 && Math.random() < 0.25 ? 2 : 1));
  placeObstacles(-4, boxToSpawn, () => (lvl >= 10 && Math.random() < 0.35 ? 2 : 1));
  placeObstacles(-5, stoneToSpawn, () => 2);

  // Sisipkan item spesial starter di papan supaya langsung seru & gampang menang
  if (candidates.length >= 3) {
    const bonusExplosives = totalObstaclesStart >= 8 ? 3 : 2;
    const starterSpecials = ["wrapped", "fish", "striped_h", "striped_v", "bomb"];
    for (let i = 0; i < bonusExplosives && candidates.length > 0; i++) {
      const [sr, sc] = candidates.pop();
      if (board[sr]?.[sc] && board[sr][sc].type >= 0 && !board[sr][sc].special) {
        board[sr][sc].special = starterSpecials[Math.floor(Math.random() * starterSpecials.length)];
      }
    }
  }

  if (analyzeMatches().cells.length > 0 || !findValidMove()) {
    shuffleBoard(false);
  }
  if (countSwappableCells() < 8 || !findValidMove()) {
    rescueWithExplosiveItems({ showToast: false });
  }

  syncObstacleCountsFromBoard();
  initialObstacles = {
    ice: iceRemaining,
    jelly: jellyRemaining,
    box: boxRemaining,
    stone: stoneRemaining
  };
  totalObstaclesStart = iceRemaining + jellyRemaining + boxRemaining + stoneRemaining;

  resetSpriteStage();
  lastMissionRenderKey = "";
  invalidateLayoutCache();
  updateMissionUI(true);
  updateBoosterUI();
  resizeBoardToFit();
  renderBoardSockets();
  renderHoleLogos();
  syncBoardDOM({ gravityMode: true });
  saveBoardSession();
  scheduleHint();
}

function triggerBoardShake() {
  const trayEl = document.getElementById("boardTray");
  if (!trayEl || prefersReducedMotion()) return;
  if (trayEl.animate) {
    if (trayEl._shakeAnim) trayEl._shakeAnim.cancel();
    trayEl._shakeAnim = trayEl.animate(
      [
        { transform: "translate3d(0, 0, 0)" },
        { transform: "translate3d(-4px, 3px, 0)", offset: 0.18 },
        { transform: "translate3d(4px, -3px, 0)", offset: 0.38 },
        { transform: "translate3d(-3px, -2px, 0)", offset: 0.58 },
        { transform: "translate3d(3px, 2px, 0)", offset: 0.78 },
        { transform: "translate3d(0, 0, 0)" }
      ],
      { duration: 240, easing: "ease-out" }
    );
  }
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
  const rect = getBoardRectCached();
  if (rect && rect.cellW > 0) return rect.cellW;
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
        "absolute bottom-0.5 right-0.5 px-1.5 py-0.2 rounded-md bg-slate-950/90 border border-white/30 text-[10px] font-black text-white leading-tight shadow tabular-nums z-10 pointer-events-none";
      hpBadge.textContent = hp;
      hitArea.appendChild(hpBadge);
    }
    el.classList.add("tile-obstacle");
    el.classList.remove("tile-special-glow", "special-wrapped-armed");
    hitArea.style.cursor = "default";
  } else {
    inner.innerHTML = buildCandySvg(cell.type, cell.special);
    hitArea.appendChild(inner);
    el.classList.remove("tile-obstacle");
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
    if (activeBooster) {
      if (e.cancelable) e.preventDefault();
      handleBoosterTileClick(curR, curC);
      return;
    }
    if (!isSwappableCell(curR, curC)) return;
    handlePointerDown(e, curR, curC, el);
  });

  return el;
}

function playInnerPulse(el, keyframes, options) {
  if (!el || prefersReducedMotion()) return;
  const inner = el.querySelector(".tile-inner");
  if (!inner || !inner.animate) return;
  try {
    if (inner._pulseAnim) inner._pulseAnim.cancel();
    inner._pulseAnim = inner.animate(keyframes, options);
    inner._pulseAnim.onfinish = () => {
      inner._pulseAnim = null;
    };
    inner._pulseAnim.oncancel = () => {
      inner._pulseAnim = null;
    };
  } catch (e) {}
}

function triggerLandingBounce(el, delayMs) {
  playInnerPulse(
    el,
    [
      { transform: "scale3d(0.95, 1.07, 1)" },
      { transform: "scale3d(1.09, 0.9, 1)", offset: 0.45 },
      { transform: "scale3d(0.97, 1.03, 1)", offset: 0.75 },
      { transform: "scale3d(1, 1, 1)" }
    ],
    {
      duration: 195,
      delay: Math.max(0, delayMs),
      easing: "cubic-bezier(0.22, 1, 0.36, 1)"
    }
  );
}

function playMoveAnim(el, fromTransform, toTransform, duration, easing, delay = 0) {
  if (!el) return;
  if (el._moveAnim) {
    el._moveAnim.cancel();
    el._moveAnim = null;
  }
  if (!el.animate || prefersReducedMotion() || fromTransform === toTransform) return;
  try {
    const anim = el.animate(
      [{ transform: fromTransform }, { transform: toTransform }],
      { duration, delay, easing, fill: "backwards" }
    );
    el._moveAnim = anim;
    anim.onfinish = () => {
      if (el._moveAnim === anim) el._moveAnim = null;
    };
    anim.oncancel = () => {
      if (el._moveAnim === anim) el._moveAnim = null;
    };
  } catch (e) {}
}

function syncBoardDOM({ instant = false, swapMode = false, gravityMode = false, shuffleMode = false, dragOverrides = null } = {}) {
  const boardEl = document.getElementById("board");
  if (!boardEl) return;
  const canAnimate = !instant && !prefersReducedMotion() && boardEl.clientWidth > 0;
  const activeUids = new Set();
  const frag = document.createDocumentFragment();

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r]?.[c];
      if (!cell || cell.type === -1 || cell.type === null) continue;
      if (!cell.uid || activeUids.has(cell.uid)) {
        cell.uid = allocUid();
      }
      if (isObstacleType(cell.type) && (!cell.hp || cell.hp < 1) && !cell.destroying) {
        cell.hp = 1;
      }

      activeUids.add(cell.uid);
      let el = tileDomMap.get(cell.uid);
      const targetPctX = c * 100;
      const targetPctY = r * 100;
      const toTransform = `translate3d(${targetPctX}%, ${targetPctY}%, 0)`;

      if (!el) {
        el = createTileSprite(cell, r, c);
        tileDomMap.set(cell.uid, el);
        el.style.transition = "none";
        el.style.transform = toTransform;
        frag.appendChild(el);

        if (canAnimate && cell.spawnRow !== undefined && cell.spawnRow !== null) {
          const startPctY = cell.spawnRow * 100;
          const dropDist = Math.max(1, r - cell.spawnRow);
          const dur = Math.min(410, 190 + dropDist * 28);
          const delay = c * 12;
          playMoveAnim(
            el,
            `translate3d(${targetPctX}%, ${startPctY}%, 0)`,
            toTransform,
            dur,
            "cubic-bezier(0.22, 1.04, 0.36, 1)",
            delay
          );
          triggerLandingBounce(el, dur + delay - 24);
        }
        cell.spawnRow = null;
      } else {
        el.dataset.r = String(r);
        el.dataset.c = String(c);
        el.style.opacity = "";
        el.style.zIndex = "";
        el.style.transition = "none";

        if (el.dataset.sig !== getVisualSignature(cell)) {
          populateSpriteContent(el, cell);
        }

        const prevR = Number(el.dataset.prevR ?? r);
        const prevC = Number(el.dataset.prevC ?? c);
        const fromTransform =
          dragOverrides?.get(cell.uid) || `translate3d(${prevC * 100}%, ${prevR * 100}%, 0)`;

        el.style.transform = toTransform;

        if (!canAnimate) {
          if (el._moveAnim) {
            el._moveAnim.cancel();
            el._moveAnim = null;
          }
        } else if (swapMode) {
          if (prevR !== r || prevC !== c || dragOverrides?.has(cell.uid)) {
            playMoveAnim(el, fromTransform, toTransform, 175, "cubic-bezier(0.2, 1.04, 0.32, 1)");
          }
        } else if (shuffleMode) {
          if (prevR !== r || prevC !== c) {
            playMoveAnim(el, fromTransform, toTransform, 380, "cubic-bezier(0.34, 1.18, 0.64, 1)");
          }
        } else if (gravityMode && r > prevR) {
          const dropDist = r - prevR;
          const dur = Math.min(390, 180 + dropDist * 30);
          const delay = c * 12;
          playMoveAnim(el, fromTransform, toTransform, dur, "cubic-bezier(0.22, 1.04, 0.36, 1)", delay);
          triggerLandingBounce(el, dur + delay - 24);
        } else if (prevR !== r || prevC !== c) {
          playMoveAnim(el, fromTransform, toTransform, 175, "cubic-bezier(0.22, 1, 0.36, 1)");
        }
        cell.spawnRow = null;
      }

      el.dataset.prevR = String(r);
      el.dataset.prevC = String(c);

      const isSelected = selectedTile && selectedTile.r === r && selectedTile.c === c;
      el.classList.toggle("tile-selected", Boolean(isSelected));
      el.classList.toggle("tile-destroying", Boolean(cell.destroying));

      if (cell.spawnSpecial) {
        if (canAnimate) {
          playInnerPulse(
            el,
            [
              { transform: "scale3d(0.2, 0.2, 1) rotate(-28deg)", opacity: 0 },
              { transform: "scale3d(1.24, 1.24, 1) rotate(6deg)", opacity: 1, offset: 0.62 },
              { transform: "scale3d(1, 1, 1) rotate(0deg)", opacity: 1 }
            ],
            { duration: 300, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
          );
        }
        cell.spawnSpecial = false;
      }
      if (cell.justHit) {
        if (canAnimate) {
          playInnerPulse(
            el,
            [
              { transform: "scale3d(1, 1, 1)" },
              { transform: "scale3d(1.16, 1.16, 1) rotate(-5deg)", offset: 0.35 },
              { transform: "scale3d(0.92, 0.92, 1) rotate(4deg)", offset: 0.7 },
              { transform: "scale3d(1, 1, 1) rotate(0deg)" }
            ],
            { duration: 240, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
          );
        }
        cell.justHit = false;
      }
    }
  }

  if (frag.childNodes.length > 0) {
    boardEl.appendChild(frag);
  }

  for (const [uid, el] of tileDomMap.entries()) {
    if (!activeUids.has(uid)) {
      if (el._moveAnim) el._moveAnim.cancel();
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

      const isSelected =
        (selectedTile && selectedTile.r === r && selectedTile.c === c) ||
        (boosterSwapFirst && boosterSwapFirst.r === r && boosterSwapFirst.c === c);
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
    if (tileEl._moveAnim) {
      tileEl._moveAnim.cancel();
      tileEl._moveAnim = null;
    }
    tileEl.style.zIndex = "30";
    tileEl.style.transform = `translate3d(${basePctX}%, ${basePctY}%, 0) scale3d(1.07, 1.07, 1)`;
  }

  if (e.currentTarget && e.currentTarget.setPointerCapture) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {}
  }

  let dragRafId = null;
  let lastDx = 0;
  let lastDy = 0;
  let maxDragDist = 0;
  let previewPartner = null;
  let currentTileTransform = `translate3d(${basePctX}%, ${basePctY}%, 0)`;
  let currentPartnerTransform = null;

  const resetPartnerPreview = () => {
    if (previewPartner && previewPartner.el) {
      const p = previewPartner;
      p.el.style.zIndex = "";
      playMoveAnim(
        p.el,
        p.el.style.transform,
        `translate3d(${p.c * 100}%, ${p.r * 100}%, 0)`,
        140,
        "cubic-bezier(0.22, 1, 0.36, 1)"
      );
      p.el.style.transform = `translate3d(${p.c * 100}%, ${p.r * 100}%, 0)`;
    }
    previewPartner = null;
    currentPartnerTransform = null;
  };

  const resetDragTile = () => {
    resetPartnerPreview();
    if (tileEl) {
      const fromT = tileEl.style.transform;
      const toT = `translate3d(${basePctX}%, ${basePctY}%, 0)`;
      tileEl.style.zIndex = "";
      tileEl.style.transform = toT;
      playMoveAnim(tileEl, fromT, toT, 145, "cubic-bezier(0.22, 1, 0.36, 1)");
    }
  };

  const applyDragFrame = () => {
    dragRafId = null;
    if (!activeDrag || !tileEl) return;

    const dx = lastDx;
    const dy = lastDy;
    const isHoriz = Math.abs(dx) >= Math.abs(dy);
    const axisDelta = isHoriz ? dx : dy;
    const dir = axisDelta > 0 ? 1 : axisDelta < 0 ? -1 : 0;
    const nR = r + (!isHoriz ? dir : 0);
    const nC = c + (isHoriz ? dir : 0);
    const canSlidePartner = dir !== 0 && isSwappableCell(nR, nC);
    const clamped = Math.max(-cellSize * 0.48, Math.min(cellSize * 0.48, axisDelta * 0.85));
    const clampedPct = (clamped / cellSize) * 100;

    if (isHoriz) {
      currentTileTransform = `translate3d(${basePctX + clampedPct}%, ${basePctY}%, 0) scale3d(1.09, 1.09, 1)`;
    } else {
      currentTileTransform = `translate3d(${basePctX}%, ${basePctY + clampedPct}%, 0) scale3d(1.09, 1.09, 1)`;
    }
    tileEl.style.transform = currentTileTransform;

    if (canSlidePartner) {
      const partnerUid = board[nR]?.[nC]?.uid;
      const partnerEl = partnerUid ? tileDomMap.get(partnerUid) : null;
      if (previewPartner && previewPartner.el !== partnerEl) {
        resetPartnerPreview();
      }
      if (partnerEl) {
        if (partnerEl._moveAnim) {
          partnerEl._moveAnim.cancel();
          partnerEl._moveAnim = null;
        }
        previewPartner = { r: nR, c: nC, uid: partnerUid, el: partnerEl };
        partnerEl.style.zIndex = "24";
        const pBaseX = nC * 100;
        const pBaseY = nR * 100;
        const counterShiftPct = (-clamped * 0.55 / cellSize) * 100;
        currentPartnerTransform = isHoriz
          ? `translate3d(${pBaseX + counterShiftPct}%, ${pBaseY}%, 0) scale3d(0.96, 0.96, 1)`
          : `translate3d(${pBaseX}%, ${pBaseY + counterShiftPct}%, 0) scale3d(0.96, 0.96, 1)`;
        partnerEl.style.transform = currentPartnerTransform;
      }
    } else if (previewPartner) {
      resetPartnerPreview();
    }
  };

  const onPointerMove = (moveEvent) => {
    if (!activeDrag) return;
    lastDx = moveEvent.clientX - startX;
    lastDy = moveEvent.clientY - startY;
    maxDragDist = Math.max(maxDragDist, Math.hypot(lastDx, lastDy));

    const threshold = Math.max(15, cellSize * 0.34);
    if (Math.abs(lastDx) > threshold || Math.abs(lastDy) > threshold) {
      const originR = activeDrag.r;
      const originC = activeDrag.c;
      let targetR = originR;
      let targetC = originC;

      if (Math.abs(lastDx) > Math.abs(lastDy)) {
        targetC += lastDx > 0 ? 1 : -1;
      } else {
        targetR += lastDy > 0 ? 1 : -1;
      }

      const dragOverrides = new Map();
      const originUid = board[originR]?.[originC]?.uid;
      if (originUid) dragOverrides.set(originUid, currentTileTransform);
      if (previewPartner && previewPartner.r === targetR && previewPartner.c === targetC && currentPartnerTransform) {
        dragOverrides.set(previewPartner.uid, currentPartnerTransform);
      }

      cleanup(false);
      if (isSwappableCell(originR, originC) && isSwappableCell(targetR, targetC)) {
        selectedTile = null;
        attemptSwap(originR, originC, targetR, targetC, dragOverrides);
      } else {
        resetDragTile();
        if (tileEl) {
          playInnerPulse(
            tileEl,
            [
              { transform: "translate3d(0,0,0)" },
              { transform: "translate3d(-6px,0,0) rotate(-5deg)", offset: 0.2 },
              { transform: "translate3d(6px,0,0) rotate(5deg)", offset: 0.45 },
              { transform: "translate3d(-4px,0,0) rotate(-3deg)", offset: 0.7 },
              { transform: "translate3d(0,0,0)" }
            ],
            { duration: 240, easing: "ease-out" }
          );
          playInvalidSwapSound();
        }
      }
      return;
    }

    if (!dragRafId) {
      dragRafId = requestAnimationFrame(applyDragFrame);
    }
  };

  const onPointerUp = () => {
    if (activeDrag) {
      const { r: tapR, c: tapC } = activeDrag;
      const isTap = maxDragDist < 10;
      cleanup(true);
      if (isTap) handleTileClick(tapR, tapC);
    }
  };

  const cleanup = (shouldReset = true) => {
    activeDrag = null;
    if (dragRafId) {
      cancelAnimationFrame(dragRafId);
      dragRafId = null;
    }
    if (shouldReset) {
      resetDragTile();
    } else {
      if (tileEl) tileEl.style.zIndex = "";
      if (previewPartner && previewPartner.el) previewPartner.el.style.zIndex = "";
      previewPartner = null;
    }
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

async function attemptSwap(r1, c1, r2, c2, dragOverrides = null) {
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
    elTop.classList.add("tile-swap-top");
    playInnerPulse(
      elTop,
      [
        { transform: "scale3d(1.06, 1.06, 1)" },
        { transform: "scale3d(1.2, 1.2, 1)", offset: 0.5 },
        { transform: "scale3d(1, 1, 1)" }
      ],
      { duration: 175, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }
  if (elBottom) {
    elBottom.classList.add("tile-swap-bottom");
    playInnerPulse(
      elBottom,
      [
        { transform: "scale3d(1, 1, 1)", opacity: 1 },
        { transform: "scale3d(0.86, 0.86, 1)", opacity: 0.88, offset: 0.5 },
        { transform: "scale3d(1, 1, 1)", opacity: 1 }
      ],
      { duration: 175, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }

  spawnParticles((r1 + r2) / 2, (c1 + c2) / 2, "#ffffff", null, 4);
  syncBoardDOM({ swapMode: true, dragOverrides });
  await sleep(180);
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
    await sleep(175);
    if (elTop) elTop.classList.remove("tile-swap-top");
    if (elBottom) elBottom.classList.remove("tile-swap-bottom");
    if (runId !== activeRunId) return;

    const backEl1 = tileDomMap.get(board[r1][c1]?.uid);
    const backEl2 = tileDomMap.get(board[r2][c2]?.uid);
    [backEl1, backEl2].forEach((el) => {
      playInnerPulse(
        el,
        [
          { transform: "translate3d(0,0,0)" },
          { transform: "translate3d(-5px,0,0) rotate(-4deg)", offset: 0.25 },
          { transform: "translate3d(5px,0,0) rotate(4deg)", offset: 0.55 },
          { transform: "translate3d(0,0,0)" }
        ],
        { duration: 190, easing: "ease-out" }
      );
    });

    await sleep(170);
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

  if (countSwappableCells() < 6 || !findValidMove()) {
    if (countSwappableCells() >= 6) {
      showCombo("ACAK PAPAN! 🔀");
      shuffleBoard(true);
      syncBoardDOM({ shuffleMode: true });
      await sleep(450);
      if (runId !== activeRunId) return;
    }
    if (countSwappableCells() < 6 || !findValidMove()) {
      rescueWithExplosiveItems({ showToast: true });
      syncBoardDOM({ swapMode: true });
      await sleep(420);
      if (runId !== activeRunId) return;
    }
  }

  // Bantuan Santai: jika langkah tinggal <= 4 dan misi belum selesai, hadirkan item spesial gratis!
  if (!isLevelObjectiveMet() && moves > 0 && moves <= 4 && !clutchAssistUsed) {
    const normalCandies = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (isSwappableCell(r, c) && !board[r][c].special) {
          normalCandies.push({ r, c });
        }
      }
    }
    if (normalCandies.length >= 1) {
      clutchAssistUsed = true;
      normalCandies.sort(() => Math.random() - 0.5);
      const p1 = normalCandies[0];
      board[p1.r][p1.c].special = "bomb";
      board[p1.r][p1.c].spawnSpecial = true;
      if (normalCandies.length >= 2) {
        const p2 = normalCandies[1];
        board[p2.r][p2.c].special = "fish";
        board[p2.r][p2.c].spawnSpecial = true;
      }
      playSpecialSpawnSound();
      showCombo("BANTUAN SANTAI! ✨");
      syncBoardDOM();
      await sleep(320);
      if (runId !== activeRunId) return;
    }
  }

  finalizePendingBoardStateSync();
  syncBoardDOM({ instant: false });
  updateMissionUI();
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
  let comboBonusPts = 0;
  const addCoord = (r, c) => {
    if (isValidCell(r, c)) toDestroy.add(`${r},${c}`);
  };

  if (spA === "bomb" && spB === "bomb") {
    comboBonusPts = getSpecialComboBonus(1800);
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

    comboBonusPts = getSpecialComboBonus(inheritedSpecial ? 1200 : 650);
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
      comboBonusPts = getSpecialComboBonus(550);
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
      comboBonusPts = getSpecialComboBonus(900);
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
      comboBonusPts = getSpecialComboBonus(1000);
      showCombo("ULTRA BOOM! 💣");
      playExplosionSound();
      spawnShockwave(r2, c2, "#facc15", 3.6);
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) addCoord(r2 + dr, c2 + dc);
      }
    } else if (spA === "fish" && spB === "fish") {
      comboBonusPts = getSpecialComboBonus(650);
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
      comboBonusPts = getSpecialComboBonus(800);
      const otherSp = spA === "fish" ? spB : spA;
      showCombo("ROCKET BLAST! 🚀");
      playRocketSound();
      const targets = pickSmartTargets(1, toDestroy);
      targets.forEach((t) => {
        flyRocketToTarget(r2, c2, t.r, t.c);
        addCoord(t.r, t.c);
        const targetCell = board[t.r]?.[t.c];
        if (targetCell && isObstacleType(targetCell.type)) {
          if (otherSp === "striped_h") {
            spawnBeam(true, t.r);
            for (let i = 0; i < BOARD_SIZE; i++) addCoord(t.r, i);
          } else if (otherSp === "striped_v") {
            spawnBeam(false, t.c);
            for (let i = 0; i < BOARD_SIZE; i++) addCoord(i, t.c);
          } else if (otherSp === "wrapped") {
            spawnShockwave(t.r, t.c, "#facc15", 2.2);
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) addCoord(t.r + dr, t.c + dc);
            }
          }
        } else if (targetCell) {
          targetCell.special = otherSp;
        }
      });
      await sleep(230);
      if (runId !== activeRunId) return true;
    }
  } else {
    return false;
  }

  if (comboBonusPts > 0) {
    score += comboBonusPts;
    spawnParticles(r2, c2, "#fde047", `+${comboBonusPts.toLocaleString("id-ID")}`, 6);
    updateMissionUI();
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

function pickBestColorOnBoard() {
  const counts = {};
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const t = board[r]?.[c]?.type;
      if (typeof t === "number" && t >= 0) {
        counts[t] = (counts[t] || 0) + 1;
      }
    }
  }
  let bestColor = Math.floor(Math.random() * (levelConfig?.candyTypes || 5));
  let bestCount = -1;
  Object.entries(counts).forEach(([k, v]) => {
    if (v > bestCount) {
      bestCount = v;
      bestColor = Number(k);
    }
  });
  return bestColor;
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
    if (!cell || cell.type === -1 || cell.type === null || cell.destroying) continue;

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
      const randColor = pickBestColorOnBoard();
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
      if (isValidCell(nr, nc) && isObstacleType(board[nr][nc].type) && !board[nr][nc].destroying) {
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

  const hasSpecialBlast = hadLaser || hadBomb || hadRocket || hadColorBomb;
  let totalPointsEarned = 0;
  let labelAnchor = null;

  processed.forEach((key) => {
    const [r, c] = key.split(",").map(Number);
    const cell = board[r][c];
    if (!cell || cell.type === -1 || cell.type === null || cell.destroying) return;

    if (isObstacleType(cell.type)) {
      hadObstacleHit = true;
      const def = OBSTACLE_DEFS[String(cell.type)];
      cell.hp = (cell.hp || 1) - 1;
      const obsPts = cell.hp > 0 ? getObstacleHitPoints(25) : getObstacleDestroyPoints(def.points);
      spawnParticles(r, c, def.color, cell.hp > 0 ? `RETAK! +${obsPts}` : `+${obsPts.toLocaleString("id-ID")}`, 7);

      if (cell.hp > 0) {
        cell.justHit = true;
        score += obsPts;
      } else {
        const obsSvg = buildObstacleSvg(cell.type, 1);
        flyCollectToHud(r, c, obsSvg);
        cell.ice = false;
        cell.jelly = false;
        cell.special = null;
        cell.destroying = true;
        score += obsPts;
      }
      return;
    }

    const pts = getTileClearPoints(cell.special, combo, hasSpecialBlast);
    const color = PARTICLE_COLORS[cell.type] || "#ffffff";
    if (levelConfig.type === "collect" && cell.type === levelConfig.targetCandy) {
      collectedCount++;
      flyCollectToHud(r, c, buildCandySvg(cell.type, null));
    }

    if (cell.special) {
      labelAnchor = { r, c, color: "#fde047" };
    } else if (!labelAnchor) {
      labelAnchor = { r, c, color };
    }

    const wasWrapped = cell.special === "wrapped";
    spawnParticles(r, c, color, null, cell.special ? 8 : 6);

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
    spawnParticles(
      labelAnchor.r,
      labelAnchor.c,
      labelAnchor.color,
      `+${totalPointsEarned.toLocaleString("id-ID")}`,
      2
    );
  }

  updateMissionUI();
  syncBoardDOM();
  await sleep(215);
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
  if (matchData.specialSpawns.length > 0 && !prefersReducedMotion()) {
    const pivot = matchData.specialSpawns[0];
    const pxPct = pivot.c * 100;
    const pyPct = pivot.r * 100;
    matchData.cells.forEach((m) => {
      if (m.r === pivot.r && m.c === pivot.c) return;
      const cell = board[m.r]?.[m.c];
      if (!cell || cell.special || !cell.uid) return;
      const el = tileDomMap.get(cell.uid);
      if (el && el.animate) {
        el.style.zIndex = "22";
        el.animate(
          [
            { transform: el.style.transform, opacity: 1 },
            { transform: `translate3d(${pxPct}%, ${pyPct}%, 0) scale3d(0.42, 0.42, 1)`, opacity: 0.35 }
          ],
          { duration: 120, easing: "cubic-bezier(0.3, 0, 0.8, 0.5)", fill: "forwards" }
        );
      }
    });
    await sleep(115);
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
        board[sp.r][sp.c].destroying = false;
        board[sp.r][sp.c].hp = 0;
        board[sp.r][sp.c].ice = false;
        board[sp.r][sp.c].jelly = false;
        spawnShockwave(sp.r, sp.c, "#ffffff", 1.25);
        const spawnBonus = getSpecialSpawnBonus(sp.special, combo);
        if (spawnBonus > 0) {
          score += spawnBonus;
          spawnParticles(sp.r, sp.c, "#fde047", `+${spawnBonus.toLocaleString("id-ID")}`, 4);
        }
      }
    });
    updateMissionUI();
    syncBoardDOM();
    await sleep(155);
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
      if (board[r][c].type !== -1 && board[r][c].type !== null && !board[r][c].destroying) {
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
        board[r][c].destroying = false;
        board[r][c].spawnRow = null;
        idx++;
      } else {
        spawnIdx++;
        const spawnRow = -newCount + (newCount - spawnIdx) - 0.5;
        const dropDist = r - spawnRow;
        if (dropDist > maxDropDistance) maxDropDistance = dropDist;
        board[r][c].uid = allocUid();
        const preferCollect =
          levelConfig.type === "collect" &&
          typeof levelConfig.targetCandy === "number" &&
          Math.random() < 0.28;
        board[r][c].type = preferCollect
          ? levelConfig.targetCandy
          : Math.floor(Math.random() * levelConfig.candyTypes);
        board[r][c].special = rollNaturalSpecial(0.085);
        board[r][c].spawnSpecial = false;
        board[r][c].destroying = false;
        board[r][c].hp = 0;
        board[r][c].maxHp = 0;
        board[r][c].ice = false;
        board[r][c].jelly = false;
        board[r][c].spawnRow = spawnRow;
      }
    }
  }

  syncBoardDOM({ gravityMode: true });
  const waitMs = Math.min(430, 200 + maxDropDistance * 30);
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
    await sleep(110);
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

function renderSettingsGuide() {
  const candiesEl = document.getElementById("settingsCandiesGrid");
  if (candiesEl) {
    candiesEl.innerHTML = CANDIES.map(
      (c) => `
        <div class="flex flex-col items-center gap-1 p-2 rounded-xl bg-white/5 border border-white/10 text-center">
          <div class="w-8 h-8 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full">${buildCandySvg(c.id, null)}</div>
          <span class="text-[10px] font-bold text-slate-200 leading-tight">${c.name}</span>
        </div>
      `
    ).join("");
  }

  const obsEl = document.getElementById("settingsObstaclesGrid");
  if (obsEl) {
    const obsItems = [
      { type: -2, hp: 1, name: "Es", hit: "1× Hit" },
      { type: -2, hp: 2, name: "Es Kristal", hit: "2× Hit" },
      { type: -3, hp: 1, name: "Madu", hit: "1× Hit" },
      { type: -3, hp: 2, name: "Sarang Madu", hit: "2× Hit" },
      { type: -4, hp: 2, name: "Peti Kayu", hit: "2× Hit" },
      { type: -5, hp: 3, name: "Batu Obsidian", hit: "3× Hit" }
    ];
    obsEl.innerHTML = obsItems
      .map(
        (o) => `
          <div class="flex flex-col items-center gap-1 p-2 rounded-xl bg-white/5 border border-white/10 text-center">
            <div class="w-8 h-8 relative flex items-center justify-center [&>svg]:w-full [&>svg]:h-full">${buildObstacleSvg(o.type, o.hp)}</div>
            <span class="text-[10px] font-bold text-slate-200 leading-tight">${o.name}</span>
            <span class="text-[9px] font-bold text-amber-300 leading-none">${o.hit}</span>
          </div>
        `
      )
      .join("");
  }

  const specialsEl = document.getElementById("settingsSpecialsList");
  if (specialsEl) {
    const specials = [
      {
        svg: buildCandySvg(0, "fish"),
        title: "Roket (Persegi 2×2)",
        color: "text-emerald-300",
        desc: "Terbang otomatis menghancurkan target misi (Es, Madu, atau permata target)."
      },
      {
        svg: buildCandySvg(3, "striped_h"),
        title: "Laser Mendatar (4 Sebaris)",
        color: "text-sky-300",
        desc: "Menyapu bersih 1 baris mendatar penuh."
      },
      {
        svg: buildCandySvg(0, "striped_v"),
        title: "Laser Tegak (4 Sebaris)",
        color: "text-rose-300",
        desc: "Menyapu bersih 1 kolom tegak penuh."
      },
      {
        svg: buildCandySvg(1, "wrapped"),
        title: "Bom (5 Bentuk L / T)",
        color: "text-amber-300",
        desc: "Meledak 2 kali di area 3×3 sekitarnya."
      },
      {
        svg: buildCandySvg(0, "bomb"),
        title: "Bola Pelangi (5 Sebaris Lurus)",
        color: "text-pink-300",
        desc: "Tukar dengan permata apa saja untuk menghancurkan semua warna tersebut."
      }
    ];
    specialsEl.innerHTML = specials
      .map(
        (s) => `
          <div class="flex items-center gap-2.5 p-2 rounded-xl bg-white/5 border border-white/10">
            <div class="w-8 h-8 shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full">${s.svg}</div>
            <div class="min-w-0 text-[11px] leading-snug">
              <p class="font-extrabold ${s.color}">${s.title}</p>
              <p class="text-slate-300 text-[10px]">${s.desc}</p>
            </div>
          </div>
        `
      )
      .join("");
  }

  const boostersEl = document.getElementById("settingsBoostersList");
  if (boostersEl) {
    boostersEl.innerHTML = Object.values(BOOSTER_DEFS)
      .map(
        (b) => `
          <div class="flex items-center gap-2.5 p-2 rounded-xl bg-white/5 border border-white/10">
            <div class="w-8 h-8 shrink-0 flex items-center justify-center">${b.svg}</div>
            <div class="min-w-0 text-[11px] leading-snug">
              <p class="font-extrabold text-white">${b.fullName}</p>
              <p class="text-slate-300 text-[10px]">${b.desc}</p>
            </div>
          </div>
        `
      )
      .join("");
  }
}

function openSettingsModal() {
  updateHintButtonUI();
  updateSoundButtonUI();
  renderSettingsGuide();
  const modal = document.getElementById("settingsModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeSettingsModal() {
  document.getElementById("settingsModal").classList.add("hidden");
  document.getElementById("settingsModal").classList.remove("flex");
}

function countSwappableCells() {
  let count = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isSwappableCell(r, c)) count++;
    }
  }
  return count;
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

  const candyCount = Math.max(3, levelConfig?.candyTypes || 5);
  const tryForcePattern = (lineCoords, swapDonor) => {
    if (!lineCoords.every(([r, c]) => isSwappableCell(r, c))) return false;
    if (!isSwappableCell(swapDonor[0], swapDonor[1])) return false;

    const saved = [...lineCoords, swapDonor].map(([r, c]) => ({ r, c, type: board[r][c].type }));
    for (let t = 0; t < candyCount; t++) {
      const alt = (t + 1) % candyCount;
      board[lineCoords[0][0]][lineCoords[0][1]].type = t;
      board[lineCoords[1][0]][lineCoords[1][1]].type = alt;
      board[lineCoords[2][0]][lineCoords[2][1]].type = t;
      board[swapDonor[0]][swapDonor[1]].type = t;
      if (analyzeMatches().cells.length === 0 && findValidMove()) {
        return true;
      }
    }
    saved.forEach(({ r, c, type }) => {
      board[r][c].type = type;
    });
    return false;
  };

  // Cek 4 sejajar mendatar & tegak terlebih dahulu
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c <= BOARD_SIZE - 4; c++) {
      if (tryForcePattern([[r, c], [r, c + 1], [r, c + 2]], [r, c + 3])) return;
      if (tryForcePattern([[r, c + 1], [r, c + 2], [r, c + 3]], [r, c])) return;
    }
  }
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r <= BOARD_SIZE - 4; r++) {
      if (tryForcePattern([[r, c], [r + 1, c], [r + 2, c]], [r + 3, c])) return;
      if (tryForcePattern([[r + 1, c], [r + 2, c], [r + 3, c]], [r, c])) return;
    }
  }

  // Cek pola L/T (3 sebaris + 1 tetangga di tengah)
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c <= BOARD_SIZE - 3; c++) {
      if (r + 1 < BOARD_SIZE && tryForcePattern([[r, c], [r, c + 1], [r, c + 2]], [r + 1, c + 1])) return;
      if (r - 1 >= 0 && tryForcePattern([[r, c], [r, c + 1], [r, c + 2]], [r - 1, c + 1])) return;
    }
  }
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r <= BOARD_SIZE - 3; r++) {
      if (c + 1 < BOARD_SIZE && tryForcePattern([[r, c], [r + 1, c], [r + 2, c]], [r + 1, c + 1])) return;
      if (c - 1 >= 0 && tryForcePattern([[r, c], [r + 1, c], [r + 2, c]], [r + 1, c - 1])) return;
    }
  }
}

// Sistem Anti-Stuck: buka rintangan yang mengunci papan dan spawn item spesial peledak!
function rescueWithExplosiveItems({ showToast = true } = {}) {
  const candyCount = Math.max(3, levelConfig?.candyTypes || 5);
  const explosivePool = ["wrapped", "fish", "striped_h", "striped_v"];
  let spawnedCount = 0;

  const convertObstacleToExplosiveCandy = (r, c, forcedSpecial = null) => {
    const sp = forcedSpecial || explosivePool[Math.floor(Math.random() * explosivePool.length)];
    board[r][c] = {
      uid: allocUid(),
      type: Math.floor(Math.random() * candyCount),
      special: sp,
      spawnSpecial: true,
      ice: false,
      jelly: false,
      hp: 0,
      maxHp: 0,
      spawnRow: null
    };
    spawnedCount++;
  };

  // Kumpulkan semua rintangan lalu urutkan dari tengah papan & yang bersebelahan dengan petak aktif
  const obstacleCoords = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isObstacleType(board[r][c]?.type)) {
        const distCenter = Math.abs(r - 3.5) + Math.abs(c - 3.5);
        obstacleCoords.push({ r, c, distCenter });
      }
    }
  }
  obstacleCoords.sort((a, b) => a.distCenter - b.distCenter);

  // Jika permata yang bisa digeser terlalu sedikit (< 8), konversi sebagian rintangan menjadi item peledak
  let swappableNow = countSwappableCells();
  if (swappableNow < 8 && obstacleCoords.length > 0) {
    const needed = Math.min(obstacleCoords.length, 8 - swappableNow);
    for (let i = 0; i < needed; i++) {
      const { r, c } = obstacleCoords[i];
      convertObstacleToExplosiveCandy(r, c, i === 0 ? "wrapped" : null);
    }
    swappableNow = countSwappableCells();
  }

  // Pastikan ada minimal 1 pasangan petak bersebelahan yang bisa digeser
  const findAdjacentSwappablePair = () => {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (!isSwappableCell(r, c)) continue;
        if (c + 1 < BOARD_SIZE && isSwappableCell(r, c + 1)) return [{ r, c }, { r, c: c + 1 }];
        if (r + 1 < BOARD_SIZE && isSwappableCell(r + 1, c)) return [{ r, c }, { r: r + 1, c }];
      }
    }
    return null;
  };

  let adjPair = findAdjacentSwappablePair();
  if (!adjPair) {
    for (let r = 0; r < BOARD_SIZE && !adjPair; r++) {
      for (let c = 0; c < BOARD_SIZE && !adjPair; c++) {
        if (!isSwappableCell(r, c)) continue;
        const neighbors = [[r, c + 1], [r + 1, c], [r, c - 1], [r - 1, c]];
        for (const [nr, nc] of neighbors) {
          if (isValidCell(nr, nc) && isObstacleType(board[nr][nc]?.type)) {
            convertObstacleToExplosiveCandy(nr, nc, "wrapped");
            adjPair = [{ r, c }, { r: nr, c: nc }];
            break;
          }
        }
      }
    }
  }

  // Coba acak normal dulu jika petak aktif sudah cukup
  if (swappableNow >= 6 && !findValidMove()) {
    shuffleBoard(false);
  }

  // Jika masih belum ada langkah valid, pasang kombo item peledak pada pasangan bersebelahan!
  if (!findValidMove()) {
    adjPair = findAdjacentSwappablePair();
    if (adjPair) {
      const [p1, p2] = adjPair;
      board[p1.r][p1.c].special = "bomb";
      board[p1.r][p1.c].spawnSpecial = true;
      board[p2.r][p2.c].special = "wrapped";
      board[p2.r][p2.c].spawnSpecial = true;
      spawnedCount += 2;
    }
  }

  syncObstacleCountsFromBoard();
  updateMissionUI(true);

  if (showToast && spawnedCount > 0) {
    showCombo("BANTUAN ITEM PELEDAK! 💥");
    playSpecialSpawnSound();
  }
}

// ==========================================
// UPDATE UI, SKOR ROLLING, BINTANG & MENANG/KALAH
// ==========================================
function animateScoreDisplay(instant = false) {
  const scoreEl = document.getElementById("currentScore");
  if (!scoreEl) return;

  if (instant || prefersReducedMotion()) {
    if (scoreAnimFrame) cancelAnimationFrame(scoreAnimFrame);
    scoreAnimFrame = null;
    displayedScore = score;
    scoreEl.textContent = score.toLocaleString("id-ID");
    return;
  }

  if (scoreAnimFrame) cancelAnimationFrame(scoreAnimFrame);
  let lastTs = performance.now();
  const step = (now) => {
    const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
    lastTs = now;
    const diff = score - displayedScore;
    if (Math.abs(diff) < 2) {
      displayedScore = score;
      scoreEl.textContent = displayedScore.toLocaleString("id-ID");
      scoreAnimFrame = null;
      return;
    }
    const alpha = 1 - Math.exp(-15 * dt);
    const delta = diff * alpha;
    displayedScore += diff > 0 ? Math.max(1, Math.round(delta)) : Math.min(-1, Math.round(delta));
    if ((diff > 0 && displayedScore > score) || (diff < 0 && displayedScore < score)) {
      displayedScore = score;
    }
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

  const startIce = Math.max(initialObstacles.ice || 0, iceRemaining);
  const startJelly = Math.max(initialObstacles.jelly || 0, jellyRemaining);
  const startBox = Math.max(initialObstacles.box || 0, boxRemaining);
  const startStone = Math.max(initialObstacles.stone || 0, stoneRemaining);

  if (startIce > 0) {
    items.push({ svg: buildObstacleSvg(-2, 1), rem: iceRemaining, done: iceRemaining === 0 });
    totalGoalUnits += startIce;
    totalDoneUnits += Math.max(0, startIce - iceRemaining);
  }
  if (startJelly > 0) {
    items.push({ svg: buildObstacleSvg(-3, 1), rem: jellyRemaining, done: jellyRemaining === 0 });
    totalGoalUnits += startJelly;
    totalDoneUnits += Math.max(0, startJelly - jellyRemaining);
  }
  if (startBox > 0) {
    items.push({ svg: buildObstacleSvg(-4, 2), rem: boxRemaining, done: boxRemaining === 0 });
    totalGoalUnits += startBox;
    totalDoneUnits += Math.max(0, startBox - boxRemaining);
  }
  if (startStone > 0) {
    items.push({ svg: buildObstacleSvg(-5, 3), rem: stoneRemaining, done: stoneRemaining === 0 });
    totalGoalUnits += startStone;
    totalDoneUnits += Math.max(0, startStone - stoneRemaining);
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

  const scoreDone = levelConfig.type === "score" && score >= levelConfig.targetScore;
  const missionKey = [
    currentLevel,
    levelConfig.type,
    startIce > 0 ? iceRemaining : -1,
    startJelly > 0 ? jellyRemaining : -1,
    startBox > 0 ? boxRemaining : -1,
    startStone > 0 ? stoneRemaining : -1,
    levelConfig.type === "collect" ? Math.max(0, levelConfig.targetCandyCount - collectedCount) : -1,
    levelConfig.type === "score" ? `${levelConfig.targetScore}:${scoreDone ? 1 : 0}` : -1
  ].join("|");

  if (missionKey !== lastMissionRenderKey) {
    lastMissionRenderKey = missionKey;
    cachedMissionTargetPoint = null;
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
  }

  const ratio = totalGoalUnits > 0 ? Math.min(1, Math.max(0, totalDoneUnits / totalGoalUnits)) : 0;
  if (barEl) {
    barEl.style.transform = `scaleX(${ratio})`;
  }
}

function isLevelObjectiveMet() {
  const totalObsRem = countTotalObstaclesRemaining();
  if (levelConfig.type === "score") {
    return score >= levelConfig.targetScore && totalObsRem === 0;
  }
  if (levelConfig.type === "ice" || levelConfig.type === "jelly" || levelConfig.type === "mixed") {
    return totalObsRem === 0;
  }
  if (levelConfig.type === "collect") {
    return collectedCount >= levelConfig.targetCandyCount && totalObsRem === 0;
  }
  return false;
}

async function checkGameState(runId) {
  if (runId !== activeRunId) return;

  const isWin = isLevelObjectiveMet();

  if (isWin) {
    isAnimating = true;
    clearHint();
    clearBoardSession();

    const remainingMoves = Math.max(0, moves);
    const perMoveBonus = getMoveBonusPoints();
    const bonus = remainingMoves * perMoveBonus;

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
          spawnParticles(target.r, target.c, color, `+${perMoveBonus.toLocaleString("id-ID")}`, 6);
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

    const starsEarned = calculateStars(finalScore, currentLevel, levelConfig);
    const coinsEarned = 60 + starsEarned * 20 + remainingMoves * 5;
    playerState.coins = (playerState.coins || 0) + coinsEarned;

    if (!playerState.levelStars[currentLevel] || starsEarned > playerState.levelStars[currentLevel]) {
      playerState.levelStars[currentLevel] = starsEarned;
    }

    updateHeaderUI();
    syncToCloud();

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

    const rewardEl = document.getElementById("resultRewardText");
    if (rewardEl) {
      rewardEl.textContent = `+${coinsEarned} 🪙 Koin Hadiah`;
      rewardEl.classList.remove("hidden");
    }
    const extraBtn = document.getElementById("extraMovesBtn");
    if (extraBtn) extraBtn.classList.add("hidden");
    document.getElementById("retryLevelBtn").textContent = "Main Lagi";
    document.getElementById("nextLevelBtn").classList.remove("hidden");

    playWinSound();
    spawnConfetti();
    showResultModal();
  } else if (moves <= 0) {
    if (!lifeLossCharged) {
      consumeLife();
      lifeLossCharged = true;
    }
    clearBoardSession();
    const starsContainer = document.getElementById("resultStars");
    if (starsContainer) {
      starsContainer.classList.add("hidden");
      starsContainer.classList.remove("flex");
    }
    const rewardEl = document.getElementById("resultRewardText");
    if (rewardEl) rewardEl.classList.add("hidden");

    const extraBtn = document.getElementById("extraMovesBtn");
    if (extraBtn) {
      extraBtn.classList.remove("hidden");
      extraBtn.textContent = `+5 Langkah (${EXTRA_MOVES_COST} 🪙)`;
    }

    document.getElementById("resultIcon").textContent = "😢";
    document.getElementById("resultTitle").textContent = "Langkah Habis!";
    document.getElementById("resultSub").textContent = "Tambah +5 langkah untuk melanjutkan, atau ulangi level ini.";
    document.getElementById("retryLevelBtn").textContent = "Ulangi Level";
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

function buyExtraMoves() {
  if (playerState.coins < EXTRA_MOVES_COST) {
    showCombo("KOIN KURANG! 🪙");
    openShopModal();
    return;
  }
  playerState.coins -= EXTRA_MOVES_COST;
  if (lifeLossCharged) {
    refundLife();
    lifeLossCharged = false;
  }
  moves += 5;
  isAnimating = false;
  syncToCloud();
  updateHeaderUI();
  updateMovesUI();
  saveBoardSession();
  document.getElementById("resultModal").classList.add("hidden");
  document.getElementById("resultModal").classList.remove("flex");
  playSpecialSpawnSound();
  showCombo("+5 LANGKAH! 🔥");
  scheduleHint();
}

function retryAfterResult() {
  if (playerState.lives <= 0) {
    document.getElementById("resultModal").classList.add("hidden");
    document.getElementById("resultModal").classList.remove("flex");
    openLivesModal();
    return;
  }
  startLevel(currentLevel);
}

function restartLevel() {
  if (playerState.lives <= 0) {
    openLivesModal();
    return;
  }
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

  if (comboToastTimer) clearTimeout(comboToastTimer);
  toast.classList.remove("opacity-0");
  if (toast.animate && !prefersReducedMotion()) {
    if (toast._comboAnim) toast._comboAnim.cancel();
    toast._comboAnim = toast.animate(
      [
        { transform: "translate3d(0, 14px, 0) scale3d(0.45, 0.45, 1)", opacity: 0 },
        { transform: "translate3d(0, -4px, 0) scale3d(1.16, 1.16, 1)", opacity: 1, offset: 0.26 },
        { transform: "translate3d(0, 0, 0) scale3d(1, 1, 1)", opacity: 1, offset: 0.72 },
        { transform: "translate3d(0, -10px, 0) scale3d(0.92, 0.92, 1)", opacity: 0 }
      ],
      { duration: 880, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
    );
    toast._comboAnim.onfinish = () => {
      toast._comboAnim = null;
      toast.classList.add("opacity-0");
    };
  } else {
    comboToastTimer = setTimeout(() => {
      toast.classList.add("opacity-0");
    }, 880);
  }
}

// ==========================================
// SISTEM EKONOMI: NYAWA, KOIN, HADIAH HARIAN, PETI BINTANG & TOKO
// ==========================================
function syncLivesRegen() {
  if (playerState.lives >= MAX_LIVES) {
    playerState.lives = MAX_LIVES;
    playerState.lastLifeTs = Date.now();
    return;
  }
  const now = Date.now();
  const elapsed = Math.max(0, now - (playerState.lastLifeTs || now));
  const gained = Math.floor(elapsed / LIFE_REGEN_MS);
  if (gained > 0) {
    playerState.lives = Math.min(MAX_LIVES, playerState.lives + gained);
    if (playerState.lives >= MAX_LIVES) {
      playerState.lastLifeTs = now;
    } else {
      playerState.lastLifeTs = (playerState.lastLifeTs || now) + gained * LIFE_REGEN_MS;
    }
    saveLocalState();
  }
}

function consumeLife() {
  syncLivesRegen();
  if (playerState.lives === MAX_LIVES) {
    playerState.lastLifeTs = Date.now();
  }
  playerState.lives = Math.max(0, playerState.lives - 1);
  syncToCloud();
  updateHeaderUI();
}

function refundLife() {
  playerState.lives = Math.min(MAX_LIVES, (playerState.lives || 0) + 1);
  if (playerState.lives >= MAX_LIVES) playerState.lastLifeTs = Date.now();
  syncToCloud();
  updateHeaderUI();
}

function formatLifeTimerText() {
  if (playerState.lives >= MAX_LIVES) return "";
  const elapsed = Math.max(0, Date.now() - (playerState.lastLifeTs || Date.now()));
  const remMs = Math.max(0, LIFE_REGEN_MS - (elapsed % LIFE_REGEN_MS));
  const mins = Math.floor(remMs / 60000);
  const secs = Math.floor((remMs % 60000) / 1000);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getTotalStars() {
  return Object.values(playerState.levelStars || {}).reduce((acc, s) => acc + (Number(s) || 0), 0);
}

function getStarChestProgress() {
  const total = getTotalStars();
  const claimed = playerState.claimedStarChests || 0;
  return Math.max(0, total - claimed * STAR_CHEST_GOAL);
}

function getTodayDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getYesterdayDateKey() {
  const d = new Date(Date.now() - 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function canClaimDailyReward() {
  return playerState.dailyReward?.lastClaimDate !== getTodayDateKey();
}

function getDailyStreakState() {
  const dr = playerState.dailyReward || { lastClaimDate: null, streak: 0 };
  const today = getTodayDateKey();
  const yesterday = getYesterdayDateKey();

  if (dr.lastClaimDate === today) {
    const claimedDays = Math.min(7, Math.max(1, dr.streak || 1));
    return { canClaim: false, nextDayIndex: claimedDays, claimedDays };
  }
  if (dr.lastClaimDate === yesterday) {
    const nextIdx = (dr.streak || 0) % 7;
    return { canClaim: true, nextDayIndex: nextIdx, claimedDays: nextIdx };
  }
  return { canClaim: true, nextDayIndex: 0, claimedDays: 0 };
}

function openDailyModal() {
  playSelectSound();
  renderDailyModal();
  const modal = document.getElementById("dailyModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeDailyModal() {
  document.getElementById("dailyModal").classList.add("hidden");
  document.getElementById("dailyModal").classList.remove("flex");
}

function renderDailyModal() {
  const grid = document.getElementById("dailyGrid");
  const btn = document.getElementById("claimDailyBtn");
  const sub = document.getElementById("dailySubtitle");
  if (!grid || !btn) return;

  const { canClaim, nextDayIndex, claimedDays } = getDailyStreakState();
  sub.textContent = canClaim
    ? `Hari ke-${nextDayIndex + 1} siap diklaim sekarang!`
    : `Hadiah hari ini sudah diklaim. Kembali lagi besok!`;

  grid.innerHTML = DAILY_REWARDS.map((item, idx) => {
    const isClaimed = idx < claimedDays;
    const isToday = canClaim && idx === nextDayIndex;
    const spanClass = idx === 6 ? "col-span-3" : "";
    const stateClass = isToday
      ? "bg-amber-400/20 border-amber-300 text-white shadow-lg"
      : isClaimed
      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
      : "bg-white/5 border-white/10 text-slate-300";

    return `
      <div class="${spanClass} p-2.5 rounded-2xl border ${stateClass} flex flex-col items-center justify-center text-center gap-1">
        <span class="text-[10px] font-extrabold uppercase tracking-wide ${isToday ? "text-amber-300" : "text-slate-400"}">
          Hari ${item.day}
        </span>
        <span class="text-lg leading-none">${idx === 6 ? "👑" : isClaimed ? "✅" : "🎁"}</span>
        <span class="text-[11px] font-bold leading-tight">${item.title}</span>
      </div>
    `;
  }).join("");

  if (canClaim) {
    btn.disabled = false;
    btn.textContent = `Klaim Hadiah Hari ${nextDayIndex + 1}`;
    btn.className = "w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-extrabold text-sm shadow-lg transition active:scale-95 whitespace-nowrap";
  } else {
    btn.disabled = true;
    btn.textContent = "✓ Sudah Diklaim Hari Ini";
    btn.className = "w-full py-3.5 rounded-2xl bg-white/10 text-slate-400 font-bold text-sm cursor-not-allowed whitespace-nowrap";
  }
}

function claimDailyReward() {
  const { canClaim, nextDayIndex } = getDailyStreakState();
  if (!canClaim) return;

  const reward = DAILY_REWARDS[nextDayIndex];
  playerState.coins = (playerState.coins || 0) + reward.coins;
  if (reward.allBoosters) {
    Object.keys(playerState.boosters).forEach((k) => {
      playerState.boosters[k] = (playerState.boosters[k] || 0) + reward.allBoosters;
    });
  } else if (reward.booster) {
    playerState.boosters[reward.booster] = (playerState.boosters[reward.booster] || 0) + reward.qty;
  }

  playerState.dailyReward = {
    lastClaimDate: getTodayDateKey(),
    streak: nextDayIndex + 1
  };

  syncToCloud();
  updateHeaderUI();
  updateBoosterUI();
  renderDailyModal();
  playWinSound();
  spawnConfetti();
}

function claimOrInspectStarChest() {
  const prog = getStarChestProgress();
  if (prog >= STAR_CHEST_GOAL) {
    playerState.claimedStarChests = (playerState.claimedStarChests || 0) + 1;
    playerState.coins = (playerState.coins || 0) + 150;
    playerState.boosters.hammer = (playerState.boosters.hammer || 0) + 1;
    playerState.boosters.bomb = (playerState.boosters.bomb || 0) + 1;
    syncToCloud();
    updateHeaderUI();
    updateBoosterUI();
    playWinSound();
    spawnConfetti();
    const chestSub = document.getElementById("homeChestSub");
    if (chestSub) chestSub.textContent = "+150 🪙 +2 Item!";
    setTimeout(updateHeaderUI, 2200);
  } else {
    playSelectSound();
    const need = STAR_CHEST_GOAL - prog;
    const chestSub = document.getElementById("homeChestSub");
    if (chestSub) {
      chestSub.textContent = `Kurang ${need} ⭐ lagi`;
      setTimeout(updateHeaderUI, 1600);
    }
  }
}

function openShopModal() {
  playSelectSound();
  renderShopModal();
  const modal = document.getElementById("shopModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeShopModal() {
  document.getElementById("shopModal").classList.add("hidden");
  document.getElementById("shopModal").classList.remove("flex");
}

function renderShopModal() {
  const coinsEl = document.getElementById("shopCoinsVal");
  const listEl = document.getElementById("shopList");
  if (coinsEl) coinsEl.textContent = (playerState.coins || 0).toLocaleString("id-ID");
  if (!listEl) return;

  const cards = Object.values(BOOSTER_DEFS).map((b) => {
    const owned = playerState.boosters[b.key] || 0;
    const canAfford = playerState.coins >= b.price;
    return `
      <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between gap-2.5">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-11 h-11 rounded-xl bg-slate-900/80 border border-white/15 flex items-center justify-center shrink-0">${b.svg}</div>
          <div class="min-w-0">
            <p class="font-extrabold text-sm text-white truncate">${b.fullName} <span class="text-xs font-bold text-slate-400 tabular-nums">(×${owned})</span></p>
            <p class="text-[11px] text-slate-400 leading-snug">${b.desc}</p>
          </div>
        </div>
        <button onclick="buyShopItem('${b.key}')" class="px-3 py-2 rounded-xl ${canAfford ? "bg-amber-400 hover:bg-amber-300 text-slate-950" : "bg-white/10 text-slate-400"} font-extrabold text-xs whitespace-nowrap shrink-0 tabular-nums transition active:scale-95">
          🪙 ${b.price}
        </button>
      </div>
    `;
  });

  const livesFull = playerState.lives >= MAX_LIVES;
  cards.push(`
    <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between gap-2.5">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-400/25 flex items-center justify-center shrink-0 text-2xl">❤️</div>
        <div class="min-w-0">
          <p class="font-extrabold text-sm text-white truncate">Isi Penuh Nyawa <span class="text-xs font-bold text-slate-400 tabular-nums">(${playerState.lives}/${MAX_LIVES})</span></p>
          <p class="text-[11px] text-slate-400 leading-snug">Pulihkan semua nyawa permainan seketika.</p>
        </div>
      </div>
      <button onclick="buyFullLives()" ${livesFull ? "disabled" : ""} class="px-3 py-2 rounded-xl ${livesFull ? "bg-white/5 text-slate-500 cursor-not-allowed" : playerState.coins >= REFILL_LIVES_COST ? "bg-rose-500 hover:bg-rose-400 text-white" : "bg-white/10 text-slate-400"} font-extrabold text-xs whitespace-nowrap shrink-0 tabular-nums transition active:scale-95">
        ${livesFull ? "Penuh" : `🪙 ${REFILL_LIVES_COST}`}
      </button>
    </div>
  `);

  listEl.innerHTML = cards.join("");
}

function buyShopItem(key) {
  const def = BOOSTER_DEFS[key];
  if (!def) return;
  if (playerState.coins < def.price) {
    playInvalidSwapSound();
    return;
  }
  playerState.coins -= def.price;
  playerState.boosters[key] = (playerState.boosters[key] || 0) + 1;
  syncToCloud();
  updateHeaderUI();
  updateBoosterUI();
  renderShopModal();
  playSpecialSpawnSound();
}

function openLivesModal() {
  syncLivesRegen();
  updateLivesModalUI();
  const modal = document.getElementById("livesModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeLivesModal() {
  document.getElementById("livesModal").classList.add("hidden");
  document.getElementById("livesModal").classList.remove("flex");
}

function updateLivesModalUI() {
  const titleEl = document.getElementById("livesModalTitle");
  const subEl = document.getElementById("livesModalSub");
  const btn = document.getElementById("refillLivesBtn");
  if (!titleEl || !subEl || !btn) return;

  if (playerState.lives >= MAX_LIVES) {
    titleEl.textContent = "Nyawa Penuh";
    subEl.textContent = `${MAX_LIVES} / ${MAX_LIVES} Nyawa tersedia. Siap bermain!`;
    btn.disabled = true;
    btn.textContent = "Sudah Penuh";
    btn.className = "flex-1 py-3 rounded-xl bg-white/10 text-slate-400 font-bold text-sm cursor-not-allowed whitespace-nowrap";
  } else {
    titleEl.textContent = playerState.lives <= 0 ? "Nyawa Habis!" : "Isi Nyawa";
    subEl.textContent = `${playerState.lives} / ${MAX_LIVES} Nyawa · +1 lagi dalam ${formatLifeTimerText()}`;
    btn.disabled = false;
    btn.textContent = `Isi Penuh (${REFILL_LIVES_COST} 🪙)`;
    btn.className = "flex-1 py-3 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 hover:brightness-110 font-bold text-sm shadow-lg transition active:scale-95 whitespace-nowrap tabular-nums";
  }
}

function buyFullLives() {
  if (playerState.lives >= MAX_LIVES) return;
  if (playerState.coins < REFILL_LIVES_COST) {
    playInvalidSwapSound();
    closeLivesModal();
    openShopModal();
    return;
  }
  playerState.coins -= REFILL_LIVES_COST;
  playerState.lives = MAX_LIVES;
  playerState.lastLifeTs = Date.now();
  syncToCloud();
  updateHeaderUI();
  updateLivesModalUI();
  renderShopModal();
  playWinSound();
  closeLivesModal();
}

// ==========================================
// BOTTOM BAR BOOSTER GAMEPLAY
// ==========================================
function updateBoosterUI() {
  const bar = document.getElementById("boosterBar");
  const promptEl = document.getElementById("boosterPrompt");
  const promptTextEl = document.getElementById("boosterPromptText");
  const trayEl = document.getElementById("boardTray");
  if (!bar) return;

  bar.innerHTML = Object.values(BOOSTER_DEFS)
    .map((b) => {
      const qty = playerState.boosters?.[b.key] || 0;
      const isActive = activeBooster === b.key;
      return `
        <button onclick="onBoosterClick('${b.key}')" class="booster-btn ${isActive ? "booster-btn-active" : "bg-white/10 hover:bg-white/15 border-white/15"} border rounded-xl py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 min-h-[54px]">
          <div class="relative flex items-center justify-center">
            ${b.svg}
          </div>
          <span class="text-[11px] font-bold text-slate-100 leading-none whitespace-nowrap">${b.name}</span>
          <span class="absolute -top-1.5 -right-1 min-w-[20px] h-[20px] px-1 rounded-full ${qty > 0 ? "bg-indigo-600 border-indigo-300/60 text-white" : "bg-amber-400 border-amber-200 text-slate-950"} border text-[10px] font-black flex items-center justify-center shadow tabular-nums">
            ${qty > 0 ? qty : "+"}
          </span>
        </button>
      `;
    })
    .join("");

  if (trayEl) {
    trayEl.classList.toggle("board-booster-armed", Boolean(activeBooster));
  }

  if (promptEl && promptTextEl) {
    if (activeBooster) {
      if (activeBooster === "hammer") {
        promptTextEl.textContent = "🔨 Ketuk 1 permata atau rintangan untuk dihancurkan";
      } else if (activeBooster === "glove") {
        promptTextEl.textContent = boosterSwapFirst
          ? "🧤 Sekarang ketuk permata di sebelahnya untuk ditukar"
          : "🧤 Ketuk permata pertama yang ingin ditukar bebas";
      } else if (activeBooster === "bomb") {
        promptTextEl.textContent = "🌈 Ketuk 1 warna permata untuk diledakkan semua";
      }
      promptEl.classList.remove("hidden");
      promptEl.classList.add("flex");
    } else {
      promptEl.classList.add("hidden");
      promptEl.classList.remove("flex");
    }
  }
}

function cancelActiveBooster() {
  activeBooster = null;
  boosterSwapFirst = null;
  updateBoosterUI();
  updateSelectionAndHintDOM();
}

function onBoosterClick(key) {
  if (isAnimating || moves <= 0) return;

  if (activeBooster === key) {
    cancelActiveBooster();
    playSelectSound();
    return;
  }

  const qty = playerState.boosters?.[key] || 0;
  if (qty <= 0) {
    openShopModal();
    return;
  }

  if (key === "shuffle") {
    activeBooster = null;
    boosterSwapFirst = null;
    playerState.boosters.shuffle = Math.max(0, qty - 1);
    syncToCloud();
    updateBoosterUI();
    playSpecialSpawnSound();
    showCombo("ACAK PAPAN! 🔀");
    shuffleBoard(true);
    syncBoardDOM({ shuffleMode: true });
    saveBoardSession();
    clearHint();
    scheduleHint();
    return;
  }

  selectedTile = null;
  boosterSwapFirst = null;
  activeBooster = key;
  playSelectSound();
  updateBoosterUI();
  updateSelectionAndHintDOM();
}

async function handleBoosterTileClick(r, c) {
  if (!activeBooster || isAnimating || moves <= 0) return;
  const runId = activeRunId;

  if (activeBooster === "hammer") {
    if (!isValidCell(r, c)) {
      playInvalidSwapSound();
      return;
    }
    playerState.boosters.hammer = Math.max(0, (playerState.boosters.hammer || 0) - 1);
    cancelActiveBooster();
    syncToCloud();
    updateBoosterUI();

    isAnimating = true;
    clearHint();
    const cell = board[r][c];
    spawnShockwave(r, c, "#facc15", 2.0);
    triggerBoardShake();

    if (isObstacleType(cell.type)) {
      playCrackSound();
      playExplosionSound();
      const def = OBSTACLE_DEFS[String(cell.type)];
      cell.hp = (cell.hp || 1) - 1;
      const obsPts = cell.hp > 0 ? getObstacleHitPoints(35) : getObstacleDestroyPoints(def.points);
      spawnParticles(r, c, def.color, cell.hp > 0 ? `RETAK! +${obsPts}` : `+${obsPts.toLocaleString("id-ID")}`, 10);

      if (cell.hp > 0) {
        cell.justHit = true;
        score += obsPts;
        updateMissionUI();
        syncBoardDOM();
        await sleep(215);
      } else {
        const obsSvg = buildObstacleSvg(cell.type, 1);
        flyCollectToHud(r, c, obsSvg);
        cell.ice = false;
        cell.jelly = false;
        cell.special = null;
        cell.destroying = true;
        score += obsPts;
        updateMissionUI();
        syncBoardDOM();
        await sleep(215);
        if (runId !== activeRunId) return;
        cell.destroying = false;
        cell.type = null;
        cell.special = null;
        cell.uid = null;
        cell.hp = 0;
        await applyGravityAndCascade(1, runId);
      }
      if (runId !== activeRunId) return;
      await finishTurn(runId);
      return;
    }

    playExplosionSound();
    await destroySetWithChainReaction(new Set([`${r},${c}`]), 1, runId);
    if (runId !== activeRunId) return;
    await applyGravityAndCascade(2, runId);
    if (runId !== activeRunId) return;
    await finishTurn(runId);
    return;
  }

  if (activeBooster === "bomb") {
    if (!isSwappableCell(r, c)) {
      playInvalidSwapSound();
      return;
    }
    const targetType = board[r][c].type;
    playerState.boosters.bomb = Math.max(0, (playerState.boosters.bomb || 0) - 1);
    cancelActiveBooster();
    syncToCloud();
    updateBoosterUI();

    isAnimating = true;
    clearHint();
    playColorBombSound();
    spawnShockwave(r, c, "#e879f9", 2.4);

    const beamColor = PARTICLE_COLORS[targetType] || "#ec4899";
    const toDestroy = new Set();
    for (let rr = 0; rr < BOARD_SIZE; rr++) {
      for (let cc = 0; cc < BOARD_SIZE; cc++) {
        if (board[rr][cc]?.type === targetType) {
          spawnColorZapBeam(r, c, rr, cc, beamColor);
          toDestroy.add(`${rr},${cc}`);
        }
      }
    }
    await sleep(160);
    if (runId !== activeRunId) return;
    await destroySetWithChainReaction(toDestroy, 1, runId);
    if (runId !== activeRunId) return;
    await applyGravityAndCascade(2, runId);
    if (runId !== activeRunId) return;
    await finishTurn(runId);
    return;
  }

  if (activeBooster === "glove") {
    if (!isSwappableCell(r, c)) {
      playInvalidSwapSound();
      return;
    }
    if (!boosterSwapFirst) {
      boosterSwapFirst = { r, c };
      playSelectSound();
      updateBoosterUI();
      updateSelectionAndHintDOM();
      return;
    }
    if (boosterSwapFirst.r === r && boosterSwapFirst.c === c) {
      boosterSwapFirst = null;
      updateBoosterUI();
      updateSelectionAndHintDOM();
      return;
    }
    const isAdj = Math.abs(boosterSwapFirst.r - r) + Math.abs(boosterSwapFirst.c - c) === 1;
    if (!isAdj) {
      boosterSwapFirst = { r, c };
      playSelectSound();
      updateBoosterUI();
      updateSelectionAndHintDOM();
      return;
    }

    const r1 = boosterSwapFirst.r;
    const c1 = boosterSwapFirst.c;
    playerState.boosters.glove = Math.max(0, (playerState.boosters.glove || 0) - 1);
    cancelActiveBooster();
    syncToCloud();
    updateBoosterUI();

    isAnimating = true;
    clearHint();
    playSwapSound();
    swapData(r1, c1, r, c);
    spawnParticles((r1 + r) / 2, (c1 + c) / 2, "#38bdf8", null, 6);
    syncBoardDOM({ swapMode: true });
    await sleep(220);
    if (runId !== activeRunId) return;

    const comboHandled = await handleSpecialSwapCombo(r1, c1, r, c, board[r1][c1], board[r][c], runId);
    if (runId !== activeRunId) return;
    if (comboHandled) {
      await applyGravityAndCascade(2, runId);
      if (runId !== activeRunId) return;
      await finishTurn(runId);
      return;
    }

    const matchData = analyzeMatches();
    if (matchData.cells.length > 0) {
      await processMatchesCascade(matchData, 1, runId);
      if (runId !== activeRunId) return;
    }
    await finishTurn(runId);
  }
}

function updateHeaderUI() {
  syncLivesRegen();
  const highStr = playerState.highScore.toLocaleString("id-ID");
  document.getElementById("highScore").textContent = highStr;
  document.getElementById("homeHighScore").textContent = highStr;
  document.getElementById("homeLevelDisplay").textContent = playerState.unlockedLevel;

  const totalStars = getTotalStars();
  const starsEl = document.getElementById("homeTotalStars");
  if (starsEl) starsEl.textContent = `${totalStars} ⭐`;

  const coinsStr = (playerState.coins || 0).toLocaleString("id-ID");
  const homeCoinsEl = document.getElementById("homeCoinsVal");
  const gameCoinsEl = document.getElementById("gameCoinsVal");
  const shopCoinsEl = document.getElementById("shopCoinsVal");
  if (homeCoinsEl) homeCoinsEl.textContent = coinsStr;
  if (gameCoinsEl) gameCoinsEl.textContent = coinsStr;
  if (shopCoinsEl) shopCoinsEl.textContent = coinsStr;

  const livesEl = document.getElementById("homeLivesVal");
  const livesTimerEl = document.getElementById("homeLivesTimer");
  if (livesEl) livesEl.textContent = playerState.lives;
  if (livesTimerEl) {
    if (playerState.lives < MAX_LIVES) {
      livesTimerEl.textContent = formatLifeTimerText();
      livesTimerEl.classList.remove("hidden");
    } else {
      livesTimerEl.classList.add("hidden");
    }
  }

  const dailyBtn = document.getElementById("homeDailyBtn");
  const dailySub = document.getElementById("homeDailySub");
  const dailyState = getDailyStreakState();
  if (dailySub && dailyBtn) {
    if (dailyState.canClaim) {
      dailySub.textContent = `Hari ${dailyState.nextDayIndex + 1} · Klaim!`;
      dailySub.className = "text-[10px] font-extrabold text-amber-300 whitespace-nowrap tabular-nums";
      dailyBtn.classList.add("border-amber-400/50", "bg-amber-400/10");
    } else {
      dailySub.textContent = "Sudah Diklaim";
      dailySub.className = "text-[10px] font-bold text-slate-400 whitespace-nowrap";
      dailyBtn.classList.remove("border-amber-400/50", "bg-amber-400/10");
    }
  }

  const chestBtn = document.getElementById("homeChestBtn");
  const chestSub = document.getElementById("homeChestSub");
  const chestProg = getStarChestProgress();
  if (chestSub && chestBtn) {
    if (chestProg >= STAR_CHEST_GOAL) {
      chestSub.textContent = "Siap Buka!";
      chestSub.className = "text-[10px] font-extrabold text-emerald-300 whitespace-nowrap";
      chestBtn.classList.add("border-emerald-400/50", "bg-emerald-500/10");
    } else {
      chestSub.textContent = `${chestProg} / ${STAR_CHEST_GOAL} ⭐`;
      chestSub.className = "text-[10px] font-bold text-sky-300 whitespace-nowrap tabular-nums";
      chestBtn.classList.remove("border-emerald-400/50", "bg-emerald-500/10");
    }
  }

  const authLabel = document.getElementById("authBtnLabel");
  const statusEl = document.getElementById("syncStatus");

  if (playerState.username) {
    authLabel.textContent = `@${playerState.username}`;
    statusEl.textContent = `Halo, @${playerState.username}`;
    statusEl.className = "text-xs text-emerald-400 mt-1 font-semibold";
  } else {
    authLabel.textContent = "Login";
    statusEl.textContent = "Main sebagai Tamu";
    statusEl.className = "text-xs text-slate-400 mt-1";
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
// MODAL LEADERBOARD (GOOGLE APPS SCRIPT - ON DEMAND) & MODAL AUTH
// ==========================================
const LEADERBOARD_CACHE_TTL_MS = 60 * 1000;
const LEADERBOARD_REFRESH_COOLDOWN_MS = 15 * 1000;

let leaderboardEntries = [];
let leaderboardSortKey = "highScore";
let leaderboardLoading = false;
let leaderboardError = "";
let leaderboardFetchedAt = 0;
let leaderboardFetchPromise = null;

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sumStarsMap(rawMap) {
  if (!rawMap) return 0;
  let obj = rawMap;
  if (typeof obj === "string") {
    try {
      obj = JSON.parse(obj);
    } catch (e) {
      return 0;
    }
  }
  if (!obj || typeof obj !== "object") return 0;
  return Object.values(obj).reduce((sum, v) => sum + Math.max(0, Math.min(3, Number(v) || 0)), 0);
}

function computeStarsFromScores(rawScores) {
  if (!rawScores) return 0;
  let obj = rawScores;
  if (typeof obj === "string") {
    try {
      obj = JSON.parse(obj);
    } catch (e) {
      return 0;
    }
  }
  if (!obj || typeof obj !== "object") return 0;
  let total = 0;
  Object.entries(obj).forEach(([lvlStr, sc]) => {
    const lNum = Number(lvlStr);
    const scoreNum = Number(sc) || 0;
    if (lNum > 0 && scoreNum > 0) {
      total += calculateStars(scoreNum, lNum, getLevelConfig(lNum));
    }
  });
  return total;
}

function normalizeGasLeaderboardRows(rawRows) {
  if (!Array.isArray(rawRows)) return [];
  return rawRows
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const username = String(item.username || item.name || "").trim();
      if (!username) return null;
      const unlockedLevel = Math.max(1, Number(item.unlockedLevel ?? item.level ?? 1) || 1);
      const highScore = Math.max(0, Number(item.highScore ?? item.high_score ?? 0) || 0);
      const explicitStars = Number(item.totalStars ?? item.total_stars);
      let totalStars = 0;
      if (Number.isFinite(explicitStars) && explicitStars >= 0) {
        totalStars = Math.floor(explicitStars);
      } else if (item.level_stars || item.levelStars) {
        totalStars = sumStarsMap(item.level_stars ?? item.levelStars);
      } else if (item.level_scores || item.levelScores) {
        totalStars = computeStarsFromScores(item.level_scores ?? item.levelScores);
      }
      return {
        username,
        unlockedLevel,
        highScore,
        totalStars
      };
    })
    .filter(Boolean);
}

function getSortedLeaderboardEntries() {
  const list = leaderboardEntries.slice();
  list.sort((a, b) => {
    if (leaderboardSortKey === "unlockedLevel") {
      return (
        b.unlockedLevel - a.unlockedLevel ||
        b.totalStars - a.totalStars ||
        b.highScore - a.highScore
      );
    }
    if (leaderboardSortKey === "totalStars") {
      return (
        b.totalStars - a.totalStars ||
        b.unlockedLevel - a.unlockedLevel ||
        b.highScore - a.highScore
      );
    }
    return (
      b.highScore - a.highScore ||
      b.unlockedLevel - a.unlockedLevel ||
      b.totalStars - a.totalStars
    );
  });
  return list;
}

function setLeaderboardTab(sortKey) {
  leaderboardSortKey = sortKey;
  const tabs = [
    { id: "lbTabScore", key: "highScore" },
    { id: "lbTabLevel", key: "unlockedLevel" },
    { id: "lbTabStars", key: "totalStars" }
  ];
  tabs.forEach((t) => {
    const btn = document.getElementById(t.id);
    if (!btn) return;
    if (t.key === sortKey) {
      btn.className = "py-1.5 rounded-xl text-[11px] font-extrabold bg-amber-400 text-slate-950 transition";
    } else {
      btn.className = "py-1.5 rounded-xl text-[11px] font-extrabold text-slate-300 hover:text-white transition";
    }
  });
  renderLeaderboardModal();
}

function openAuthFromLeaderboard() {
  closeLeaderboardModal();
  openAuthModal();
}

async function fetchGasLeaderboard() {
  if (GAS_URL.includes("MASUKKAN_URL")) {
    throw new Error("NOT_CONFIGURED");
  }
  const res = await fetch(GAS_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      action: "leaderboard",
      limit: 50
    })
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error("ENDPOINT_NOT_READY");
  }
  if (!data || data.status === "error") {
    throw new Error(data?.message || "ENDPOINT_NOT_READY");
  }
  const rows = data.leaderboard || data.users || data.data || [];
  return normalizeGasLeaderboardRows(rows);
}

async function refreshLeaderboard(isManualRefresh = false) {
  const modal = document.getElementById("leaderboardModal");
  const now = Date.now();

  // Hemat kuota: jika sudah ada fetch berjalan, pakai yang sedang berjalan
  if (leaderboardFetchPromise) {
    return leaderboardFetchPromise;
  }

  // Hemat kuota: saat modal dibuka ulang < 60 detik, gunakan cache lokal diam-diam
  if (!isManualRefresh && leaderboardFetchedAt > 0 && now - leaderboardFetchedAt < LEADERBOARD_CACHE_TTL_MS && !leaderboardError) {
    renderLeaderboardModal();
    return;
  }

  // Anti-spam tombol refresh manual (cooldown 15 detik diam-diam)
  if (isManualRefresh && leaderboardFetchedAt > 0 && now - leaderboardFetchedAt < LEADERBOARD_REFRESH_COOLDOWN_MS) {
    renderLeaderboardModal();
    return;
  }

  leaderboardLoading = true;
  leaderboardError = "";
  if (modal && !modal.classList.contains("hidden")) {
    renderLeaderboardModal();
  }

  leaderboardFetchPromise = (async () => {
    try {
      // Pastikan progres terbaru tersimpan dulu kalau ada pending sync
      if (hasPendingCloudSync && playerState.username && playerState.passwordHash) {
        await flushCloudSync(false);
      }
      leaderboardEntries = await fetchGasLeaderboard();
      leaderboardFetchedAt = Date.now();
    } catch (err) {
      if (err && err.message === "ENDPOINT_NOT_READY") {
        leaderboardError = "Endpoint 'leaderboard' belum aktif di Google Apps Script kamu.";
      } else {
        leaderboardError = "Gagal memuat peringkat pemain. Periksa koneksi internet.";
      }
    } finally {
      leaderboardLoading = false;
      leaderboardFetchPromise = null;
      renderLeaderboardModal();
    }
  })();

  return leaderboardFetchPromise;
}

function renderLeaderboardModal() {
  const sorted = getSortedLeaderboardEntries();
  const currentUsername = (playerState.username || "").trim().toLowerCase();
  const selfIdx = currentUsername
    ? sorted.findIndex((e) => e.username.toLowerCase() === currentUsername)
    : -1;

  const selfNameEl = document.getElementById("lbSelfName");
  const selfStatsEl = document.getElementById("lbSelfStats");
  const selfBadgeEl = document.getElementById("lbSelfRankBadge");
  const authHintEl = document.getElementById("lbAuthHint");
  const accountBtnEl = document.getElementById("lbAccountBtn");

  if (selfNameEl) {
    selfNameEl.textContent = playerState.username ? `@${playerState.username}` : "Pemain Tamu";
  }
  if (selfStatsEl) {
    selfStatsEl.textContent = `Lv ${playerState.unlockedLevel} • ${getTotalStars()} ⭐ • Rekor ${Number(playerState.highScore || 0).toLocaleString("id-ID")}`;
  }

  if (selfBadgeEl) {
    if (playerState.username && selfIdx >= 0) {
      selfBadgeEl.textContent = `Peringkat #${selfIdx + 1}`;
      selfBadgeEl.className = "px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-[11px] font-extrabold text-emerald-300 tabular-nums shrink-0";
    } else if (playerState.username) {
      selfBadgeEl.textContent = "Akun Cloud";
      selfBadgeEl.className = "px-2.5 py-1 rounded-xl bg-sky-500/20 border border-sky-400/40 text-[11px] font-extrabold text-sky-300 tabular-nums shrink-0";
    } else {
      selfBadgeEl.textContent = "Tamu";
      selfBadgeEl.className = "px-2.5 py-1 rounded-xl bg-amber-400/15 border border-amber-400/30 text-[11px] font-extrabold text-amber-300 tabular-nums shrink-0";
    }
  }

  if (authHintEl && accountBtnEl) {
    if (playerState.username) {
      authHintEl.textContent = `✓ Terhubung ke akun @${playerState.username}`;
      authHintEl.className = "text-[11px] text-emerald-300 leading-snug truncate";
      accountBtnEl.textContent = "Akun";
      accountBtnEl.className = "px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-[11px] font-bold transition active:scale-95 whitespace-nowrap shrink-0";
    } else {
      authHintEl.textContent = "Login atau daftar akun agar skor & peringkatmu tersimpan.";
      authHintEl.className = "text-[11px] text-slate-400 leading-snug";
      accountBtnEl.textContent = "Login / Daftar";
      accountBtnEl.className = "px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-extrabold transition active:scale-95 whitespace-nowrap shrink-0";
    }
  }

  const listEl = document.getElementById("leaderboardList");
  if (!listEl) return;

  if (leaderboardLoading) {
    listEl.innerHTML = `<div class="py-10 text-center text-xs text-slate-400 font-semibold">Memuat peringkat pemain...</div>`;
    return;
  }

  if (leaderboardError) {
    listEl.innerHTML = `<div class="py-8 px-4 text-center space-y-2">
      <p class="text-xs text-rose-400 font-semibold">${escapeHtml(leaderboardError)}</p>
      <button onclick="refreshLeaderboard(true)" class="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition">Coba Lagi</button>
    </div>`;
    return;
  }

  if (!sorted.length) {
    listEl.innerHTML = `<div class="py-10 px-4 text-center space-y-1.5">
      <p class="text-2xl">🏆</p>
      <p class="text-xs font-bold text-slate-200">Belum ada data peringkat</p>
      <p class="text-[11px] text-slate-400">Daftar atau login akun MyGame untuk masuk ke peringkat pemain!</p>
    </div>`;
    return;
  }

  listEl.innerHTML = sorted
    .map((entry, idx) => {
      const rank = idx + 1;
      const isSelf = !!(currentUsername && entry.username.toLowerCase() === currentUsername);
      const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : `#${rank}`;
      const rowBg = isSelf
        ? "bg-indigo-500/20 border-indigo-400/50"
        : rank === 1
        ? "bg-amber-400/12 border-amber-400/35"
        : rank === 2
        ? "bg-slate-300/10 border-slate-300/25"
        : rank === 3
        ? "bg-orange-400/10 border-orange-400/25"
        : "bg-white/5 border-white/10";
      const safeName = escapeHtml(`@${entry.username}`);
      const initial = escapeHtml(entry.username.charAt(0).toUpperCase() || "P");

      let primaryMetric = `${entry.highScore.toLocaleString("id-ID")}`;
      let metricLabel = "Skor";
      if (leaderboardSortKey === "unlockedLevel") {
        primaryMetric = `Lv ${entry.unlockedLevel}`;
        metricLabel = `${entry.highScore.toLocaleString("id-ID")} pts`;
      } else if (leaderboardSortKey === "totalStars") {
        primaryMetric = `${entry.totalStars} ⭐`;
        metricLabel = `Lv ${entry.unlockedLevel}`;
      }

      return `<div class="p-2.5 rounded-2xl border ${rowBg} flex items-center justify-between gap-2.5">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-7 text-center font-extrabold ${rank <= 3 ? "text-base" : "text-xs text-slate-400"} tabular-nums shrink-0">${medal}</span>
          <div class="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-extrabold text-white shrink-0">${initial}</div>
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-white truncate">${safeName}${isSelf ? ' <span class="text-indigo-300">(Kamu)</span>' : ""}</p>
            <p class="text-[10px] text-slate-400 tabular-nums truncate">Lv ${entry.unlockedLevel} • ${entry.totalStars} ⭐</p>
          </div>
        </div>
        <div class="text-right shrink-0 tabular-nums">
          <p class="text-xs sm:text-sm font-extrabold text-amber-300 leading-tight">${primaryMetric}</p>
          <p class="text-[10px] text-slate-400 leading-tight">${metricLabel}</p>
        </div>
      </div>`;
    })
    .join("");
}

function openLeaderboardModal() {
  playSelectSound();
  const modal = document.getElementById("leaderboardModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  setLeaderboardTab(leaderboardSortKey);
  refreshLeaderboard(false);
}

function closeLeaderboardModal() {
  document.getElementById("leaderboardModal").classList.add("hidden");
  document.getElementById("leaderboardModal").classList.remove("flex");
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
        local_level_scores: playerState.levelScores,
        coins: playerState.coins,
        lives: playerState.lives,
        last_life_ts: playerState.lastLifeTs,
        boosters: playerState.boosters,
        daily_reward: playerState.dailyReward,
        claimed_star_chests: playerState.claimedStarChests,
        level_stars: playerState.levelStars
      })
    });
    const data = await res.json();

    if (data.status === "success") {
      const prevUnlocked = playerState.unlockedLevel || 1;
      playerState.username = data.user.username;
      playerState.passwordHash = passwordHash;
      applyCloudUserSnapshot(data.user);

      if ((playerState.unlockedLevel || 1) > prevUnlocked) {
        clearBoardSession();
      }
      currentLevel = playerState.unlockedLevel || 1;

      document.getElementById("authPass").value = "";
      saveLocalState();
      updateHeaderUI();
      updateBoosterUI();
      updateHintButtonUI();
      leaderboardFetchedAt = 0;
      closeAuthModal();
      const gameScreen = document.getElementById("gameScreen");
      if (gameScreen && !gameScreen.classList.contains("hidden")) {
        startLevel(currentLevel);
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

  const availW = Math.max(160, Math.floor(rect.width - 12));
  const availH = Math.max(160, Math.floor(rect.height - 12));

  let boardW, boardH;
  if (availH >= availW) {
    boardW = availW;
    boardH = Math.min(availH, Math.round(availW * 1.25));
  } else {
    boardH = availH;
    boardW = Math.min(availW, Math.round(availH * 1.15));
  }

  boardW = Math.max(160, Math.min(boardW, 760));
  boardH = Math.max(160, Math.min(boardH, 760));
  cachedBoardSize = Math.min(boardW, boardH);

  document.documentElement.style.setProperty("--board-w", `${boardW}px`);
  document.documentElement.style.setProperty("--board-h", `${boardH}px`);
  document.documentElement.style.setProperty("--board-size", `${cachedBoardSize}px`);
  invalidateLayoutCache();
  resizeFxCanvas();
}

if (typeof ResizeObserver !== "undefined") {
  const wrapperEl = document.getElementById("boardWrapper");
  if (wrapperEl) {
    const boardRo = new ResizeObserver(() => resizeBoardToFit());
    boardRo.observe(wrapperEl);
  }
}

window.addEventListener("resize", resizeBoardToFit);
window.addEventListener("load", () => {
  resizeBoardToFit();
  resizeFxCanvas();
});
window.addEventListener("scroll", invalidateLayoutCache, true);
window.addEventListener("orientationchange", () => setTimeout(resizeBoardToFit, 120));

function showGameScreen() {
  document.getElementById("homeScreen").classList.add("hidden");
  const gameScreen = document.getElementById("gameScreen");
  gameScreen.classList.remove("hidden");
  gameScreen.classList.add("flex");
  invalidateLayoutCache();
  requestAnimationFrame(resizeBoardToFit);
}

function enterGameFromHome() {
  syncLivesRegen();
  const savedSession = localStorage.getItem("mygame_active_board_v1");
  let hasActiveBoard = false;
  if (savedSession) {
    try {
      const s = JSON.parse(savedSession);
      if (s && s.board && s.moves > 0 && (Number(s.currentLevel) || 1) >= (playerState.unlockedLevel || 1)) hasActiveBoard = true;
    } catch (e) {}
  }
  if (!hasActiveBoard && playerState.lives <= 0) {
    openLivesModal();
    return;
  }
  playSelectSound();
  showGameScreen();
  resumeOrStartLevel();
}

function backToHome() {
  activeRunId++;
  isAnimating = false;
  cancelActiveBooster();
  finalizePendingBoardStateSync();
  saveBoardSession();
  clearHint();
  document.getElementById("gameScreen").classList.add("hidden");
  document.getElementById("gameScreen").classList.remove("flex");
  document.getElementById("homeScreen").classList.remove("hidden");
  updateHeaderUI();
}

setInterval(() => {
  if (playerState.lives < MAX_LIVES) {
    syncLivesRegen();
    updateHeaderUI();
    const livesModal = document.getElementById("livesModal");
    if (livesModal && !livesModal.classList.contains("hidden")) {
      updateLivesModalUI();
    }
  }
}, 1000);

// ==========================================
// DOWNLOAD APLIKASI ANDROID (APK)
// ==========================================
function normalizeApkUrl(raw) {
  const input = String(raw || "").trim();
  if (!input) return "";

  if (/^https?:\/\//i.test(input)) {
    const ghMatch = input.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/.*)?$/i);
    if (ghMatch && !input.includes("/releases/download/") && !/\.apk(\?|$)/i.test(input)) {
      return `https://github.com/${ghMatch[1]}/${ghMatch[2]}/releases/download/latest-apk/MyGame.apk`;
    }
    return input;
  }

  const shortRepo = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortRepo) {
    return `https://github.com/${shortRepo[1]}/${shortRepo[2]}/releases/download/latest-apk/MyGame.apk`;
  }

  return "";
}

function resolveAndroidApkUrl() {
  if (typeof location !== "undefined" && location.hostname && !location.hostname.endsWith(".github.io") && /^https?:$/i.test(location.protocol)) {
    return "/download-apk";
  }

  const configured = normalizeApkUrl(ANDROID_APK_URL);
  if (configured) return configured;

  try {
    const saved = normalizeApkUrl(localStorage.getItem("mygame_custom_apk_url") || "");
    if (saved) return saved;
  } catch (e) {}

  if (typeof location !== "undefined" && location.hostname && location.hostname.endsWith(".github.io")) {
    const owner = location.hostname.split(".")[0];
    const repo = location.pathname.split("/").filter(Boolean)[0];
    if (owner && repo) {
      return `https://github.com/${owner}/${repo}/releases/download/latest-apk/MyGame.apk`;
    }
  }

  return "";
}

function triggerApkDownload(url) {
  const a = document.createElement("a");
  a.href = url;
  a.setAttribute("download", "MyGame.apk");
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function openApkModal() {
  const modal = document.getElementById("apkDownloadModal");
  const input = document.getElementById("apkRepoInput");
  const feedback = document.getElementById("apkModalFeedback");
  const pwaBtn = document.getElementById("apkPwaFallbackBtn");
  if (!modal) return;

  if (input) {
    try {
      input.value = localStorage.getItem("mygame_custom_apk_url") || ANDROID_APK_URL || "";
    } catch (e) {
      input.value = ANDROID_APK_URL || "";
    }
  }
  if (feedback) {
    feedback.textContent = "";
    feedback.classList.add("hidden");
  }
  if (pwaBtn) {
    pwaBtn.classList.toggle("hidden", !deferredPrompt);
  }

  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeApkModal() {
  const modal = document.getElementById("apkDownloadModal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function handleDownloadApkClick() {
  playSelectSound();
  const resolved = resolveAndroidApkUrl();
  if (resolved) {
    triggerApkDownload(resolved);
    return;
  }
  openApkModal();
}

function saveAndDownloadCustomApk() {
  const input = document.getElementById("apkRepoInput");
  const feedback = document.getElementById("apkModalFeedback");
  const normalized = normalizeApkUrl(input ? input.value : "");

  if (!normalized) {
    if (feedback) {
      feedback.textContent = "Masukkan link repo GitHub (mis. https://github.com/user/repo) atau link .apk yang valid.";
      feedback.classList.remove("hidden");
    }
    return;
  }

  try {
    localStorage.setItem("mygame_custom_apk_url", normalized);
  } catch (e) {}

  if (feedback) feedback.classList.add("hidden");
  closeApkModal();
  triggerApkDownload(normalized);
}

async function installPWAFromModal() {
  closeApkModal();
  await installPWA();
}

window.__MYGAME_V4_READY__ = true;
loadLocalState();

try {
  if (new URLSearchParams(location.search).get("apk") === "setup") {
    openApkModal();
  }
} catch (e) {}



