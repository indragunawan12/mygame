package com.mygame.puzzle

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class CloudAuthResult(
    val success: Boolean,
    val message: String,
    val userJson: JSONObject? = null
)

data class CloudLeaderboardResult(
    val success: Boolean,
    val message: String,
    val entries: List<LeaderboardEntry> = emptyList()
)

data class ActiveBoardSession(
    val currentLevel: Int,
    val board: Array<Array<Cell>>,
    val score: Int,
    val moves: Int,
    val collectedCount: Int,
    val initialIce: Int,
    val initialJelly: Int,
    val initialBox: Int,
    val initialStone: Int
)

object CloudSyncApi {

    fun hashPasswordClient(username: String, plainPassword: String): String {
        val salted = "mygame_client_v1:${username.trim().lowercase()}:$plainPassword"
        val digest = MessageDigest.getInstance("SHA-256").digest(salted.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    private fun postJsonWithRedirects(urlStr: String, body: String): String {
        var currentUrl = urlStr
        var method = "POST"
        var redirects = 0

        while (redirects < 6) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 15000
                readTimeout = 20000
                requestMethod = method
                setRequestProperty("Accept", "application/json")
                if (method == "POST") {
                    doOutput = true
                    setRequestProperty("Content-Type", "text/plain;charset=utf-8")
                }
            }

            try {
                if (method == "POST") {
                    OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                        writer.write(body)
                        writer.flush()
                    }
                }

                val code = conn.responseCode
                if (code in listOf(301, 302, 303, 307, 308)) {
                    val location = conn.getHeaderField("Location") ?: break
                    currentUrl = URL(URL(currentUrl), location).toString()
                    method = if (code == 307 || code == 308) "POST" else "GET"
                    redirects++
                    continue
                }

                val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
                return stream?.let { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { r -> r.readText() } } ?: ""
            } finally {
                conn.disconnect()
            }
        }
        throw IllegalStateException("Too many redirects from Google Apps Script")
    }

    suspend fun authenticate(
        action: String, // "login" or "register"
        username: String,
        passwordHash: String,
        state: PlayerState
    ): CloudAuthResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply {
                put("action", action)
                put("username", username)
                put("password_hash", passwordHash)
                put("level", state.unlockedLevel)
                put("high_score", state.highScore)
                put("level_scores", mapToJson(state.levelScores))
                put("hint_enabled", state.hintEnabled)
                put("local_level", state.unlockedLevel)
                put("local_high_score", state.highScore)
                put("local_level_scores", mapToJson(state.levelScores))
                put("coins", state.coins)
                put("lives", state.lives)
                put("last_life_ts", state.lastLifeTs)
                put("boosters", boostersToJson(state.boosters))
                put("daily_reward", dailyRewardToJson(state.dailyReward))
                put("claimed_star_chests", state.claimedStarChests)
                put("level_stars", mapToJson(state.levelStars))
            }

            val raw = postJsonWithRedirects(GameConstants.GAS_URL, payload.toString())
            val json = JSONObject(raw)
            if (json.optString("status") == "success") {
                CloudAuthResult(true, json.optString("message", "Berhasil"), json.optJSONObject("user"))
            } else {
                CloudAuthResult(false, json.optString("message", "Gagal memproses akun."))
            }
        } catch (e: Exception) {
            CloudAuthResult(false, "Gagal terhubung ke server. Cek koneksi internet.")
        }
    }

    suspend fun sync(state: PlayerState): Boolean = withContext(Dispatchers.IO) {
        val user = state.username ?: return@withContext false
        val pass = state.passwordHash ?: return@withContext false
        try {
            val payload = JSONObject().apply {
                put("action", "sync")
                put("username", user)
                put("password_hash", pass)
                put("level", state.unlockedLevel)
                put("high_score", state.highScore)
                put("level_scores", mapToJson(state.levelScores))
                put("hint_enabled", state.hintEnabled)
                put("coins", state.coins)
                put("lives", state.lives)
                put("last_life_ts", state.lastLifeTs)
                put("boosters", boostersToJson(state.boosters))
                put("daily_reward", dailyRewardToJson(state.dailyReward))
                put("claimed_star_chests", state.claimedStarChests)
                put("level_stars", mapToJson(state.levelStars))
            }
            val raw = postJsonWithRedirects(GameConstants.GAS_URL, payload.toString())
            val json = JSONObject(raw)
            json.optString("status") == "success"
        } catch (_: Exception) {
            false
        }
    }

    suspend fun fetchLeaderboard(): CloudLeaderboardResult = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().apply { put("action", "leaderboard") }
            val raw = postJsonWithRedirects(GameConstants.GAS_URL, payload.toString())
            val json = JSONObject(raw)
            if (json.optString("status") != "success") {
                return@withContext CloudLeaderboardResult(
                    false,
                    json.optString("message", "Leaderboard tidak tersedia.")
                )
            }
            val arr = json.optJSONArray("leaderboard") ?: JSONArray()
            val list = ArrayList<LeaderboardEntry>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val uname = obj.optString("username").trim()
                if (uname.isEmpty()) continue
                val level = obj.optInt("level", obj.optInt("unlockedLevel", 1)).coerceAtLeast(1)
                val high = obj.optInt("high_score", obj.optInt("highScore", 0)).coerceAtLeast(0)
                val starsObj = obj.optJSONObject("level_stars")
                var stars = obj.optInt("total_stars", 0)
                if (stars <= 0 && starsObj != null) {
                    val keys = starsObj.keys()
                    while (keys.hasNext()) {
                        stars += starsObj.optInt(keys.next(), 0)
                    }
                }
                list.add(LeaderboardEntry(uname, level, high, stars))
            }
            CloudLeaderboardResult(true, "OK", list)
        } catch (e: Exception) {
            CloudLeaderboardResult(false, "Gagal memuat leaderboard. Cek koneksi internet.")
        }
    }

    fun applyCloudSnapshot(local: PlayerState, cloudUser: JSONObject): PlayerState {
        val cloudLevel = cloudUser.optInt("level", cloudUser.optInt("unlockedLevel", 1)).coerceAtLeast(1)
        val cloudHigh = cloudUser.optInt("high_score", cloudUser.optInt("highScore", 0)).coerceAtLeast(0)

        val mergedScores = local.levelScores.toMutableMap()
        val cloudScores = parseIntMap(cloudUser.opt("level_scores"))
        cloudScores.forEach { (lvl, sc) ->
            mergedScores[lvl] = maxOf(mergedScores[lvl] ?: 0, sc)
        }

        val mergedStars = local.levelStars.toMutableMap()
        val cloudStars = parseIntMap(cloudUser.opt("level_stars"))
        cloudStars.forEach { (lvl, st) ->
            mergedStars[lvl] = maxOf(mergedStars[lvl] ?: 0, st)
        }
        mergedScores.forEach { (lvl, sc) ->
            if (lvl > 0 && sc > 0) {
                val calc = LevelsRepository.calculateStars(sc, lvl, LevelsRepository.getLevelConfig(lvl))
                mergedStars[lvl] = maxOf(mergedStars[lvl] ?: 0, calc)
            }
        }

        val mergedBoosters = local.boosters.toMutableMap()
        val cloudBoosters = cloudUser.optJSONObject("boosters")
        if (cloudBoosters != null) {
            BoosterKey.entries.forEach { key ->
                if (cloudBoosters.has(key.wire)) {
                    mergedBoosters[key] = cloudBoosters.optInt(key.wire, mergedBoosters[key] ?: 0)
                }
            }
        }

        val cloudDaily = cloudUser.optJSONObject("daily_reward")
        val dailyState = if (cloudDaily != null) {
            DailyRewardState(
                lastClaimDate = cloudDaily.optString("lastClaimDate").takeIf { it.isNotEmpty() && it != "null" },
                streak = cloudDaily.optInt("streak", 0)
            )
        } else {
            local.dailyReward
        }

        return local.copy(
            username = cloudUser.optString("username").takeIf { it.isNotBlank() } ?: local.username,
            unlockedLevel = maxOf(local.unlockedLevel, cloudLevel),
            highScore = maxOf(local.highScore, cloudHigh),
            levelScores = mergedScores,
            levelStars = mergedStars,
            hintEnabled = if (cloudUser.has("hint_enabled")) cloudUser.optBoolean("hint_enabled", local.hintEnabled) else local.hintEnabled,
            coins = if (cloudUser.has("coins")) cloudUser.optInt("coins", local.coins) else local.coins,
            lives = if (cloudUser.has("lives")) cloudUser.optInt("lives", local.lives).coerceIn(0, GameConstants.MAX_LIVES) else local.lives,
            lastLifeTs = if (cloudUser.has("last_life_ts")) cloudUser.optLong("last_life_ts", local.lastLifeTs) else local.lastLifeTs,
            boosters = mergedBoosters,
            dailyReward = dailyState,
            claimedStarChests = maxOf(local.claimedStarChests, cloudUser.optInt("claimed_star_chests", 0))
        )
    }

    fun mapToJson(map: Map<Int, Int>): JSONObject = JSONObject().apply {
        map.forEach { (k, v) -> put(k.toString(), v) }
    }

    fun parseIntMap(raw: Any?): Map<Int, Int> {
        val out = mutableMapOf<Int, Int>()
        val obj = when (raw) {
            is JSONObject -> raw
            is String -> runCatching { JSONObject(raw) }.getOrNull()
            else -> null
        } ?: return out
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val lvl = k.toIntOrNull() ?: continue
            out[lvl] = obj.optInt(k, 0)
        }
        return out
    }

    fun boostersToJson(boosters: Map<BoosterKey, Int>): JSONObject = JSONObject().apply {
        BoosterKey.entries.forEach { put(it.wire, boosters[it] ?: 0) }
    }

    fun dailyRewardToJson(dr: DailyRewardState): JSONObject = JSONObject().apply {
        put("lastClaimDate", dr.lastClaimDate ?: JSONObject.NULL)
        put("streak", dr.streak)
    }
}

class LocalStorage(context: Context) {
    private val prefs = context.getSharedPreferences("mygame_native_prefs", Context.MODE_PRIVATE)

    fun loadPlayerState(): PlayerState {
        val raw = prefs.getString("mygame_save_v1", null) ?: return PlayerState()
        return try {
            val obj = JSONObject(raw)
            val scores = CloudSyncApi.parseIntMap(obj.opt("levelScores"))
            val stars = CloudSyncApi.parseIntMap(obj.opt("levelStars")).toMutableMap()
            scores.forEach { (lvl, sc) ->
                if (lvl > 0 && sc > 0) {
                    val calc = LevelsRepository.calculateStars(sc, lvl, LevelsRepository.getLevelConfig(lvl))
                    stars[lvl] = maxOf(stars[lvl] ?: 0, calc)
                }
            }

            val bObj = obj.optJSONObject("boosters")
            val boosters = BoosterKey.entries.associateWith { key ->
                bObj?.optInt(key.wire, when (key) {
                    BoosterKey.HAMMER, BoosterKey.SHUFFLE -> 3
                    BoosterKey.GLOVE, BoosterKey.BOMB -> 2
                }) ?: when (key) {
                    BoosterKey.HAMMER, BoosterKey.SHUFFLE -> 3
                    BoosterKey.GLOVE, BoosterKey.BOMB -> 2
                }
            }

            val drObj = obj.optJSONObject("dailyReward")
            val daily = if (drObj != null) {
                DailyRewardState(
                    lastClaimDate = drObj.optString("lastClaimDate").takeIf { it.isNotEmpty() && it != "null" },
                    streak = drObj.optInt("streak", 0)
                )
            } else DailyRewardState()

            PlayerState(
                username = obj.optString("username").takeIf { it.isNotBlank() && it != "null" },
                passwordHash = obj.optString("passwordHash").takeIf { it.isNotBlank() && it != "null" },
                unlockedLevel = obj.optInt("unlockedLevel", 1).coerceAtLeast(1),
                highScore = obj.optInt("highScore", 0).coerceAtLeast(0),
                levelScores = scores,
                levelStars = stars,
                hintEnabled = obj.optBoolean("hintEnabled", true),
                soundEnabled = obj.optBoolean("soundEnabled", true),
                coins = obj.optInt("coins", 250).coerceAtLeast(0),
                lives = obj.optInt("lives", GameConstants.MAX_LIVES).coerceIn(0, GameConstants.MAX_LIVES),
                lastLifeTs = obj.optLong("lastLifeTs", System.currentTimeMillis()),
                boosters = boosters,
                dailyReward = daily,
                claimedStarChests = obj.optInt("claimedStarChests", 0).coerceAtLeast(0)
            )
        } catch (_: Exception) {
            PlayerState()
        }
    }

    fun savePlayerState(state: PlayerState) {
        val obj = JSONObject().apply {
            put("username", state.username ?: JSONObject.NULL)
            put("passwordHash", state.passwordHash ?: JSONObject.NULL)
            put("unlockedLevel", state.unlockedLevel)
            put("highScore", state.highScore)
            put("levelScores", CloudSyncApi.mapToJson(state.levelScores))
            put("levelStars", CloudSyncApi.mapToJson(state.levelStars))
            put("hintEnabled", state.hintEnabled)
            put("soundEnabled", state.soundEnabled)
            put("coins", state.coins)
            put("lives", state.lives)
            put("lastLifeTs", state.lastLifeTs)
            put("boosters", CloudSyncApi.boostersToJson(state.boosters))
            put("dailyReward", CloudSyncApi.dailyRewardToJson(state.dailyReward))
            put("claimedStarChests", state.claimedStarChests)
        }
        prefs.edit().putString("mygame_save_v1", obj.toString()).apply()
    }

    fun saveBoardSession(session: ActiveBoardSession) {
        val rows = JSONArray()
        for (r in 0 until GameConstants.BOARD_SIZE) {
            val rowArr = JSONArray()
            for (c in 0 until GameConstants.BOARD_SIZE) {
                val cell = session.board[r][c]
                rowArr.put(JSONObject().apply {
                    put("uid", cell.uid)
                    put("type", cell.type)
                    put("special", cell.special.wireName)
                    put("hp", cell.hp)
                    put("maxHp", cell.maxHp)
                })
            }
            rows.put(rowArr)
        }
        val obj = JSONObject().apply {
            put("currentLevel", session.currentLevel)
            put("score", session.score)
            put("moves", session.moves)
            put("collectedCount", session.collectedCount)
            put("initialIce", session.initialIce)
            put("initialJelly", session.initialJelly)
            put("initialBox", session.initialBox)
            put("initialStone", session.initialStone)
            put("board", rows)
        }
        prefs.edit().putString("mygame_active_board_v1", obj.toString()).apply()
    }

    fun loadBoardSession(): ActiveBoardSession? {
        val raw = prefs.getString("mygame_active_board_v1", null) ?: return null
        return try {
            val obj = JSONObject(raw)
            val moves = obj.optInt("moves", 0)
            if (moves <= 0) return null
            val rows = obj.optJSONArray("board") ?: return null
            if (rows.length() != GameConstants.BOARD_SIZE) return null
            val grid = Array(GameConstants.BOARD_SIZE) { r ->
                val rowArr = rows.getJSONArray(r)
                Array(GameConstants.BOARD_SIZE) { c ->
                    val co = rowArr.getJSONObject(c)
                    Cell(
                        uid = co.optLong("uid", 0L),
                        type = co.optInt("type", 0),
                        special = SpecialType.fromWire(co.optString("special")),
                        hp = co.optInt("hp", 0),
                        maxHp = co.optInt("maxHp", 0)
                    )
                }
            }
            ActiveBoardSession(
                currentLevel = obj.optInt("currentLevel", 1),
                board = grid,
                score = obj.optInt("score", 0),
                moves = moves,
                collectedCount = obj.optInt("collectedCount", 0),
                initialIce = obj.optInt("initialIce", 0),
                initialJelly = obj.optInt("initialJelly", 0),
                initialBox = obj.optInt("initialBox", 0),
                initialStone = obj.optInt("initialStone", 0)
            )
        } catch (_: Exception) {
            null
        }
    }

    fun hasActiveBoardSession(): Boolean = loadBoardSession() != null

    fun clearBoardSession() {
        prefs.edit().remove("mygame_active_board_v1").apply()
    }
}
