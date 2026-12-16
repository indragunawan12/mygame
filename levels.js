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
    moves: 22,
    candyTypes: 5,
    type: "score",
    targetScore: 1200,
    holes: []
  },
  2: {
    name: "Pecahkan Es!",
    moves: 24,
    candyTypes: 5,
    type: "ice",
    iceCount: 8,
    holes: [[0,0], [0,7], [7,0], [7,7]]
  },
  3: {
    name: "Panen Hati Merah",
    moves: 22,
    candyTypes: 5,
    type: "collect",
    targetCandy: 0, // 0: Hati Merah, 1: Heksagon Kuning, 2: Zamrud Hijau, 3: Safir Biru, 4: Berlian Ungu, 5: Bintang Oranye
    targetCandyCount: 18,
    holes: [[3,3], [3,4], [4,3], [4,4]]
  },
  4: {
    name: "Lantai Jelly Emas",
    moves: 25,
    candyTypes: 6,
    type: "jelly",
    jellyCount: 12,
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
  const candyCount = 6;
  const baseMoves = Math.max(18, 26 - Math.floor(lvl / 10));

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
    targetScore: 1200 + (lvl - 1) * 450,
    targetCandy: lvl % candyCount,
    targetCandyCount: 16 + Math.floor(lvl * 1.5),
    iceCount: missionType === "ice" ? Math.min(18, 6 + Math.floor(lvl * 0.85)) : 0,
    jellyCount: missionType === "jelly" ? Math.min(20, 8 + Math.floor(lvl * 0.9)) : 0
  };
}
