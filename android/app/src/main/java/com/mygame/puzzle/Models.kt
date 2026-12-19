package com.mygame.puzzle

import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object GameConstants {
    const val BOARD_SIZE = 8
    const val MAX_LIVES = 5
    const val LIFE_REGEN_MS = 5 * 60 * 1000L
    const val EXTRA_MOVES_COST = 60
    const val REFILL_LIVES_COST = 50
    const val STAR_CHEST_GOAL = 10
    const val GAS_URL =
        "https://script.google.com/macros/s/AKfycbwtyU-BNCheQ9z601mZX50cb0rSNjTkplv1W9dOn3h1zl6p5L5ylgqGvJHVccQqib5L0g/exec"
}

enum class SpecialType(val wireName: String) {
    NONE(""),
    STRIPED_H("striped_h"),
    STRIPED_V("striped_v"),
    WRAPPED("wrapped"),
    WRAPPED_ARMED("wrapped_armed"),
    FISH("fish"),
    BOMB("bomb");

    companion object {
        fun fromWire(value: String?): SpecialType =
            entries.firstOrNull { it.wireName == value } ?: NONE
    }
}

enum class BoosterKey(
    val wire: String,
    val shortName: String,
    val fullName: String,
    val description: String,
    val price: Int
) {
    HAMMER("hammer", "Palu", "Palu Penghancur", "Hancurkan 1 permata atau pukul keras rintangan apa saja.", 40),
    GLOVE("glove", "Tukar", "Sarung Tangan Tukar", "Tukar bebas 2 permata bersebelahan tanpa harus langsung cocok.", 50),
    SHUFFLE("shuffle", "Acak", "Acak Papan", "Acak ulang seluruh posisi permata di papan tanpa batas langkah.", 30),
    BOMB("bomb", "Pelangi", "Bom Pelangi", "Pilih 1 permata untuk meledakkan semua warna yang sama.", 60)
}

data class GridPos(val r: Int, val c: Int)

data class Cell(
    val uid: Long = 0L,
    val type: Int = 0, // -1 hole, -2 ice, -3 jelly, -4 box, -5 stone, 0..5 candy, -99 empty
    val special: SpecialType = SpecialType.NONE,
    val hp: Int = 0,
    val maxHp: Int = 0,
    val destroying: Boolean = false,
    val justHit: Boolean = false,
    val spawnSpecial: Boolean = false,
    val fromRow: Float? = null,
    val fromCol: Float? = null
) {
    val isHole: Boolean get() = type == -1
    val isEmpty: Boolean get() = type == -99
    val isObstacle: Boolean get() = type in -5..-2
    val isCandy: Boolean get() = type >= 0
}

data class LevelConfig(
    val level: Int,
    val name: String,
    val moves: Int,
    val candyTypes: Int,
    val type: String, // "score", "ice", "collect", "jelly", "mixed"
    val targetScore: Int = 900,
    val targetCandy: Int = 0,
    val targetCandyCount: Int = 14,
    val iceCount: Int = 0,
    val jellyCount: Int = 0,
    val boxCount: Int = 0,
    val stoneCount: Int = 0,
    val holes: List<GridPos> = emptyList()
)

data class DailyRewardDef(
    val day: Int,
    val coins: Int,
    val booster: BoosterKey? = null,
    val qty: Int = 0,
    val allBoosters: Int = 0,
    val title: String
)

data class DailyRewardState(
    val lastClaimDate: String? = null,
    val streak: Int = 0
)

data class PlayerState(
    val username: String? = null,
    val passwordHash: String? = null,
    val unlockedLevel: Int = 1,
    val highScore: Int = 0,
    val levelScores: Map<Int, Int> = emptyMap(),
    val levelStars: Map<Int, Int> = emptyMap(),
    val hintEnabled: Boolean = true,
    val soundEnabled: Boolean = true,
    val coins: Int = 250,
    val lives: Int = GameConstants.MAX_LIVES,
    val lastLifeTs: Long = System.currentTimeMillis(),
    val boosters: Map<BoosterKey, Int> = mapOf(
        BoosterKey.HAMMER to 3,
        BoosterKey.GLOVE to 2,
        BoosterKey.SHUFFLE to 3,
        BoosterKey.BOMB to 2
    ),
    val dailyReward: DailyRewardState = DailyRewardState(),
    val claimedStarChests: Int = 0
)

data class LeaderboardEntry(
    val username: String,
    val unlockedLevel: Int,
    val highScore: Int,
    val totalStars: Int
)

enum class LeaderboardSort {
    HIGH_SCORE,
    UNLOCKED_LEVEL,
    TOTAL_STARS
}

object LevelsRepository {
    val DAILY_REWARDS = listOf(
        DailyRewardDef(1, 100, BoosterKey.HAMMER, 1, 0, "100 Koin + 1 Palu"),
        DailyRewardDef(2, 120, BoosterKey.SHUFFLE, 1, 0, "120 Koin + 1 Acak"),
        DailyRewardDef(3, 150, BoosterKey.GLOVE, 1, 0, "150 Koin + 1 Tukar"),
        DailyRewardDef(4, 180, BoosterKey.HAMMER, 2, 0, "180 Koin + 2 Palu"),
        DailyRewardDef(5, 220, BoosterKey.BOMB, 1, 0, "220 Koin + 1 Pelangi"),
        DailyRewardDef(6, 260, BoosterKey.GLOVE, 2, 0, "260 Koin + 2 Tukar"),
        DailyRewardDef(7, 500, null, 0, 2, "500 Koin + Semua x2")
    )

    val CANDY_NAMES = listOf(
        "Hati Merah",
        "Heksagon Kuning",
        "Zamrud Hijau",
        "Safir Biru",
        "Berlian Ungu",
        "Bintang Oranye"
    )

    fun getLevelConfig(lvl: Int): LevelConfig {
        return when (lvl) {
            1 -> LevelConfig(
                level = 1,
                name = "Pemanasan Manis",
                moves = 24,
                candyTypes = 4,
                type = "score",
                targetScore = 1200
            )
            2 -> LevelConfig(
                level = 2,
                name = "Pecahkan Es!",
                moves = 26,
                candyTypes = 4,
                type = "ice",
                targetScore = 1060,
                iceCount = 6,
                holes = listOf(GridPos(0, 0), GridPos(0, 7), GridPos(7, 0), GridPos(7, 7))
            )
            3 -> LevelConfig(
                level = 3,
                name = "Panen Hati Merah",
                moves = 26,
                candyTypes = 5,
                type = "collect",
                targetScore = 1320,
                targetCandy = 0,
                targetCandyCount = 14,
                holes = listOf(GridPos(3, 3), GridPos(3, 4), GridPos(4, 3), GridPos(4, 4))
            )
            4 -> LevelConfig(
                level = 4,
                name = "Lantai Jelly Emas",
                moves = 28,
                candyTypes = 5,
                type = "jelly",
                targetScore = 1580,
                jellyCount = 10
            )
            else -> {
                val missionPool = listOf("score", "ice", "collect", "jelly")
                val missionType = missionPool[lvl % missionPool.size]
                val layoutType = lvl % 4
                val candyCount = if (lvl <= 14) 5 else if (lvl % 3 == 0) 6 else 5
                val baseMoves = max(24, 28 - (lvl / 25))
                val holes = when (layoutType) {
                    1 -> listOf(GridPos(0, 0), GridPos(0, 7), GridPos(7, 0), GridPos(7, 7))
                    2 -> listOf(GridPos(3, 3), GridPos(3, 4), GridPos(4, 3), GridPos(4, 4))
                    3 -> listOf(
                        GridPos(0, 0), GridPos(0, 1), GridPos(1, 0),
                        GridPos(0, 6), GridPos(0, 7), GridPos(1, 7),
                        GridPos(6, 0), GridPos(7, 0), GridPos(7, 1),
                        GridPos(6, 7), GridPos(7, 6), GridPos(7, 7)
                    )
                    else -> emptyList()
                }
                LevelConfig(
                    level = lvl,
                    name = "Tantangan #$lvl",
                    moves = baseMoves,
                    candyTypes = candyCount,
                    type = missionType,
                    targetScore = ScoreRules.getDefaultTargetScore(lvl),
                    targetCandy = lvl % candyCount,
                    targetCandyCount = min(28, 12 + (lvl * 0.7).toInt()),
                    iceCount = if (missionType == "ice") min(12, 5 + (lvl * 0.5).toInt()) else 0,
                    jellyCount = if (missionType == "jelly") min(14, 6 + (lvl * 0.55).toInt()) else 0,
                    holes = holes
                )
            }
        }
    }

    fun calculateDynamicMoves(cfg: LevelConfig): Int {
        var missionBonus = 4
        if (cfg.type == "ice" || cfg.type == "jelly" || cfg.type == "mixed") {
            val obsCount = cfg.iceCount + cfg.jellyCount + cfg.boxCount + cfg.stoneCount
            missionBonus += ceil(obsCount * 0.45).toInt()
        } else if (cfg.type == "collect") {
            missionBonus += ceil(cfg.targetCandyCount * 0.25).toInt()
        }
        return (cfg.moves + missionBonus).coerceIn(22, 45)
    }

    fun getStarThresholds(lvl: Int, cfg: LevelConfig?): Triple<Int, Int, Int> {
        val base = cfg?.targetScore ?: ScoreRules.getDefaultTargetScore(lvl)
        return Triple(
            (base * 0.55).roundToInt(),
            (base * 0.95).roundToInt(),
            (base * 1.35).roundToInt()
        )
    }

    fun calculateStars(scoreVal: Int, lvl: Int, cfg: LevelConfig?): Int {
        val (_, s2, s3) = getStarThresholds(lvl, cfg)
        return when {
            scoreVal >= s3 -> 3
            scoreVal >= s2 -> 2
            else -> 1
        }
    }
}

object ScoreRules {
    fun getLevelMultiplier(lvl: Int): Double = 1.0 + max(0, lvl - 1) * 0.15

    fun getDefaultTargetScore(lvl: Int): Int {
        val raw = (1000.0 + (lvl - 1) * 320.0) * (1.0 + max(0, lvl - 1) * 0.08)
        return (raw / 50.0).roundToInt() * 50
    }

    fun getTileClearPoints(special: SpecialType, combo: Int, hasSpecialBlast: Boolean, lvl: Int): Int {
        val base = when (special) {
            SpecialType.STRIPED_H, SpecialType.STRIPED_V -> 220
            SpecialType.FISH -> 240
            SpecialType.WRAPPED -> 180
            SpecialType.WRAPPED_ARMED -> 260
            SpecialType.BOMB -> 500
            SpecialType.NONE -> if (hasSpecialBlast) 60 else 35
        }
        return (base * combo * getLevelMultiplier(lvl)).roundToInt()
    }

    fun getSpecialSpawnBonus(special: SpecialType, combo: Int, lvl: Int): Int {
        val base = when (special) {
            SpecialType.STRIPED_H, SpecialType.STRIPED_V -> 120
            SpecialType.FISH -> 150
            SpecialType.WRAPPED -> 200
            SpecialType.BOMB -> 350
            else -> 0
        }
        return (base * combo * getLevelMultiplier(lvl)).roundToInt()
    }

    fun getSpecialComboBonus(basePoints: Int, lvl: Int): Int =
        (basePoints * getLevelMultiplier(lvl)).roundToInt()

    fun getObstacleBasePoints(obsType: Int): Int = when (obsType) {
        -2 -> 55
        -3 -> 50
        -4 -> 75
        else -> 110
    }

    fun getObstacleHitPoints(basePoints: Int, lvl: Int): Int =
        (basePoints * getLevelMultiplier(lvl)).roundToInt()

    fun getObstacleDestroyPoints(obsType: Int, lvl: Int): Int =
        (getObstacleBasePoints(obsType) * getLevelMultiplier(lvl)).roundToInt()

    fun getMoveBonusPoints(lvl: Int): Int =
        ((60.0 * getLevelMultiplier(lvl)) / 5.0).roundToInt() * 5
}
