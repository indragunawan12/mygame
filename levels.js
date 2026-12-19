// ==========================================
// KONFIGURASI LEVEL CUSTOM (TAMBAH LEVEL DI SINI)
// ==========================================
// Tipe Misi (type):
// 'score'   -> Capai target skor
// 'ice'     -> Hancurkan semua blok es (frosting)
// 'collect' -> Kumpulkan jenis permen tertentu
// 'jelly'   -> Bersihkan semua ubin jelly emas di papan

const CUSTOM_LEVELS = {
  1: {
    name: "Pemanasan Manis",
    moves: 24,
    candyTypes: 4,
    type: "score",
    targetScore: 1200,
    holes: []
  },
  2: {
    name: "Pecahkan Es!",
    moves: 26,
    candyTypes: 4,
    type: "ice",
    iceCount: 6,
    holes: [[0,0], [0,7], [7,0], [7,7]]
  },
  3: {
    name: "Panen Hati Merah",
    moves: 26,
    candyTypes: 5,
    type: "collect",
    targetCandy: 0, // 0: Hati Merah, 1: Heksagon Kuning, 2: Zamrud Hijau, 3: Safir Biru, 4: Berlian Ungu, 5: Bintang Oranye
    targetCandyCount: 14,
    holes: [[3,3], [3,4], [4,3], [4,4]]
  },
  4: {
    name: "Lantai Jelly Emas",
    moves: 28,
    candyTypes: 5,
    type: "jelly",
    jellyCount: 10,
    holes: []
  }
  // Tinggal copy-paste blok angka 5, 6, dst. kalau mau nambah level manual!
};

// Generator otomatis jika player sudah melewati semua CUSTOM_LEVELS
function getLevelConfig(lvl) {
  if (CUSTOM_LEVELS[lvl]) {
    return { level: lvl, ...CUSTOM_LEVELS[lvl] };
  }

  const missionPool = ["score", "ice", "collect", "jelly"];
  const missionType = missionPool[lvl % missionPool.length];
  const layoutType = lvl % 4;
  const candyCount = lvl <= 14 ? 5 : (lvl % 3 === 0 ? 6 : 5);
  const baseMoves = Math.max(24, 28 - Math.floor(lvl / 25));

  let holes = [];
  if (layoutType === 1) holes = [[0,0],[0,7],[7,0],[7,7]];
  else if (layoutType === 2) holes = [[3,3],[3,4],[4,3],[4,4]];
  else if (layoutType === 3) holes = [[0,0],[0,1],[1,0],[0,6],[0,7],[1,7],[6,0],[7,0],[7,1],[6,7],[7,6],[7,7]];

  return {
    level: lvl,
    name: `Tantangan #${lvl}`,
    moves: baseMoves,
    candyTypes: candyCount,
    holes,
    type: missionType,
    targetScore: Math.round(((1000 + (lvl - 1) * 320) * (1 + Math.max(0, lvl - 1) * 0.08)) / 50) * 50,
    targetCandy: lvl % candyCount,
    targetCandyCount: Math.min(28, 12 + Math.floor(lvl * 0.7)),
    iceCount: missionType === "ice" ? Math.min(12, 5 + Math.floor(lvl * 0.5)) : 0,
    jellyCount: missionType === "jelly" ? Math.min(14, 6 + Math.floor(lvl * 0.55)) : 0
  };
}
