package com.mygame.puzzle

import android.app.Application
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

@Immutable
data class ResultModalState(
    val visible: Boolean = false,
    val isWin: Boolean = false,
    val starsEarned: Int = 0,
    val coinsEarned: Int = 0,
    val title: String = "",
    val subtitle: String = "",
    val showExtraMoves: Boolean = false
)

sealed interface FxSprite {
    val startNanos: Long
    val durationMs: Long
}

data class FxParticle(
    val gridX: Float,
    val gridY: Float,
    val dxCells: Float,
    val dyCells: Float,
    val radiusDp: Float,
    val color: Color,
    override val startNanos: Long,
    override val durationMs: Long = 420L
) : FxSprite

data class FxRing(
    val gridX: Float,
    val gridY: Float,
    val maxRadiusCells: Float,
    val color: Color,
    override val startNanos: Long,
    override val durationMs: Long = 340L
) : FxSprite

data class FxBeam(
    val isHorizontal: Boolean,
    val index: Int,
    override val startNanos: Long,
    override val durationMs: Long = 280L
) : FxSprite

data class FxZap(
    val x1: Float,
    val y1: Float,
    val x2: Float,
    val y2: Float,
    val color: Color,
    override val startNanos: Long,
    override val durationMs: Long = 290L
) : FxSprite

data class FxRocket(
    val x1: Float,
    val y1: Float,
    val x2: Float,
    val y2: Float,
    val color: Color,
    override val startNanos: Long,
    override val durationMs: Long = 290L
) : FxSprite

data class FxFloatLabel(
    val gridX: Float,
    val gridY: Float,
    val text: String,
    override val startNanos: Long,
    override val durationMs: Long = 680L
) : FxSprite

data class FxConfettiPiece(
    val startXFrac: Float,
    val startYFrac: Float,
    val vxFrac: Float,
    val vyFrac: Float,
    val rot0: Float,
    val vr: Float,
    val color: Color,
    override val startNanos: Long,
    override val durationMs: Long = 1550L
) : FxSprite

data class FxFlyingCollect(
    val startRow: Float,
    val startCol: Float,
    val candyType: Int, // >= 0 for candy, -1 if obstacle
    val obstacleType: Int, // -2..-5 if obstacle, 0 otherwise
    override val startNanos: Long,
    override val durationMs: Long = 380L
) : FxSprite

enum class MotionKind {
    NONE, SWAP, GRAVITY, SHUFFLE
}

class Match3ViewModel(application: Application) : AndroidViewModel(application) {
    private val storage = LocalStorage(application)
    val sound = SoundEngine()

    var playerState by mutableStateOf(PlayerState())
        private set

    var isInGame by mutableStateOf(false)
        private set

    var syncStatusText by mutableStateOf("Main sebagai Tamu")
        private set

    var currentLevel by mutableStateOf(1)
        private set
    var levelConfig by mutableStateOf(LevelsRepository.getLevelConfig(1))
        private set

    var board by mutableStateOf(Array(GameConstants.BOARD_SIZE) { Array(GameConstants.BOARD_SIZE) { Cell() } })
        private set

    var motionEpoch by mutableLongStateOf(0L)
        private set
    var motionKind by mutableStateOf(MotionKind.NONE)
        private set
    var motionDurationMs by mutableStateOf(220L)
        private set
    var shakeEpoch by mutableLongStateOf(0L)
        private set

    var score by mutableStateOf(0)
        private set
    var moves by mutableStateOf(24)
        private set
    var collectedCount by mutableStateOf(0)
        private set
    var iceRemaining by mutableStateOf(0)
        private set
    var jellyRemaining by mutableStateOf(0)
        private set
    var boxRemaining by mutableStateOf(0)
        private set
    var stoneRemaining by mutableStateOf(0)
        private set

    var initialIce by mutableStateOf(0)
        private set
    var initialJelly by mutableStateOf(0)
        private set
    var initialBox by mutableStateOf(0)
        private set
    var initialStone by mutableStateOf(0)
        private set

    var selectedTile by mutableStateOf<GridPos?>(null)
        private set
    var hintPair by mutableStateOf<Pair<GridPos, GridPos>?>(null)
        private set
    var isAnimating by mutableStateOf(false)
        private set
    var activeBooster by mutableStateOf<BoosterKey?>(null)
        private set
    var boosterSwapFirst by mutableStateOf<GridPos?>(null)
        private set

    var comboToastText by mutableStateOf<String?>(null)
        private set
    var comboToastEpoch by mutableLongStateOf(0L)
        private set

    var resultModal by mutableStateOf(ResultModalState())
        private set
    var showAuthModal by mutableStateOf(false)
    var showLeaderboardModal by mutableStateOf(false)
    var showSettingsModal by mutableStateOf(false)
    var showDailyModal by mutableStateOf(false)
    var showShopModal by mutableStateOf(false)
    var showLivesModal by mutableStateOf(false)

    var authFeedback by mutableStateOf<String?>(null)
    var authBusy by mutableStateOf(false)

    var leaderboardSort by mutableStateOf(LeaderboardSort.HIGH_SCORE)
    var leaderboardEntries by mutableStateOf<List<LeaderboardEntry>>(emptyList())
    var leaderboardLoading by mutableStateOf(false)
    var leaderboardError by mutableStateOf<String?>(null)
    var leaderboardUpdatedAtMs by mutableStateOf(0L)
    var chestStatusOverride by mutableStateOf<String?>(null)

    var updateInfo by mutableStateOf<AppUpdateInfo?>(null)
    var showUpdateModal by mutableStateOf(false)
    var updateChecking by mutableStateOf(false)
    var updateDownloading by mutableStateOf(false)
    var updateProgressPercent by mutableStateOf(0)
    var updateDownloadedBytes by mutableLongStateOf(0L)
    var updateTotalBytes by mutableLongStateOf(0L)
    var downloadedApkFile by mutableStateOf<File?>(null)
    var updateStatusMessage by mutableStateOf<String?>(null)
    var needsInstallPermission by mutableStateOf(false)
    var hudPopEpoch by mutableLongStateOf(0L)
        private set

    var lifeTimerNowMs by mutableLongStateOf(System.currentTimeMillis())
        private set

    val fxList = mutableStateListOf<FxSprite>()
    val confettiList = mutableStateListOf<FxConfettiPiece>()

    private var nextUid = 1L
    private var activeRunId = 0L
    private var lifeLossCharged = false
    private var clutchAssistUsed = false
    private var lastSwapCoords: Pair<GridPos, GridPos>? = null
    private var hintJob: Job? = null
    private var comboJob: Job? = null
    private var syncJob: Job? = null
    private var lastCloudPullAt = 0L

    private val particlePalette = listOf(
        Color(0xFFFB7185),
        Color(0xFFFACC15),
        Color(0xFF4ADE80),
        Color(0xFF38BDF8),
        Color(0xFFC084FC),
        Color(0xFFFB923C)
    )

    init {
        playerState = storage.loadPlayerState()
        sound.enabled = playerState.soundEnabled
        syncLivesRegen()
        currentLevel = playerState.unlockedLevel
        levelConfig = LevelsRepository.getLevelConfig(currentLevel)
        updateSyncLabel()
        pullFromCloud(force = true)
        checkForAppUpdate(manual = false)

        viewModelScope.launch {
            while (true) {
                delay(1000L)
                lifeTimerNowMs = System.currentTimeMillis()
                if (playerState.lives < GameConstants.MAX_LIVES) {
                    syncLivesRegen()
                }
            }
        }
    }

    // ==========================================
    // IN-APP UPDATE CHECKER, NOTIFICATION & APK DOWNLOADER
    // ==========================================
    private var downloadJob: Job? = null
    private var pendingInstallCallback: ((File) -> Unit)? = null

    fun checkForAppUpdate(manual: Boolean = false) {
        if (updateChecking) return
        updateChecking = true
        if (manual) updateStatusMessage = "Memeriksa pembaruan..."
        viewModelScope.launch {
            val res = AppUpdater.checkForUpdate()
            updateChecking = false
            when (res) {
                is UpdateCheckResult.Available -> {
                    val alreadyHasFile = downloadedApkFile?.exists() == true
                    if (!alreadyHasFile) downloadedApkFile = null
                    updateInfo = res.info
                    updateStatusMessage = "Versi terbaru v${res.info.versionName} tersedia!"
                    AppUpdater.postUpdateNotification(getApplication(), res.info)
                    if (manual || !isInGame) {
                        showUpdateModal = true
                    }
                }
                is UpdateCheckResult.UpToDate -> {
                    updateInfo = null
                    if (manual) {
                        updateStatusMessage = "Aplikasi sudah versi terbaru (v${res.currentVersionName})."
                    }
                }
                is UpdateCheckResult.Error -> {
                    if (manual) {
                        updateStatusMessage = res.message
                    }
                }
            }
        }
    }

    fun openUpdateModalFromNotification() {
        showUpdateModal = true
        if (updateInfo == null) {
            checkForAppUpdate(manual = true)
        }
    }

    fun onNotificationPermissionGranted() {
        updateInfo?.let { info ->
            AppUpdater.postUpdateNotification(getApplication(), info)
        }
    }

    fun startUpdateDownload(
        onNeedInstallPermission: () -> Unit,
        onLaunchInstaller: (File) -> Unit
    ) {
        val info = updateInfo ?: return
        val existing = downloadedApkFile
        if (existing != null && existing.exists()) {
            installDownloadedApk(existing, onNeedInstallPermission, onLaunchInstaller)
            return
        }
        if (updateDownloading) return

        updateDownloading = true
        updateProgressPercent = 0
        updateDownloadedBytes = 0L
        updateTotalBytes = 0L
        needsInstallPermission = false
        updateStatusMessage = "Mengunduh MyGame v${info.versionName}..."
        pendingInstallCallback = onLaunchInstaller

        downloadJob?.cancel()
        downloadJob = viewModelScope.launch {
            val result = AppUpdater.downloadApk(getApplication(), info.apkUrl) { dl, total, pct ->
                updateDownloadedBytes = dl
                updateTotalBytes = total
                updateProgressPercent = pct
            }
            updateDownloading = false
            result.onSuccess { file ->
                downloadedApkFile = file
                updateProgressPercent = 100
                updateStatusMessage = "Unduhan selesai! Siap dipasang."
                installDownloadedApk(file, onNeedInstallPermission, onLaunchInstaller)
            }.onFailure { err ->
                updateStatusMessage = err.message ?: "Gagal mengunduh update."
            }
        }
    }

    fun cancelUpdateDownload() {
        downloadJob?.cancel()
        downloadJob = null
        updateDownloading = false
        updateStatusMessage = "Unduhan dibatalkan."
    }

    fun installDownloadedApk(
        file: File,
        onNeedInstallPermission: () -> Unit,
        onLaunchInstaller: (File) -> Unit
    ) {
        val ctx = getApplication<Application>()
        pendingInstallCallback = onLaunchInstaller
        if (!AppUpdater.canInstallPackages(ctx)) {
            needsInstallPermission = true
            updateStatusMessage = "Izinkan \"Pasang aplikasi tidak dikenal\" untuk MyGame agar update bisa dipasang."
            onNeedInstallPermission()
            return
        }
        needsInstallPermission = false
        updateStatusMessage = "Membuka pemasang aplikasi..."
        onLaunchInstaller(file)
    }

    fun onReturnedFromInstallPermissionSettings(onLaunchInstaller: ((File) -> Unit)? = null) {
        val ctx = getApplication<Application>()
        val file = downloadedApkFile
        if (AppUpdater.canInstallPackages(ctx) && file != null && file.exists()) {
            needsInstallPermission = false
            val launcher = onLaunchInstaller ?: pendingInstallCallback
            launcher?.invoke(file)
        }
    }

    fun onInstallerLaunchFailed() {
        updateStatusMessage = "Gagal membuka pemasang APK. Coba izinkan pemasangan dari sumber ini di Pengaturan."
    }

    private fun allocUid(): Long = nextUid++

    private fun updateSyncLabel() {
        syncStatusText = if (!playerState.username.isNullOrBlank()) {
            "Halo, @${playerState.username}"
        } else {
            "Main sebagai Tamu"
        }
    }

    fun hasSavedGame(): Boolean {
        val saved = storage.loadBoardSession() ?: return false
        return saved.moves > 0 && saved.currentLevel >= playerState.unlockedLevel
    }

    // ==========================================
    // NYAWA, HADIAH HARIAN, PETI BINTANG & TOKO
    // ==========================================
    fun syncLivesRegen() {
        if (playerState.lives >= GameConstants.MAX_LIVES) {
            if (playerState.lives != GameConstants.MAX_LIVES) {
                playerState = playerState.copy(lives = GameConstants.MAX_LIVES, lastLifeTs = System.currentTimeMillis())
                storage.savePlayerState(playerState)
            }
            return
        }
        val now = System.currentTimeMillis()
        val elapsed = max(0L, now - playerState.lastLifeTs)
        val gained = (elapsed / GameConstants.LIFE_REGEN_MS).toInt()
        if (gained > 0) {
            val newLives = min(GameConstants.MAX_LIVES, playerState.lives + gained)
            val newTs = if (newLives >= GameConstants.MAX_LIVES) now else playerState.lastLifeTs + gained * GameConstants.LIFE_REGEN_MS
            playerState = playerState.copy(lives = newLives, lastLifeTs = newTs)
            storage.savePlayerState(playerState)
        }
    }

    fun formatLifeTimerText(): String {
        if (playerState.lives >= GameConstants.MAX_LIVES) return ""
        val elapsed = max(0L, lifeTimerNowMs - playerState.lastLifeTs)
        val remMs = max(0L, GameConstants.LIFE_REGEN_MS - (elapsed % GameConstants.LIFE_REGEN_MS))
        val mins = (remMs / 60000L).toInt()
        val secs = ((remMs % 60000L) / 1000L).toInt()
        return "%02d:%02d".format(mins, secs)
    }

    fun getTotalStars(): Int = playerState.levelStars.values.sum()

    fun getStarChestProgress(): Int =
        max(0, getTotalStars() - playerState.claimedStarChests * GameConstants.STAR_CHEST_GOAL)

    private fun todayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    private fun yesterdayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(System.currentTimeMillis() - 86_400_000L))

    data class DailyStreakInfo(val canClaim: Boolean, val nextDayIndex: Int, val claimedDays: Int)

    fun getDailyStreakState(): DailyStreakInfo {
        val dr = playerState.dailyReward
        val today = todayKey()
        val yesterday = yesterdayKey()
        return when {
            dr.lastClaimDate == today -> {
                val claimed = dr.streak.coerceIn(1, 7)
                DailyStreakInfo(false, claimed, claimed)
            }
            dr.lastClaimDate == yesterday -> {
                val next = dr.streak % 7
                DailyStreakInfo(true, next, next)
            }
            else -> DailyStreakInfo(true, 0, 0)
        }
    }

    fun claimDailyReward() {
        val state = getDailyStreakState()
        if (!state.canClaim) return
        val reward = LevelsRepository.DAILY_REWARDS[state.nextDayIndex]
        val updatedBoosters = playerState.boosters.toMutableMap()
        if (reward.allBoosters > 0) {
            BoosterKey.entries.forEach { k ->
                updatedBoosters[k] = (updatedBoosters[k] ?: 0) + reward.allBoosters
            }
        } else if (reward.booster != null) {
            updatedBoosters[reward.booster] = (updatedBoosters[reward.booster] ?: 0) + reward.qty
        }
        playerState = playerState.copy(
            coins = playerState.coins + reward.coins,
            boosters = updatedBoosters,
            dailyReward = DailyRewardState(lastClaimDate = todayKey(), streak = state.nextDayIndex + 1)
        )
        syncToCloud()
        sound.playWin()
        spawnConfetti()
    }

    fun claimOrInspectStarChest() {
        val prog = getStarChestProgress()
        if (prog >= GameConstants.STAR_CHEST_GOAL) {
            val updatedBoosters = playerState.boosters.toMutableMap()
            updatedBoosters[BoosterKey.HAMMER] = (updatedBoosters[BoosterKey.HAMMER] ?: 0) + 1
            updatedBoosters[BoosterKey.BOMB] = (updatedBoosters[BoosterKey.BOMB] ?: 0) + 1
            playerState = playerState.copy(
                claimedStarChests = playerState.claimedStarChests + 1,
                coins = playerState.coins + 150,
                boosters = updatedBoosters
            )
            syncToCloud()
            sound.playWin()
            spawnConfetti()
            chestStatusOverride = "+150 Koin +2 Item!"
            viewModelScope.launch {
                delay(2200L)
                chestStatusOverride = null
            }
        } else {
            sound.playSelect()
            val need = GameConstants.STAR_CHEST_GOAL - prog
            chestStatusOverride = "Kurang $need ⭐ lagi"
            viewModelScope.launch {
                delay(1600L)
                chestStatusOverride = null
            }
        }
    }

    fun buyShopItem(key: BoosterKey) {
        if (playerState.coins < key.price) {
            sound.playInvalidSwap()
            return
        }
        val updated = playerState.boosters.toMutableMap()
        updated[key] = (updated[key] ?: 0) + 1
        playerState = playerState.copy(coins = playerState.coins - key.price, boosters = updated)
        syncToCloud()
        sound.playSpecialSpawn()
    }

    fun buyFullLives() {
        if (playerState.lives >= GameConstants.MAX_LIVES) return
        if (playerState.coins < GameConstants.REFILL_LIVES_COST) {
            sound.playInvalidSwap()
            showLivesModal = false
            showShopModal = true
            return
        }
        playerState = playerState.copy(
            coins = playerState.coins - GameConstants.REFILL_LIVES_COST,
            lives = GameConstants.MAX_LIVES,
            lastLifeTs = System.currentTimeMillis()
        )
        syncToCloud()
        sound.playWin()
        showLivesModal = false
    }

    fun toggleSound() {
        val next = !playerState.soundEnabled
        sound.enabled = next
        if (next) sound.playSelect()
        playerState = playerState.copy(soundEnabled = next)
        storage.savePlayerState(playerState)
    }

    fun toggleHint() {
        val next = !playerState.hintEnabled
        playerState = playerState.copy(hintEnabled = next)
        if (!next) {
            clearHint()
        } else if (isInGame && !isAnimating && moves > 0) {
            scheduleHint()
        }
        syncToCloud()
    }

    // ==========================================
    // CLOUD SYNC, AUTH & LEADERBOARD
    // ==========================================
    private fun syncToCloud(immediate: Boolean = false) {
        storage.savePlayerState(playerState)
        if (playerState.username.isNullOrBlank() || playerState.passwordHash.isNullOrBlank()) return
        syncJob?.cancel()
        syncJob = viewModelScope.launch {
            if (!immediate) delay(1500L)
            val ok = CloudSyncApi.sync(playerState)
            if (ok) updateSyncLabel()
        }
    }

    fun pullFromCloud(force: Boolean = false) {
        val user = playerState.username ?: return
        val pass = playerState.passwordHash ?: return
        val now = System.currentTimeMillis()
        if (!force && now - lastCloudPullAt < 180_000L) return
        lastCloudPullAt = now

        syncStatusText = "Menyinkronkan progres..."
        viewModelScope.launch {
            val res = CloudSyncApi.authenticate("login", user, pass, playerState)
            if (res.success && res.userJson != null) {
                val prevLvl = playerState.unlockedLevel
                playerState = CloudSyncApi.applyCloudSnapshot(playerState, res.userJson)
                storage.savePlayerState(playerState)
                updateSyncLabel()
                if (playerState.unlockedLevel > prevLvl) {
                    storage.clearBoardSession()
                    currentLevel = playerState.unlockedLevel
                    levelConfig = LevelsRepository.getLevelConfig(currentLevel)
                    if (isInGame) startLevel(currentLevel)
                }
            } else {
                updateSyncLabel()
            }
        }
    }

    fun submitAuth(action: String, username: String, password: String) {
        val cleanUser = username.trim()
        val cleanPass = password.trim()
        if (cleanUser.isEmpty() || cleanPass.isEmpty()) {
            authFeedback = "Isi username dan password."
            return
        }
        authBusy = true
        authFeedback = null
        viewModelScope.launch {
            val hash = CloudSyncApi.hashPasswordClient(cleanUser, cleanPass)
            val res = CloudSyncApi.authenticate(action, cleanUser, hash, playerState)
            authBusy = false
            if (res.success && res.userJson != null) {
                val prevLvl = playerState.unlockedLevel
                playerState = CloudSyncApi.applyCloudSnapshot(
                    playerState.copy(username = cleanUser, passwordHash = hash),
                    res.userJson
                )
                storage.savePlayerState(playerState)
                val savedSession = storage.loadBoardSession()
                if (playerState.unlockedLevel > prevLvl || (savedSession != null && savedSession.currentLevel < playerState.unlockedLevel)) {
                    storage.clearBoardSession()
                }
                currentLevel = playerState.unlockedLevel
                levelConfig = LevelsRepository.getLevelConfig(currentLevel)
                updateSyncLabel()
                leaderboardUpdatedAtMs = 0L
                showAuthModal = false
                if (isInGame) {
                    startLevel(currentLevel)
                }
            } else {
                authFeedback = res.message
            }
        }
    }

    fun logoutUser() {
        playerState = playerState.copy(username = null, passwordHash = null)
        storage.savePlayerState(playerState)
        updateSyncLabel()
        showAuthModal = false
    }

    fun openLeaderboard() {
        sound.playSelect()
        showLeaderboardModal = true
        refreshLeaderboard(force = false)
    }

    fun refreshLeaderboard(force: Boolean) {
        val now = System.currentTimeMillis()
        if (!force && leaderboardEntries.isNotEmpty() && now - leaderboardUpdatedAtMs < 60_000L) {
            return
        }
        leaderboardLoading = true
        leaderboardError = null
        viewModelScope.launch {
            val res = CloudSyncApi.fetchLeaderboard()
            leaderboardLoading = false
            if (res.success) {
                leaderboardEntries = res.entries
                leaderboardUpdatedAtMs = System.currentTimeMillis()
            } else {
                leaderboardError = res.message
            }
        }
    }

    fun sortedLeaderboard(): List<LeaderboardEntry> {
        val selfName = playerState.username?.lowercase()
        val base = leaderboardEntries.map { entry ->
            if (selfName != null && entry.username.lowercase() == selfName) {
                entry.copy(
                    unlockedLevel = max(entry.unlockedLevel, playerState.unlockedLevel),
                    highScore = max(entry.highScore, playerState.highScore),
                    totalStars = max(entry.totalStars, getTotalStars())
                )
            } else entry
        }
        return when (leaderboardSort) {
            LeaderboardSort.HIGH_SCORE -> base.sortedWith(compareByDescending<LeaderboardEntry> { it.highScore }.thenByDescending { it.unlockedLevel })
            LeaderboardSort.UNLOCKED_LEVEL -> base.sortedWith(compareByDescending<LeaderboardEntry> { it.unlockedLevel }.thenByDescending { it.highScore })
            LeaderboardSort.TOTAL_STARS -> base.sortedWith(compareByDescending<LeaderboardEntry> { it.totalStars }.thenByDescending { it.highScore })
        }
    }

    // ==========================================
    // NAVIGASI HOME <-> GAMEPLAY
    // ==========================================
    fun enterGameFromHome() {
        syncLivesRegen()
        val hasSaved = hasSavedGame()
        if (!hasSaved && playerState.lives <= 0) {
            showLivesModal = true
            return
        }
        sound.playSelect()
        isInGame = true
        resumeOrStartLevel()
    }

    fun backToHome() {
        activeRunId++
        isAnimating = false
        activeBooster = null
        boosterSwapFirst = null
        clearHint()
        if (moves > 0 && !isLevelObjectiveMet()) {
            finalizePendingBoardStateSync()
            saveSession()
        }
        isInGame = false
    }

    // ==========================================
    // ENGINE PAPAN MATCH-3
    // ==========================================
    private fun copyBoard(src: Array<Array<Cell>>): Array<Array<Cell>> =
        Array(GameConstants.BOARD_SIZE) { r -> Array(GameConstants.BOARD_SIZE) { c -> src[r][c] } }

    private fun copyBoardWithoutMotion(src: Array<Array<Cell>>): Array<Array<Cell>> =
        Array(GameConstants.BOARD_SIZE) { r ->
            Array(GameConstants.BOARD_SIZE) { c ->
                val cell = src[r][c]
                if (cell.fromRow != null || cell.fromCol != null) {
                    cell.copy(fromRow = null, fromCol = null)
                } else {
                    cell
                }
            }
        }

    private fun publishBoard(
        grid: Array<Array<Cell>>,
        kind: MotionKind = MotionKind.NONE,
        durationMs: Long = 180L
    ) {
        board = copyBoard(grid)
        if (kind != MotionKind.NONE) {
            motionKind = kind
            motionDurationMs = durationMs
            motionEpoch++
        }
    }

    private fun saveSession() {
        storage.saveBoardSession(
            ActiveBoardSession(
                currentLevel = currentLevel,
                board = board,
                score = score,
                moves = moves,
                collectedCount = collectedCount,
                initialIce = initialIce,
                initialJelly = initialJelly,
                initialBox = initialBox,
                initialStone = initialStone
            )
        )
    }

    private fun syncObstacleCountsFromBoard(grid: Array<Array<Cell>> = board): Int {
        var ice = 0
        var jelly = 0
        var box = 0
        var stone = 0
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                val cell = grid[r][c]
                if (cell.destroying) continue
                when (cell.type) {
                    -2 -> ice++
                    -3 -> jelly++
                    -4 -> box++
                    -5 -> stone++
                }
            }
        }
        iceRemaining = ice
        jellyRemaining = jelly
        boxRemaining = box
        stoneRemaining = stone
        return ice + jelly + box + stone
    }

    private fun finalizePendingBoardStateSync() {
        val grid = copyBoard(board)
        val candyCount = max(3, levelConfig.candyTypes)
        var maxUid = nextUid - 1L
        val seenUids = HashSet<Long>()

        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                val cell = grid[r][c]
                if (cell.isHole) {
                    grid[r][c] = cell.copy(destroying = false, justHit = false, spawnSpecial = false)
                    continue
                }
                if (cell.destroying || cell.isEmpty) {
                    grid[r][c] = Cell(type = -99)
                    continue
                }
                var sp = if (cell.special == SpecialType.WRAPPED_ARMED) SpecialType.WRAPPED else cell.special
                var hp = cell.hp
                if (cell.isObstacle) {
                    sp = SpecialType.NONE
                    if (hp < 1) hp = 1
                }
                if (cell.uid > maxUid) maxUid = cell.uid
                grid[r][c] = cell.copy(
                    special = sp,
                    hp = hp,
                    destroying = false,
                    justHit = false,
                    spawnSpecial = false,
                    fromRow = null,
                    fromCol = null
                )
            }
        }
        nextUid = max(nextUid, maxUid + 1L)

        for (c in 0 until GameConstants.BOARD_SIZE) {
            val valid = mutableListOf<Cell>()
            for (r in GameConstants.BOARD_SIZE - 1 downTo 0) {
                val cell = grid[r][c]
                if (!cell.isHole && !cell.isEmpty) {
                    val uid = if (cell.uid <= 0L || !seenUids.add(cell.uid)) {
                        val u = allocUid()
                        seenUids.add(u)
                        u
                    } else cell.uid
                    valid.add(cell.copy(uid = uid))
                }
            }
            var idx = 0
            for (r in GameConstants.BOARD_SIZE - 1 downTo 0) {
                if (grid[r][c].isHole) continue
                grid[r][c] = if (idx < valid.size) {
                    valid[idx++]
                } else {
                    val u = allocUid()
                    seenUids.add(u)
                    Cell(uid = u, type = Random.nextInt(candyCount))
                }
            }
        }
        syncObstacleCountsFromBoard(grid)
        publishBoard(grid, MotionKind.NONE)
    }

    private fun resumeOrStartLevel() {
        val saved = storage.loadBoardSession()
        if (saved != null && saved.moves > 0 && saved.currentLevel >= playerState.unlockedLevel) {
            activeRunId++
            currentLevel = saved.currentLevel
            levelConfig = LevelsRepository.getLevelConfig(currentLevel)
            score = saved.score
            moves = saved.moves
            collectedCount = saved.collectedCount
            board = saved.board
            finalizePendingBoardStateSync()
            initialIce = max(iceRemaining, saved.initialIce)
            initialJelly = max(jellyRemaining, saved.initialJelly)
            initialBox = max(boxRemaining, saved.initialBox)
            initialStone = max(stoneRemaining, saved.initialStone)
            selectedTile = null
            hintPair = null
            isAnimating = false
            activeBooster = null
            boosterSwapFirst = null
            lifeLossCharged = false
            clutchAssistUsed = false
            resultModal = ResultModalState()

            if (countSwappableCells() < 8 || findValidMove() == null) {
                if (countSwappableCells() >= 6) shuffleBoard(false)
                if (countSwappableCells() < 8 || findValidMove() == null) rescueWithExplosiveItems(false)
            }
            saveSession()
            scheduleHint()
            return
        }
        if (saved != null && saved.currentLevel < playerState.unlockedLevel) {
            storage.clearBoardSession()
        }
        currentLevel = max(currentLevel, playerState.unlockedLevel)
        startLevel(currentLevel)
    }

    fun startLevel(lvl: Int) {
        activeRunId++
        clearHint()
        currentLevel = lvl
        var cfg = LevelsRepository.getLevelConfig(lvl)
        if (lvl >= 10 && lvl % 5 == 0) {
            cfg = cfg.copy(type = "mixed", name = "Tantangan Santai Lv.$lvl")
        }
        levelConfig = cfg
        score = 0
        moves = LevelsRepository.calculateDynamicMoves(cfg)
        collectedCount = 0
        selectedTile = null
        hintPair = null
        isAnimating = false
        activeBooster = null
        boosterSwapFirst = null
        lifeLossCharged = false
        clutchAssistUsed = false
        resultModal = ResultModalState()

        val holeSet = cfg.holes.map { "${it.r},${it.c}" }.toHashSet()
        val grid = Array(GameConstants.BOARD_SIZE) { r ->
            Array(GameConstants.BOARD_SIZE) { c ->
                if ("$r,$c" in holeSet) Cell(type = -1) else Cell(type = -99)
            }
        }

        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (grid[r][c].isHole) continue
                val forbidden = HashSet<Int>()
                if (c >= 2 && grid[r][c - 1].isCandy && grid[r][c - 1].type == grid[r][c - 2].type) {
                    forbidden.add(grid[r][c - 1].type)
                }
                if (r >= 2 && grid[r - 1][c].isCandy && grid[r - 1][c].type == grid[r - 2][c].type) {
                    forbidden.add(grid[r - 1][c].type)
                }
                val allowed = (0 until cfg.candyTypes).filter { it !in forbidden }
                val chosen = if (allowed.isNotEmpty()) allowed.random() else 0
                grid[r][c] = Cell(
                    uid = allocUid(),
                    type = chosen,
                    special = rollNaturalSpecial(0.08),
                    fromRow = (r - GameConstants.BOARD_SIZE - 1).toFloat(),
                    fromCol = c.toFloat()
                )
            }
        }

        val candidates = mutableListOf<GridPos>()
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (grid[r][c].isCandy) candidates.add(GridPos(r, c))
            }
        }
        candidates.shuffle()

        var iceToSpawn = if (cfg.type == "ice" || cfg.type == "mixed") max(cfg.iceCount, 5) else cfg.iceCount
        var jellyToSpawn = if (cfg.type == "jelly" || cfg.type == "mixed") max(cfg.jellyCount, 6) else cfg.jellyCount
        var boxToSpawn = if (cfg.boxCount > 0) cfg.boxCount else if (lvl >= 6 && lvl % 4 == 2) 2 else 0
        var stoneToSpawn = if (cfg.stoneCount > 0) cfg.stoneCount else if (lvl >= 15 && lvl % 5 == 0) 1 else 0

        if (lvl >= 10 && lvl % 5 == 0) {
            iceToSpawn = max(iceToSpawn, 3)
            jellyToSpawn = max(jellyToSpawn, 3)
            boxToSpawn = max(boxToSpawn, 2)
            stoneToSpawn = max(stoneToSpawn, 1)
        }

        val playableSlots = candidates.size
        val minOpenCandies = max(32, ceil(playableSlots * 0.62).toInt())
        val maxTotalObs = max(4, playableSlots - minOpenCandies)
        val totalReq = iceToSpawn + jellyToSpawn + boxToSpawn + stoneToSpawn
        if (totalReq > maxTotalObs) {
            val ratio = maxTotalObs.toDouble() / totalReq
            fun scaleMin(v: Int) = if (v > 0) max(1, (v * ratio).toInt()) else 0
            iceToSpawn = scaleMin(iceToSpawn)
            jellyToSpawn = scaleMin(jellyToSpawn)
            boxToSpawn = scaleMin(boxToSpawn)
            stoneToSpawn = scaleMin(stoneToSpawn)
            while (iceToSpawn + jellyToSpawn + boxToSpawn + stoneToSpawn > maxTotalObs) {
                when {
                    jellyToSpawn >= iceToSpawn && jellyToSpawn > 1 -> jellyToSpawn--
                    iceToSpawn > 1 -> iceToSpawn--
                    boxToSpawn > 1 -> boxToSpawn--
                    stoneToSpawn > 1 -> stoneToSpawn--
                    stoneToSpawn > 0 -> stoneToSpawn--
                    boxToSpawn > 0 -> boxToSpawn--
                    else -> break
                }
            }
        }

        fun placeObs(obsType: Int, count: Int, hpFn: () -> Int) {
            repeat(count) {
                if (candidates.isEmpty()) return@repeat
                val pos = candidates.removeAt(candidates.lastIndex)
                val hp = hpFn()
                grid[pos.r][pos.c] = Cell(
                    uid = allocUid(),
                    type = obsType,
                    hp = hp,
                    maxHp = hp,
                    fromRow = (pos.r - GameConstants.BOARD_SIZE - 1).toFloat(),
                    fromCol = pos.c.toFloat()
                )
            }
        }

        placeObs(-2, iceToSpawn) { if (lvl >= 12 && Random.nextFloat() < 0.25f) 2 else 1 }
        placeObs(-3, jellyToSpawn) { if (lvl >= 14 && Random.nextFloat() < 0.25f) 2 else 1 }
        placeObs(-4, boxToSpawn) { if (lvl >= 10 && Random.nextFloat() < 0.35f) 2 else 1 }
        placeObs(-5, stoneToSpawn) { 2 }

        val totalObs = iceToSpawn + jellyToSpawn + boxToSpawn + stoneToSpawn
        if (candidates.size >= 3) {
            val bonusExplosives = if (totalObs >= 8) 3 else 2
            val starterPool = listOf(SpecialType.WRAPPED, SpecialType.FISH, SpecialType.STRIPED_H, SpecialType.STRIPED_V, SpecialType.BOMB)
            repeat(bonusExplosives) {
                if (candidates.isEmpty()) return@repeat
                val pos = candidates.removeAt(candidates.lastIndex)
                if (grid[pos.r][pos.c].isCandy && grid[pos.r][pos.c].special == SpecialType.NONE) {
                    grid[pos.r][pos.c] = grid[pos.r][pos.c].copy(special = starterPool.random())
                }
            }
        }

        board = grid
        if (analyzeMatches().cells.isNotEmpty() || findValidMove() == null) {
            shuffleBoard(false)
        }
        if (countSwappableCells() < 8 || findValidMove() == null) {
            rescueWithExplosiveItems(false)
        }

        val introGrid = copyBoard(board)
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (!introGrid[r][c].isHole) {
                    introGrid[r][c] = introGrid[r][c].copy(
                        fromRow = (r - GameConstants.BOARD_SIZE - 1).toFloat(),
                        fromCol = c.toFloat()
                    )
                }
            }
        }

        syncObstacleCountsFromBoard(introGrid)
        initialIce = iceRemaining
        initialJelly = jellyRemaining
        initialBox = boxRemaining
        initialStone = stoneRemaining

        val runId = activeRunId
        isAnimating = true
        publishBoard(introGrid, MotionKind.GRAVITY, 390L)
        saveSession()
        viewModelScope.launch {
            delay(410L)
            if (runId != activeRunId) return@launch
            publishBoard(copyBoardWithoutMotion(board), MotionKind.NONE)
            isAnimating = false
            scheduleHint()
        }
    }

    private fun rollNaturalSpecial(chance: Double): SpecialType {
        if (Random.nextDouble() > chance) return SpecialType.NONE
        val r = Random.nextDouble()
        return when {
            r < 0.34 -> SpecialType.FISH
            r < 0.56 -> SpecialType.STRIPED_H
            r < 0.78 -> SpecialType.STRIPED_V
            r < 0.93 -> SpecialType.WRAPPED
            else -> SpecialType.BOMB
        }
    }

    private fun isValidCell(r: Int, c: Int, grid: Array<Array<Cell>> = board): Boolean =
        r in 0 until GameConstants.BOARD_SIZE && c in 0 until GameConstants.BOARD_SIZE && !grid[r][c].isHole

    private fun isSwappableCell(r: Int, c: Int, grid: Array<Array<Cell>> = board): Boolean =
        isValidCell(r, c, grid) && grid[r][c].isCandy

    private fun countSwappableCells(grid: Array<Array<Cell>> = board): Int {
        var count = 0
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (isSwappableCell(r, c, grid)) count++
            }
        }
        return count
    }

    // ==========================================
    // INPUT TAP, DRAG & BOOSTER
    // ==========================================
    fun onBoardTap(r: Int, c: Int) {
        if (r !in 0 until GameConstants.BOARD_SIZE || c !in 0 until GameConstants.BOARD_SIZE) return
        if (isAnimating || moves <= 0) return

        val booster = activeBooster
        if (booster != null) {
            handleBoosterTileClick(booster, r, c)
            return
        }

        if (!isSwappableCell(r, c)) return

        val sel = selectedTile
        if (sel == null) {
            selectedTile = GridPos(r, c)
            sound.playSelect()
            return
        }
        if (sel.r == r && sel.c == c) {
            selectedTile = null
            if (board[r][c].special != SpecialType.NONE) {
                activateSingleSpecial(r, c)
            }
            return
        }
        val adj = abs(sel.r - r) + abs(sel.c - c) == 1
        if (adj && isSwappableCell(sel.r, sel.c) && isSwappableCell(r, c)) {
            selectedTile = null
            attemptSwap(sel.r, sel.c, r, c)
        } else {
            selectedTile = GridPos(r, c)
            sound.playSelect()
        }
    }

    fun onBoardSwipe(r1: Int, c1: Int, dr: Int, dc: Int, dragRatio: Float = 0f) {
        if (isAnimating || moves <= 0 || activeBooster != null) return
        val r2 = r1 + dr
        val c2 = c1 + dc
        if (!isSwappableCell(r1, c1) || !isSwappableCell(r2, c2)) {
            sound.playInvalidSwap()
            return
        }
        selectedTile = null
        attemptSwap(r1, c1, r2, c2, dragRatio)
    }

    private fun swapData(
        grid: Array<Array<Cell>>,
        r1: Int,
        c1: Int,
        r2: Int,
        c2: Int,
        dragRatio: Float = 0f
    ) {
        val clampedRatio = dragRatio.coerceIn(0f, 0.48f)
        val partnerRatio = clampedRatio * 0.55f
        val a = grid[r1][c1]
        val b = grid[r2][c2]
        grid[r1][c1] = a.copy(
            uid = b.uid,
            type = b.type,
            special = b.special,
            fromRow = r2 + (r1 - r2) * partnerRatio,
            fromCol = c2 + (c1 - c2) * partnerRatio
        )
        grid[r2][c2] = b.copy(
            uid = a.uid,
            type = a.type,
            special = a.special,
            fromRow = r1 + (r2 - r1) * clampedRatio,
            fromCol = c1 + (c2 - c1) * clampedRatio
        )
    }

    private fun activateSingleSpecial(r: Int, c: Int) {
        if (isAnimating || moves <= 0 || board[r][c].special == SpecialType.NONE) return
        val runId = activeRunId
        isAnimating = true
        clearHint()
        moves--
        viewModelScope.launch {
            destroySetWithChainReaction(setOf(GridPos(r, c)), 1, runId)
            if (runId != activeRunId) return@launch
            applyGravityAndCascade(2, runId)
            if (runId != activeRunId) return@launch
            finishTurn(runId)
        }
    }

    private fun attemptSwap(r1: Int, c1: Int, r2: Int, c2: Int, dragRatio: Float = 0f) {
        val runId = activeRunId
        isAnimating = true
        clearHint()
        lastSwapCoords = GridPos(r1, c1) to GridPos(r2, c2)
        sound.playSwap()

        val grid = copyBoardWithoutMotion(board)
        swapData(grid, r1, c1, r2, c2, dragRatio)
        spawnParticles((r1 + r2) / 2f, (c1 + c2) / 2f, Color.White, null, 4)
        publishBoard(grid, MotionKind.SWAP, 175L)

        viewModelScope.launch {
            delay(195L)
            if (runId != activeRunId) return@launch

            val cellA = board[r1][c1]
            val cellB = board[r2][c2]

            val comboHandled = handleSpecialSwapCombo(r1, c1, r2, c2, cellA, cellB, runId)
            if (runId != activeRunId) return@launch
            if (comboHandled) {
                moves--
                applyGravityAndCascade(2, runId)
                if (runId != activeRunId) return@launch
                finishTurn(runId)
                return@launch
            }

            val matchData = analyzeMatches()
            if (matchData.cells.isEmpty()) {
                sound.playInvalidSwap()
                val backGrid = copyBoardWithoutMotion(board)
                swapData(backGrid, r1, c1, r2, c2, 0f)
                publishBoard(backGrid, MotionKind.SWAP, 175L)
                delay(195L)
                if (runId != activeRunId) return@launch
                publishBoard(copyBoardWithoutMotion(board), MotionKind.NONE)
                isAnimating = false
                scheduleHint()
                return@launch
            }

            moves--
            processMatchesCascade(matchData, 1, runId)
            if (runId != activeRunId) return@launch
            finishTurn(runId)
        }
    }

    private suspend fun finishTurn(runId: Long) {
        if (runId != activeRunId) return

        val leftoverBombs = mutableSetOf<GridPos>()
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (board[r][c].special == SpecialType.WRAPPED_ARMED) {
                    leftoverBombs.add(GridPos(r, c))
                }
            }
        }
        if (leftoverBombs.isNotEmpty()) {
            destroySetWithChainReaction(leftoverBombs, 2, runId)
            if (runId != activeRunId) return
            applyGravityAndCascade(2, runId)
            if (runId != activeRunId) return
        }

        if (countSwappableCells() < 6 || findValidMove() == null) {
            if (countSwappableCells() >= 6) {
                showComboToast("ACAK PAPAN!")
                shuffleBoard(true)
                delay(430L)
                if (runId != activeRunId) return
            }
            if (countSwappableCells() < 6 || findValidMove() == null) {
                rescueWithExplosiveItems(true)
                delay(400L)
                if (runId != activeRunId) return
            }
        }

        if (!isLevelObjectiveMet() && moves in 1..4 && !clutchAssistUsed) {
            val normals = mutableListOf<GridPos>()
            for (r in 0 until GameConstants.BOARD_SIZE) {
                for (c in 0 until GameConstants.BOARD_SIZE) {
                    if (isSwappableCell(r, c) && board[r][c].special == SpecialType.NONE) {
                        normals.add(GridPos(r, c))
                    }
                }
            }
            if (normals.isNotEmpty()) {
                clutchAssistUsed = true
                normals.shuffle()
                val g = copyBoard(board)
                val p1 = normals[0]
                g[p1.r][p1.c] = g[p1.r][p1.c].copy(special = SpecialType.BOMB, spawnSpecial = true)
                if (normals.size >= 2) {
                    val p2 = normals[1]
                    g[p2.r][p2.c] = g[p2.r][p2.c].copy(special = SpecialType.FISH, spawnSpecial = true)
                }
                sound.playSpecialSpawn()
                showComboToast("BANTUAN SANTAI!")
                publishBoard(g, MotionKind.NONE)
                delay(320L)
                if (runId != activeRunId) return
            }
        }

        finalizePendingBoardStateSync()
        isAnimating = false
        saveSession()
        checkGameState(runId)
        if (runId == activeRunId && moves > 0 && !isAnimating) {
            scheduleHint()
        }
    }

    // ==========================================
    // KOMBINASI SPECIAL & CHAIN REACTION
    // ==========================================
    private suspend fun handleSpecialSwapCombo(
        r1: Int, c1: Int, r2: Int, c2: Int, cellA: Cell, cellB: Cell, runId: Long
    ): Boolean {
        val spA = cellA.special
        val spB = cellB.special
        if (spA == SpecialType.NONE || spB == SpecialType.NONE) {
            // Color Bomb + normal candy also counts!
            if (spA != SpecialType.BOMB && spB != SpecialType.BOMB) return false
        }

        val toDestroy = linkedSetOf<GridPos>()
        var comboBonusPts = 0
        fun addCoord(r: Int, c: Int) {
            if (isValidCell(r, c)) toDestroy.add(GridPos(r, c))
        }

        if (spA == SpecialType.BOMB && spB == SpecialType.BOMB) {
            comboBonusPts = ScoreRules.getSpecialComboBonus(1800, currentLevel)
            showComboToast("MEGA NOVA!")
            sound.playColorBomb()
            sound.playExplosion()
            spawnShockwave(r2, c2, Color.White, 4.5f)
            for (r in 0 until GameConstants.BOARD_SIZE) {
                spawnBeam(true, r)
                for (c in 0 until GameConstants.BOARD_SIZE) addCoord(r, c)
            }
        } else if (spA == SpecialType.BOMB || spB == SpecialType.BOMB) {
            val bombPos = if (spA == SpecialType.BOMB) GridPos(r1, c1) else GridPos(r2, c2)
            val other = if (spA == SpecialType.BOMB) cellB else cellA
            val targetColor = other.type
            val inherited = other.special

            comboBonusPts = ScoreRules.getSpecialComboBonus(if (inherited != SpecialType.NONE) 1200 else 650, currentLevel)
            addCoord(bombPos.r, bombPos.c)
            showComboToast(if (inherited != SpecialType.NONE) "SUPER COLOR COMBO!" else "COLOR BOMB!")
            sound.playColorBomb()
            spawnShockwave(bombPos.r, bombPos.c, Color(0xFFEC4899), 2.4f)

            val beamColor = particlePalette.getOrElse(targetColor) { Color(0xFFEC4899) }
            val targets = mutableListOf<GridPos>()
            for (r in 0 until GameConstants.BOARD_SIZE) {
                for (c in 0 until GameConstants.BOARD_SIZE) {
                    if (board[r][c].type == targetColor) targets.add(GridPos(r, c))
                }
            }
            val g = copyBoard(board)
            targets.forEachIndexed { idx, t ->
                if (runId != activeRunId) return true
                spawnColorZapBeam(bombPos.r, bombPos.c, t.r, t.c, beamColor)
                if (inherited != SpecialType.NONE) {
                    val newSp = if (inherited == SpecialType.BOMB) SpecialType.WRAPPED else inherited
                    g[t.r][t.c] = g[t.r][t.c].copy(special = newSp, spawnSpecial = true)
                    publishBoard(g, MotionKind.NONE)
                }
                addCoord(t.r, t.c)
                if (idx % 2 == 0) delay(28L)
            }
            delay(if (inherited != SpecialType.NONE) 220L else 120L)
            if (runId != activeRunId) return true
        } else if (spA != SpecialType.NONE && spB != SpecialType.NONE) {
            addCoord(r1, c1)
            addCoord(r2, c2)
            val aStriped = spA == SpecialType.STRIPED_H || spA == SpecialType.STRIPED_V
            val bStriped = spB == SpecialType.STRIPED_H || spB == SpecialType.STRIPED_V

            when {
                aStriped && bStriped -> {
                    comboBonusPts = ScoreRules.getSpecialComboBonus(550, currentLevel)
                    showComboToast("CROSS LASER!")
                    sound.playLaser()
                    spawnShockwave(r2, c2, Color(0xFF38BDF8), 2.0f)
                    spawnBeam(true, r2)
                    spawnBeam(false, c2)
                    for (i in 0 until GameConstants.BOARD_SIZE) {
                        addCoord(r2, i)
                        addCoord(i, c2)
                    }
                }
                (aStriped && spB == SpecialType.WRAPPED) || (spA == SpecialType.WRAPPED && bStriped) -> {
                    comboBonusPts = ScoreRules.getSpecialComboBonus(900, currentLevel)
                    showComboToast("GIANT BLAST!")
                    sound.playLaser()
                    sound.playExplosion()
                    spawnShockwave(r2, c2, Color(0xFFFB923C), 3.2f)
                    for (d in -1..1) {
                        if (r2 + d in 0 until GameConstants.BOARD_SIZE) spawnBeam(true, r2 + d)
                        if (c2 + d in 0 until GameConstants.BOARD_SIZE) spawnBeam(false, c2 + d)
                        for (i in 0 until GameConstants.BOARD_SIZE) {
                            addCoord(r2 + d, i)
                            addCoord(i, c2 + d)
                        }
                    }
                }
                spA == SpecialType.WRAPPED && spB == SpecialType.WRAPPED -> {
                    comboBonusPts = ScoreRules.getSpecialComboBonus(1000, currentLevel)
                    showComboToast("ULTRA BOOM!")
                    sound.playExplosion()
                    spawnShockwave(r2, c2, Color(0xFFFACC15), 3.6f)
                    for (dr in -2..2) {
                        for (dc in -2..2) addCoord(r2 + dr, c2 + dc)
                    }
                }
                spA == SpecialType.FISH && spB == SpecialType.FISH -> {
                    comboBonusPts = ScoreRules.getSpecialComboBonus(650, currentLevel)
                    showComboToast("TRIPLE ROCKET!")
                    sound.playRocket()
                    val targets = pickSmartTargets(3, toDestroy)
                    targets.forEach { t ->
                        flyRocketToTarget(r2, c2, t.r, t.c)
                        addCoord(t.r, t.c)
                    }
                    delay(250L)
                    if (runId != activeRunId) return true
                }
                spA == SpecialType.FISH || spB == SpecialType.FISH -> {
                    comboBonusPts = ScoreRules.getSpecialComboBonus(800, currentLevel)
                    val otherSp = if (spA == SpecialType.FISH) spB else spA
                    showComboToast("ROCKET BLAST!")
                    sound.playRocket()
                    val targets = pickSmartTargets(1, toDestroy)
                    val g = copyBoard(board)
                    targets.forEach { t ->
                        flyRocketToTarget(r2, c2, t.r, t.c)
                        addCoord(t.r, t.c)
                        val targetCell = g[t.r][t.c]
                        if (targetCell.isObstacle) {
                            when (otherSp) {
                                SpecialType.STRIPED_H -> {
                                    spawnBeam(true, t.r)
                                    for (i in 0 until GameConstants.BOARD_SIZE) addCoord(t.r, i)
                                }
                                SpecialType.STRIPED_V -> {
                                    spawnBeam(false, t.c)
                                    for (i in 0 until GameConstants.BOARD_SIZE) addCoord(i, t.c)
                                }
                                SpecialType.WRAPPED -> {
                                    spawnShockwave(t.r, t.c, Color(0xFFFACC15), 2.2f)
                                    for (dr in -1..1) for (dc in -1..1) addCoord(t.r + dr, t.c + dc)
                                }
                                else -> Unit
                            }
                        } else {
                            g[t.r][t.c] = targetCell.copy(special = otherSp)
                        }
                    }
                    publishBoard(g, MotionKind.NONE)
                    delay(230L)
                    if (runId != activeRunId) return true
                }
            }
        } else return false

        if (comboBonusPts > 0) {
            score += comboBonusPts
            spawnParticles(r2.toFloat(), c2.toFloat(), Color(0xFFFDE047), "+${fmtScore(comboBonusPts)}", 6)
        }

        destroySetWithChainReaction(toDestroy, 2, runId)
        return true
    }

    private suspend fun destroySetWithChainReaction(coordSet: Set<GridPos>, combo: Int, runId: Long) {
        val queue = ArrayDeque(coordSet)
        val processed = linkedSetOf<GridPos>()
        var hadLaser = false
        var hadBomb = false
        var hadRocket = false
        var hadColorBomb = false
        var hadObstacleHit = false

        while (queue.isNotEmpty()) {
            val pos = queue.removeFirst()
            if (!processed.add(pos)) continue
            val cell = board.getOrNull(pos.r)?.getOrNull(pos.c) ?: continue
            if (cell.isHole || cell.isEmpty || cell.destroying) continue

            when (cell.special) {
                SpecialType.STRIPED_H -> {
                    hadLaser = true
                    spawnBeam(true, pos.r)
                    spawnShockwave(pos.r, pos.c, Color(0xFF38BDF8), 1.5f)
                    for (i in 0 until GameConstants.BOARD_SIZE) queue.addLast(GridPos(pos.r, i))
                }
                SpecialType.STRIPED_V -> {
                    hadLaser = true
                    spawnBeam(false, pos.c)
                    spawnShockwave(pos.r, pos.c, Color(0xFFFB7185), 1.5f)
                    for (i in 0 until GameConstants.BOARD_SIZE) queue.addLast(GridPos(i, pos.c))
                }
                SpecialType.WRAPPED, SpecialType.WRAPPED_ARMED -> {
                    hadBomb = true
                    spawnShockwave(pos.r, pos.c, Color(0xFFFACC15), 2.3f)
                    for (dr in -1..1) {
                        for (dc in -1..1) {
                            if (isValidCell(pos.r + dr, pos.c + dc)) {
                                queue.addLast(GridPos(pos.r + dr, pos.c + dc))
                            }
                        }
                    }
                }
                SpecialType.FISH -> {
                    hadRocket = true
                    pickSmartTargets(1, processed).forEach { t ->
                        flyRocketToTarget(pos.r, pos.c, t.r, t.c)
                        queue.addLast(t)
                    }
                }
                SpecialType.BOMB -> {
                    hadColorBomb = true
                    val randColor = pickBestColorOnBoard()
                    val beamColor = particlePalette.getOrElse(randColor) { Color(0xFFEC4899) }
                    spawnShockwave(pos.r, pos.c, Color(0xFFEC4899), 2.0f)
                    for (rr in 0 until GameConstants.BOARD_SIZE) {
                        for (cc in 0 until GameConstants.BOARD_SIZE) {
                            if (board[rr][cc].type == randColor) {
                                spawnColorZapBeam(pos.r, pos.c, rr, cc, beamColor)
                                queue.addLast(GridPos(rr, cc))
                            }
                        }
                    }
                }
                SpecialType.NONE -> Unit
            }
        }

        val initial = processed.toList()
        for (pos in initial) {
            val neighbors = listOf(
                GridPos(pos.r - 1, pos.c),
                GridPos(pos.r + 1, pos.c),
                GridPos(pos.r, pos.c - 1),
                GridPos(pos.r, pos.c + 1)
            )
            for (n in neighbors) {
                if (isValidCell(n.r, n.c) && board[n.r][n.c].isObstacle && !board[n.r][n.c].destroying) {
                    processed.add(n)
                }
            }
        }

        if (hadLaser) sound.playLaser()
        if (hadBomb) sound.playExplosion()
        if (hadRocket) sound.playRocket()
        if (hadColorBomb) sound.playColorBomb()
        sound.playPop(combo)

        if (processed.size >= 5 || combo >= 2 || hadBomb || hadLaser) {
            shakeEpoch++
        }

        val hasSpecialBlast = hadLaser || hadBomb || hadRocket || hadColorBomb
        val grid = copyBoardWithoutMotion(board)
        var totalPts = 0
        var anchor: Pair<GridPos, Color>? = null

        for (pos in processed) {
            val cell = grid[pos.r][pos.c]
            if (cell.isHole || cell.isEmpty || cell.destroying) continue

            if (cell.isObstacle) {
                hadObstacleHit = true
                val obsColor = when (cell.type) {
                    -2 -> Color(0xFF7DD3FC)
                    -3 -> Color(0xFFFDE047)
                    -4 -> Color(0xFFFB923C)
                    else -> Color(0xFF94A3B8)
                }
                val newHp = max(0, cell.hp - 1)
                val obsPts = if (newHp > 0) {
                    ScoreRules.getObstacleHitPoints(25, currentLevel)
                } else {
                    ScoreRules.getObstacleDestroyPoints(cell.type, currentLevel)
                }
                spawnParticles(
                    pos.r.toFloat(),
                    pos.c.toFloat(),
                    obsColor,
                    if (newHp > 0) "RETAK! +${fmtScore(obsPts)}" else "+${fmtScore(obsPts)}",
                    6
                )
                if (newHp > 0) {
                    grid[pos.r][pos.c] = cell.copy(hp = newHp, justHit = true)
                    score += obsPts
                } else {
                    grid[pos.r][pos.c] = cell.copy(hp = 0, destroying = true, special = SpecialType.NONE)
                    score += obsPts
                    spawnFlyingCollect(pos.r.toFloat(), pos.c.toFloat(), candyType = -1, obstacleType = cell.type)
                }
                continue
            }

            val pts = ScoreRules.getTileClearPoints(cell.special, combo, hasSpecialBlast, currentLevel)
            val color = particlePalette.getOrElse(cell.type) { Color.White }
            if (levelConfig.type == "collect" && cell.type == levelConfig.targetCandy) {
                collectedCount++
                spawnFlyingCollect(pos.r.toFloat(), pos.c.toFloat(), candyType = cell.type, obstacleType = 0)
            }
            if (cell.special != SpecialType.NONE) {
                anchor = pos to Color(0xFFFDE047)
            } else if (anchor == null) {
                anchor = pos to color
            }
            spawnParticles(pos.r.toFloat(), pos.c.toFloat(), color, null, if (cell.special != SpecialType.NONE) 8 else 5)

            grid[pos.r][pos.c] = if (cell.special == SpecialType.WRAPPED) {
                cell.copy(special = SpecialType.WRAPPED_ARMED, spawnSpecial = true)
            } else {
                cell.copy(destroying = true)
            }
            totalPts += pts
            score += pts
        }

        if (hadObstacleHit) sound.playCrack()
        anchor?.let { (p, col) ->
            if (totalPts > 0) spawnParticles(p.r.toFloat(), p.c.toFloat(), col, "+${fmtScore(totalPts)}", 2)
        }

        syncObstacleCountsFromBoard(grid)
        publishBoard(grid, MotionKind.NONE)
        delay(215L)
        if (runId != activeRunId) return

        val cleaned = copyBoard(board)
        for (pos in processed) {
            if (cleaned[pos.r][pos.c].destroying) {
                cleaned[pos.r][pos.c] = Cell(type = -99)
            }
        }
        syncObstacleCountsFromBoard(cleaned)
        publishBoard(cleaned, MotionKind.NONE)
    }

    private suspend fun processMatchesCascade(matchData: MatchResult, combo: Int, runId: Long) {
        if (runId != activeRunId) return
        if (combo > 1) showComboToast(combo)
        lastSwapCoords = null

        if (matchData.specialSpawns.isNotEmpty()) {
            delay(100L)
            if (runId != activeRunId) return
        }

        destroySetWithChainReaction(matchData.cells.toSet(), combo, runId)
        if (runId != activeRunId) return

        if (matchData.specialSpawns.isNotEmpty()) {
            sound.playSpecialSpawn()
            val g = copyBoard(board)
            matchData.specialSpawns.forEach { sp ->
                if (!g[sp.r][sp.c].isHole) {
                    g[sp.r][sp.c] = Cell(
                        uid = allocUid(),
                        type = sp.type,
                        special = sp.special,
                        spawnSpecial = true
                    )
                    spawnShockwave(sp.r, sp.c, Color.White, 1.25f)
                    val spawnBonus = ScoreRules.getSpecialSpawnBonus(sp.special, combo, currentLevel)
                    if (spawnBonus > 0) {
                        score += spawnBonus
                        spawnParticles(sp.r.toFloat(), sp.c.toFloat(), Color(0xFFFDE047), "+${fmtScore(spawnBonus)}", 4)
                    }
                }
            }
            publishBoard(g, MotionKind.NONE)
            delay(150L)
            if (runId != activeRunId) return
        }

        applyGravityAndCascade(combo + 1, runId)
    }

    private suspend fun applyGravityAndCascade(nextCombo: Int, runId: Long) {
        if (runId != activeRunId) return
        val candyCount = max(3, levelConfig.candyTypes)
        val grid = copyBoard(board)
        var maxDrop = 0

        for (c in 0 until GameConstants.BOARD_SIZE) {
            val valid = mutableListOf<Pair<Int, Cell>>()
            for (r in GameConstants.BOARD_SIZE - 1 downTo 0) {
                val cell = grid[r][c]
                if (!cell.isHole && !cell.isEmpty && !cell.destroying) {
                    valid.add(r to cell)
                }
            }
            var openSlots = 0
            for (r in GameConstants.BOARD_SIZE - 1 downTo 0) {
                if (!grid[r][c].isHole) openSlots++
            }
            val newCount = openSlots - valid.size
            var idx = 0
            var spawnIdx = 0

            for (r in GameConstants.BOARD_SIZE - 1 downTo 0) {
                if (grid[r][c].isHole) continue
                if (idx < valid.size) {
                    val (fromR, existing) = valid[idx++]
                    val dist = r - fromR
                    if (dist > maxDrop) maxDrop = dist
                    grid[r][c] = existing.copy(
                        fromRow = fromR.toFloat(),
                        fromCol = c.toFloat(),
                        spawnSpecial = false,
                        justHit = false
                    )
                } else {
                    spawnIdx++
                    val spawnRow = (-newCount + (newCount - spawnIdx) - 0.5f)
                    val dist = ceil((r - spawnRow).toDouble()).toInt()
                    if (dist > maxDrop) maxDrop = dist
                    val preferCollect = levelConfig.type == "collect" && Random.nextFloat() < 0.25f
                    val candyType = if (preferCollect) levelConfig.targetCandy else Random.nextInt(candyCount)
                    grid[r][c] = Cell(
                        uid = allocUid(),
                        type = candyType,
                        special = rollNaturalSpecial(0.03),
                        fromRow = spawnRow,
                        fromCol = c.toFloat()
                    )
                }
            }
        }

        val dropMs = min(390L, max(200L, 180L + maxDrop * 30L))
        publishBoard(grid, MotionKind.GRAVITY, dropMs)
        delay(dropMs + 40L)
        if (runId != activeRunId) return

        val nextMatch = analyzeMatches()
        if (nextMatch.cells.isNotEmpty()) {
            processMatchesCascade(nextMatch, nextCombo, runId)
        }
    }

    // ==========================================
    // DETEKSI MATCH, HINT & ANTI-STUCK
    // ==========================================
    private data class SpecialSpawn(val r: Int, val c: Int, val type: Int, val special: SpecialType)
    private data class MatchGroup(val type: Int, val cells: List<GridPos>)
    private data class MatchResult(val cells: List<GridPos>, val specialSpawns: List<SpecialSpawn>)

    private fun analyzeMatches(grid: Array<Array<Cell>> = board): MatchResult {
        val matched = linkedSetOf<GridPos>()
        val hGroups = mutableListOf<MatchGroup>()
        val vGroups = mutableListOf<MatchGroup>()

        for (r in 0 until GameConstants.BOARD_SIZE) {
            var c = 0
            while (c < GameConstants.BOARD_SIZE - 2) {
                val cell = grid[r][c]
                if (!cell.isCandy || cell.special == SpecialType.BOMB) {
                    c++
                    continue
                }
                val t = cell.type
                if (grid[r][c + 1].type == t && grid[r][c + 1].special != SpecialType.BOMB &&
                    grid[r][c + 2].type == t && grid[r][c + 2].special != SpecialType.BOMB
                ) {
                    val group = mutableListOf<GridPos>()
                    var k = c
                    while (k < GameConstants.BOARD_SIZE && grid[r][k].type == t && grid[r][k].special != SpecialType.BOMB) {
                        val p = GridPos(r, k)
                        group.add(p)
                        matched.add(p)
                        k++
                    }
                    hGroups.add(MatchGroup(t, group))
                    c = k
                } else c++
            }
        }

        for (c in 0 until GameConstants.BOARD_SIZE) {
            var r = 0
            while (r < GameConstants.BOARD_SIZE - 2) {
                val cell = grid[r][c]
                if (!cell.isCandy || cell.special == SpecialType.BOMB) {
                    r++
                    continue
                }
                val t = cell.type
                if (grid[r + 1][c].type == t && grid[r + 1][c].special != SpecialType.BOMB &&
                    grid[r + 2][c].type == t && grid[r + 2][c].special != SpecialType.BOMB
                ) {
                    val group = mutableListOf<GridPos>()
                    var k = r
                    while (k < GameConstants.BOARD_SIZE && grid[k][c].type == t && grid[k][c].special != SpecialType.BOMB) {
                        val p = GridPos(k, c)
                        group.add(p)
                        matched.add(p)
                        k++
                    }
                    vGroups.add(MatchGroup(t, group))
                    r = k
                } else r++
            }
        }

        val spawns = mutableListOf<SpecialSpawn>()
        val used = hashSetOf<GridPos>()

        (hGroups + vGroups).forEach { g ->
            if (g.cells.size >= 5) {
                val pivot = pickPivotCell(g.cells)
                spawns.add(SpecialSpawn(pivot.r, pivot.c, g.type, SpecialType.BOMB))
                used.addAll(g.cells)
            }
        }

        hGroups.forEach { hg ->
            vGroups.forEach { vg ->
                if (hg.type == vg.type) {
                    val inter = hg.cells.firstOrNull { it in vg.cells }
                    if (inter != null && inter !in used) {
                        spawns.add(SpecialSpawn(inter.r, inter.c, hg.type, SpecialType.WRAPPED))
                        used.addAll(hg.cells)
                        used.addAll(vg.cells)
                    }
                }
            }
        }

        hGroups.forEach { g ->
            if (g.cells.size == 4 && g.cells.none { it in used }) {
                val pivot = pickPivotCell(g.cells)
                spawns.add(SpecialSpawn(pivot.r, pivot.c, g.type, SpecialType.STRIPED_V))
                used.addAll(g.cells)
            }
        }
        vGroups.forEach { g ->
            if (g.cells.size == 4 && g.cells.none { it in used }) {
                val pivot = pickPivotCell(g.cells)
                spawns.add(SpecialSpawn(pivot.r, pivot.c, g.type, SpecialType.STRIPED_H))
                used.addAll(g.cells)
            }
        }

        for (r in 0 until GameConstants.BOARD_SIZE - 1) {
            for (c in 0 until GameConstants.BOARD_SIZE - 1) {
                val cell = grid[r][c]
                if (!cell.isCandy || cell.special == SpecialType.BOMB) continue
                val t = cell.type
                val sq = listOf(GridPos(r, c), GridPos(r, c + 1), GridPos(r + 1, c), GridPos(r + 1, c + 1))
                if (sq.all { grid[it.r][it.c].type == t && grid[it.r][it.c].special != SpecialType.BOMB }) {
                    matched.addAll(sq)
                    if (sq.none { it in used }) {
                        val pivot = pickPivotCell(sq)
                        spawns.add(SpecialSpawn(pivot.r, pivot.c, t, SpecialType.FISH))
                        used.addAll(sq)
                    }
                }
            }
        }

        return MatchResult(matched.toList(), spawns)
    }

    private fun pickPivotCell(cells: List<GridPos>): GridPos {
        val last = lastSwapCoords
        if (last != null) {
            val hit = cells.firstOrNull { it == last.first || it == last.second }
            if (hit != null) return hit
        }
        return cells[cells.size / 2]
    }

    private fun pickSmartTargets(count: Int, exclude: Set<GridPos>): List<GridPos> {
        val priority = mutableListOf<GridPos>()
        val fallback = mutableListOf<GridPos>()
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                val p = GridPos(r, c)
                val cell = board[r][c]
                if (cell.isHole || cell.isEmpty || p in exclude) continue
                if (cell.isObstacle || (levelConfig.type == "collect" && cell.type == levelConfig.targetCandy)) {
                    priority.add(p)
                } else {
                    fallback.add(p)
                }
            }
        }
        priority.shuffle()
        fallback.shuffle()
        return (priority + fallback).take(count)
    }

    private fun pickBestColorOnBoard(): Int {
        val counts = IntArray(6)
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                val t = board[r][c].type
                if (t in 0..5) counts[t]++
            }
        }
        var best = 0
        for (i in 1..5) if (counts[i] > counts[best]) best = i
        return best
    }

    private fun findValidMove(grid: Array<Array<Cell>> = board): Pair<GridPos, GridPos>? {
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (!isSwappableCell(r, c, grid)) continue
                val neighbors = listOf(GridPos(r, c + 1), GridPos(r + 1, c))
                for (n in neighbors) {
                    if (!isSwappableCell(n.r, n.c, grid)) continue
                    val a = grid[r][c]
                    val b = grid[n.r][n.c]
                    if (a.special == SpecialType.BOMB || b.special == SpecialType.BOMB ||
                        (a.special != SpecialType.NONE && b.special != SpecialType.NONE)
                    ) {
                        return GridPos(r, c) to n
                    }
                    // Quick test swap
                    val tmpA = grid[r][c]
                    val tmpB = grid[n.r][n.c]
                    grid[r][c] = tmpB
                    grid[n.r][n.c] = tmpA
                    val hasMatch = analyzeMatches(grid).cells.isNotEmpty()
                    grid[r][c] = tmpA
                    grid[n.r][n.c] = tmpB
                    if (hasMatch) return GridPos(r, c) to n
                }
            }
        }
        return null
    }

    private fun shuffleBoard(animate: Boolean) {
        val coords = mutableListOf<GridPos>()
        val pool = mutableListOf<Cell>()
        val grid = copyBoardWithoutMotion(board)
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (grid[r][c].isCandy) {
                    coords.add(GridPos(r, c))
                    pool.add(grid[r][c].copy(fromRow = r.toFloat(), fromCol = c.toFloat()))
                }
            }
        }
        if (coords.size < 3) return

        repeat(25) {
            pool.shuffle()
            coords.forEachIndexed { idx, p ->
                val item = pool[idx]
                grid[p.r][p.c] = item.copy(
                    spawnSpecial = false,
                    fromRow = if (animate) item.fromRow else null,
                    fromCol = if (animate) item.fromCol else null
                )
            }
            if (analyzeMatches(grid).cells.isEmpty() && findValidMove(grid) != null) {
                publishBoard(grid, if (animate) MotionKind.SHUFFLE else MotionKind.NONE, 360L)
                return
            }
        }

        // Force guaranteed valid move pattern
        val candyCount = max(3, levelConfig.candyTypes)
        fun tryForce(line: List<GridPos>, donor: GridPos): Boolean {
            if (line.any { !isSwappableCell(it.r, it.c, grid) } || !isSwappableCell(donor.r, donor.c, grid)) return false
            val saved = (line + donor).map { it to grid[it.r][it.c].type }
            for (t in 0 until candyCount) {
                val alt = (t + 1) % candyCount
                grid[line[0].r][line[0].c] = grid[line[0].r][line[0].c].copy(type = t)
                grid[line[1].r][line[1].c] = grid[line[1].r][line[1].c].copy(type = alt)
                grid[line[2].r][line[2].c] = grid[line[2].r][line[2].c].copy(type = t)
                grid[donor.r][donor.c] = grid[donor.r][donor.c].copy(type = t)
                if (analyzeMatches(grid).cells.isEmpty() && findValidMove(grid) != null) return true
            }
            saved.forEach { (p, t) -> grid[p.r][p.c] = grid[p.r][p.c].copy(type = t) }
            return false
        }

        var forced = false
        for (r in 0 until GameConstants.BOARD_SIZE) {
            if (forced) break
            for (c in 0..GameConstants.BOARD_SIZE - 4) {
                if (tryForce(listOf(GridPos(r, c), GridPos(r, c + 1), GridPos(r, c + 2)), GridPos(r, c + 3)) ||
                    tryForce(listOf(GridPos(r, c + 1), GridPos(r, c + 2), GridPos(r, c + 3)), GridPos(r, c))
                ) {
                    forced = true
                    break
                }
            }
        }
        publishBoard(grid, if (animate) MotionKind.SHUFFLE else MotionKind.NONE, 360L)
    }

    private fun rescueWithExplosiveItems(showToast: Boolean) {
        val grid = copyBoard(board)
        val candyCount = max(3, levelConfig.candyTypes)
        val pool = listOf(SpecialType.WRAPPED, SpecialType.FISH, SpecialType.STRIPED_H, SpecialType.STRIPED_V)
        var spawned = 0

        val obs = mutableListOf<Pair<GridPos, Float>>()
        for (r in 0 until GameConstants.BOARD_SIZE) {
            for (c in 0 until GameConstants.BOARD_SIZE) {
                if (grid[r][c].isObstacle) {
                    obs.add(GridPos(r, c) to (abs(r - 3.5f) + abs(c - 3.5f)))
                }
            }
        }
        obs.sortBy { it.second }

        var swappable = countSwappableCells(grid)
        if (swappable < 8 && obs.isNotEmpty()) {
            val need = min(obs.size, 8 - swappable)
            for (i in 0 until need) {
                val p = obs[i].first
                grid[p.r][p.c] = Cell(
                    uid = allocUid(),
                    type = Random.nextInt(candyCount),
                    special = if (i == 0) SpecialType.WRAPPED else pool.random(),
                    spawnSpecial = true
                )
                spawned++
            }
        }

        board = grid
        if (findValidMove() == null) {
            outer@ for (r in 0 until GameConstants.BOARD_SIZE) {
                for (c in 0 until GameConstants.BOARD_SIZE) {
                    if (!isSwappableCell(r, c, grid)) continue
                    val next = listOf(GridPos(r, c + 1), GridPos(r + 1, c)).firstOrNull { isSwappableCell(it.r, it.c, grid) }
                    if (next != null) {
                        grid[r][c] = grid[r][c].copy(special = SpecialType.BOMB, spawnSpecial = true)
                        grid[next.r][next.c] = grid[next.r][next.c].copy(special = SpecialType.WRAPPED, spawnSpecial = true)
                        spawned += 2
                        break@outer
                    }
                }
            }
        }
        syncObstacleCountsFromBoard(grid)
        publishBoard(grid, MotionKind.NONE)
        if (showToast && spawned > 0) {
            showComboToast("BANTUAN ITEM PELEDAK!")
            sound.playSpecialSpawn()
        }
    }

    // ==========================================
    // BOOSTER HANDLERS
    // ==========================================
    fun onBoosterClick(key: BoosterKey) {
        if (isAnimating || moves <= 0) return
        if (activeBooster == key) {
            cancelActiveBooster()
            sound.playSelect()
            return
        }
        val qty = playerState.boosters[key] ?: 0
        if (qty <= 0) {
            showShopModal = true
            return
        }
        if (key == BoosterKey.SHUFFLE) {
            activeBooster = null
            boosterSwapFirst = null
            val updated = playerState.boosters.toMutableMap()
            updated[BoosterKey.SHUFFLE] = max(0, qty - 1)
            playerState = playerState.copy(boosters = updated)
            syncToCloud()
            sound.playSpecialSpawn()
            showComboToast("ACAK PAPAN!")
            shuffleBoard(true)
            saveSession()
            clearHint()
            scheduleHint()
            return
        }
        selectedTile = null
        boosterSwapFirst = null
        activeBooster = key
        sound.playSelect()
    }

    fun cancelActiveBooster() {
        activeBooster = null
        boosterSwapFirst = null
    }

    private fun handleBoosterTileClick(booster: BoosterKey, r: Int, c: Int) {
        val runId = activeRunId
        when (booster) {
            BoosterKey.HAMMER -> {
                if (!isValidCell(r, c)) {
                    sound.playInvalidSwap()
                    return
                }
                val updated = playerState.boosters.toMutableMap()
                updated[BoosterKey.HAMMER] = max(0, (updated[BoosterKey.HAMMER] ?: 0) - 1)
                playerState = playerState.copy(boosters = updated)
                cancelActiveBooster()
                syncToCloud()

                isAnimating = true
                clearHint()
                spawnShockwave(r, c, Color(0xFFFACC15), 2.0f)
                shakeEpoch++

                viewModelScope.launch {
                    val cell = board[r][c]
                    if (cell.isObstacle) {
                        sound.playCrack()
                        sound.playExplosion()
                        val newHp = max(0, cell.hp - 1)
                        val obsColor = Color(0xFFFBBF24)
                        val obsPts = if (newHp > 0) {
                            ScoreRules.getObstacleHitPoints(35, currentLevel)
                        } else {
                            ScoreRules.getObstacleDestroyPoints(cell.type, currentLevel)
                        }
                        spawnParticles(
                            r.toFloat(),
                            c.toFloat(),
                            obsColor,
                            if (newHp > 0) "RETAK! +${fmtScore(obsPts)}" else "+${fmtScore(obsPts)}",
                            8
                        )
                        val g = copyBoardWithoutMotion(board)
                        if (newHp > 0) {
                            g[r][c] = cell.copy(hp = newHp, justHit = true)
                            score += obsPts
                            syncObstacleCountsFromBoard(g)
                            publishBoard(g, MotionKind.NONE)
                            delay(215L)
                        } else {
                            g[r][c] = cell.copy(hp = 0, destroying = true)
                            score += obsPts
                            spawnFlyingCollect(r.toFloat(), c.toFloat(), candyType = -1, obstacleType = cell.type)
                            syncObstacleCountsFromBoard(g)
                            publishBoard(g, MotionKind.NONE)
                            delay(215L)
                            if (runId != activeRunId) return@launch
                            val cleaned = copyBoard(board)
                            cleaned[r][c] = Cell(type = -99)
                            syncObstacleCountsFromBoard(cleaned)
                            publishBoard(cleaned, MotionKind.NONE)
                            applyGravityAndCascade(1, runId)
                        }
                        if (runId != activeRunId) return@launch
                        finishTurn(runId)
                    } else {
                        sound.playExplosion()
                        destroySetWithChainReaction(setOf(GridPos(r, c)), 1, runId)
                        if (runId != activeRunId) return@launch
                        applyGravityAndCascade(2, runId)
                        if (runId != activeRunId) return@launch
                        finishTurn(runId)
                    }
                }
            }
            BoosterKey.BOMB -> {
                if (!isSwappableCell(r, c)) {
                    sound.playInvalidSwap()
                    return
                }
                val targetType = board[r][c].type
                val updated = playerState.boosters.toMutableMap()
                updated[BoosterKey.BOMB] = max(0, (updated[BoosterKey.BOMB] ?: 0) - 1)
                playerState = playerState.copy(boosters = updated)
                cancelActiveBooster()
                syncToCloud()

                isAnimating = true
                clearHint()
                sound.playColorBomb()
                spawnShockwave(r, c, Color(0xFFE879F9), 2.4f)
                val beamColor = particlePalette.getOrElse(targetType) { Color(0xFFEC4899) }
                val targets = mutableSetOf<GridPos>()
                for (rr in 0 until GameConstants.BOARD_SIZE) {
                    for (cc in 0 until GameConstants.BOARD_SIZE) {
                        if (board[rr][cc].type == targetType) {
                            spawnColorZapBeam(r, c, rr, cc, beamColor)
                            targets.add(GridPos(rr, cc))
                        }
                    }
                }
                viewModelScope.launch {
                    delay(160L)
                    if (runId != activeRunId) return@launch
                    destroySetWithChainReaction(targets, 1, runId)
                    if (runId != activeRunId) return@launch
                    applyGravityAndCascade(2, runId)
                    if (runId != activeRunId) return@launch
                    finishTurn(runId)
                }
            }
            BoosterKey.GLOVE -> {
                if (!isSwappableCell(r, c)) {
                    sound.playInvalidSwap()
                    return
                }
                val first = boosterSwapFirst
                if (first == null) {
                    boosterSwapFirst = GridPos(r, c)
                    sound.playSelect()
                    return
                }
                if (first.r == r && first.c == c) {
                    boosterSwapFirst = null
                    return
                }
                if (abs(first.r - r) + abs(first.c - c) != 1) {
                    boosterSwapFirst = GridPos(r, c)
                    sound.playSelect()
                    return
                }
                val updated = playerState.boosters.toMutableMap()
                updated[BoosterKey.GLOVE] = max(0, (updated[BoosterKey.GLOVE] ?: 0) - 1)
                playerState = playerState.copy(boosters = updated)
                cancelActiveBooster()
                syncToCloud()

                isAnimating = true
                clearHint()
                sound.playSwap()
                val g = copyBoardWithoutMotion(board)
                swapData(g, first.r, first.c, r, c)
                spawnParticles((first.r + r) / 2f, (first.c + c) / 2f, Color(0xFF38BDF8), null, 6)
                publishBoard(g, MotionKind.SWAP, 185L)

                viewModelScope.launch {
                    delay(215L)
                    if (runId != activeRunId) return@launch
                    val comboHandled = handleSpecialSwapCombo(first.r, first.c, r, c, board[first.r][first.c], board[r][c], runId)
                    if (runId != activeRunId) return@launch
                    if (comboHandled) {
                        applyGravityAndCascade(2, runId)
                        if (runId != activeRunId) return@launch
                        finishTurn(runId)
                        return@launch
                    }
                    val matchData = analyzeMatches()
                    if (matchData.cells.isNotEmpty()) {
                        processMatchesCascade(matchData, 1, runId)
                        if (runId != activeRunId) return@launch
                    }
                    finishTurn(runId)
                }
            }
            BoosterKey.SHUFFLE -> Unit
        }
    }

    // ==========================================
    // CEK MENANG / KALAH, HINT & FX QUEUES
    // ==========================================
    fun isLevelObjectiveMet(): Boolean {
        val obsRem = iceRemaining + jellyRemaining + boxRemaining + stoneRemaining
        return when (levelConfig.type) {
            "score" -> score >= levelConfig.targetScore && obsRem == 0
            "ice", "jelly", "mixed" -> obsRem == 0
            "collect" -> collectedCount >= levelConfig.targetCandyCount && obsRem == 0
            else -> false
        }
    }

    private suspend fun checkGameState(runId: Long) {
        if (runId != activeRunId) return
        if (isLevelObjectiveMet()) {
            isAnimating = true
            clearHint()
            storage.clearBoardSession()

            val remMoves = max(0, moves)
            val perMoveBonus = ScoreRules.getMoveBonusPoints(currentLevel)
            val bonus = remMoves * perMoveBonus
            if (remMoves > 0) {
                showComboToast("BONUS LANGKAH!")
                val candies = mutableListOf<GridPos>()
                for (r in 0 until GameConstants.BOARD_SIZE) {
                    for (c in 0 until GameConstants.BOARD_SIZE) {
                        if (board[r][c].isCandy) candies.add(GridPos(r, c))
                    }
                }
                candies.shuffle()
                val pops = min(remMoves, 8)
                for (i in 0 until pops) {
                    if (runId != activeRunId) return
                    candies.getOrNull(i % max(1, candies.size))?.let { p ->
                        val col = particlePalette[i % particlePalette.size]
                        spawnParticles(p.r.toFloat(), p.c.toFloat(), col, "+${fmtScore(perMoveBonus)}", 6)
                        spawnShockwave(p.r, p.c, col, 1.3f)
                    }
                    sound.playBonusTick(i)
                    delay(75L)
                }
                if (runId != activeRunId) return
            }

            val finalScore = score + bonus
            score = finalScore
            val stars = LevelsRepository.calculateStars(finalScore, currentLevel, levelConfig)
            val coinsEarned = 60 + stars * 20 + remMoves * 5

            val newScores = playerState.levelScores.toMutableMap()
            newScores[currentLevel] = max(newScores[currentLevel] ?: 0, finalScore)
            val newStars = playerState.levelStars.toMutableMap()
            newStars[currentLevel] = max(newStars[currentLevel] ?: 0, stars)

            playerState = playerState.copy(
                highScore = max(playerState.highScore, finalScore),
                unlockedLevel = if (currentLevel >= playerState.unlockedLevel) currentLevel + 1 else playerState.unlockedLevel,
                levelScores = newScores,
                levelStars = newStars,
                coins = playerState.coins + coinsEarned
            )
            syncToCloud()
            sound.playWin()
            spawnConfetti()

            resultModal = ResultModalState(
                visible = true,
                isWin = true,
                starsEarned = stars,
                coinsEarned = coinsEarned,
                title = "Level $currentLevel Selesai!",
                subtitle = if (bonus > 0) "Skor: $finalScore (Bonus Sisa Langkah +$bonus)" else "Skor akhir kamu: $finalScore",
                showExtraMoves = false
            )
        } else if (moves <= 0) {
            if (!lifeLossCharged) {
                consumeLife()
                lifeLossCharged = true
            }
            storage.clearBoardSession()
            sound.playLose()
            resultModal = ResultModalState(
                visible = true,
                isWin = false,
                title = "Langkah Habis!",
                subtitle = "Tambah +5 langkah untuk melanjutkan, atau ulangi level ini.",
                showExtraMoves = true
            )
        }
    }

    private fun consumeLife() {
        syncLivesRegen()
        val ts = if (playerState.lives == GameConstants.MAX_LIVES) System.currentTimeMillis() else playerState.lastLifeTs
        playerState = playerState.copy(lives = max(0, playerState.lives - 1), lastLifeTs = ts)
        syncToCloud()
    }

    fun buyExtraMoves() {
        if (playerState.coins < GameConstants.EXTRA_MOVES_COST) {
            showComboToast("KOIN KURANG!")
            showShopModal = true
            return
        }
        val refundedLives = if (lifeLossCharged) min(GameConstants.MAX_LIVES, playerState.lives + 1) else playerState.lives
        lifeLossCharged = false
        moves += 5
        isAnimating = false
        playerState = playerState.copy(
            coins = playerState.coins - GameConstants.EXTRA_MOVES_COST,
            lives = refundedLives
        )
        syncToCloud()
        saveSession()
        resultModal = ResultModalState()
        sound.playSpecialSpawn()
        showComboToast("+5 LANGKAH!")
        scheduleHint()
    }

    fun retryAfterResult() {
        resultModal = ResultModalState()
        if (playerState.lives <= 0) {
            showLivesModal = true
            return
        }
        startLevel(currentLevel)
    }

    fun restartCurrentLevel() {
        if (playerState.lives <= 0) {
            showLivesModal = true
            return
        }
        startLevel(currentLevel)
    }

    fun nextLevel() {
        resultModal = ResultModalState()
        startLevel(currentLevel + 1)
    }

    private fun clearHint() {
        hintJob?.cancel()
        hintPair = null
    }

    private fun scheduleHint() {
        hintJob?.cancel()
        if (!playerState.hintEnabled || isAnimating || moves <= 0) return
        val runId = activeRunId
        hintJob = viewModelScope.launch {
            delay(3600L)
            if (runId == activeRunId && !isAnimating && moves > 0 && playerState.hintEnabled) {
                hintPair = findValidMove()
            }
        }
    }

    private fun showComboToast(combo: Int) {
        val labels = listOf("MANIS!", "KEREN!", "HEBAT!", "LUAR BIASA!", "SENSASIONAL!")
        val title = labels[(combo - 2).coerceIn(0, labels.lastIndex)]
        showComboToast("$title x$combo")
    }

    private fun showComboToast(text: String) {
        comboJob?.cancel()
        comboToastText = text
        comboToastEpoch++
        comboJob = viewModelScope.launch {
            delay(900L)
            comboToastText = null
        }
    }

    private fun fmtScore(v: Int): String =
        java.text.NumberFormat.getNumberInstance(Locale("id", "ID")).format(v)

    private fun spawnParticles(gridR: Float, gridC: Float, color: Color, label: String? = null, count: Int = 5) {
        val now = System.nanoTime()
        if (fxList.size > 160) repeat(20) { if (fxList.isNotEmpty()) fxList.removeAt(0) }
        repeat(min(count, 6)) { i ->
            val angle = (2.0 * Math.PI * i) / max(1, count) + Random.nextFloat() * 0.45
            val dist = 0.45f + Random.nextFloat() * 0.65f
            fxList.add(
                FxParticle(
                    gridX = gridC + 0.5f,
                    gridY = gridR + 0.5f,
                    dxCells = (cos(angle) * dist).toFloat(),
                    dyCells = (sin(angle) * dist).toFloat(),
                    radiusDp = 3f + Random.nextFloat() * 2.5f,
                    color = color,
                    startNanos = now
                )
            )
        }
        if (label != null) {
            fxList.add(FxFloatLabel(gridC + 0.5f, gridR + 0.35f, label, now))
        }
    }

    private fun spawnShockwave(r: Int, c: Int, color: Color, sizeMult: Float) {
        fxList.add(FxRing(c + 0.5f, r + 0.5f, sizeMult * 0.85f, color, System.nanoTime()))
    }

    private fun spawnBeam(isHorizontal: Boolean, index: Int) {
        fxList.add(FxBeam(isHorizontal, index, System.nanoTime()))
    }

    private fun spawnColorZapBeam(r1: Int, c1: Int, r2: Int, c2: Int, color: Color) {
        if (hypot((c2 - c1).toFloat(), (r2 - r1).toFloat()) < 0.1f) return
        fxList.add(FxZap(c1 + 0.5f, r1 + 0.5f, c2 + 0.5f, r2 + 0.5f, color, System.nanoTime()))
    }

    private fun flyRocketToTarget(r1: Int, c1: Int, r2: Int, c2: Int) {
        fxList.add(FxRocket(c1 + 0.5f, r1 + 0.5f, c2 + 0.5f, r2 + 0.5f, Color(0xFF34D399), System.nanoTime()))
    }

    private fun spawnFlyingCollect(r: Float, c: Float, candyType: Int, obstacleType: Int) {
        val activeCount = fxList.count { it is FxFlyingCollect }
        if (activeCount >= 5) return
        fxList.add(
            FxFlyingCollect(
                startRow = r + 0.5f,
                startCol = c + 0.5f,
                candyType = candyType,
                obstacleType = obstacleType,
                startNanos = System.nanoTime()
            )
        )
        hudPopEpoch++
    }

    private fun spawnConfetti() {
        val now = System.nanoTime()
        if (confettiList.size > 40) confettiList.clear()
        repeat(32) { i ->
            val angle = Random.nextFloat() * (2f * Math.PI.toFloat())
            val speed = 0.25f + Random.nextFloat() * 0.45f
            confettiList.add(
                FxConfettiPiece(
                    startXFrac = 0.5f + (Random.nextFloat() - 0.5f) * 0.12f,
                    startYFrac = 0.35f + (Random.nextFloat() - 0.5f) * 0.06f,
                    vxFrac = cos(angle) * speed,
                    vyFrac = sin(angle) * speed + 0.12f,
                    rot0 = Random.nextFloat() * 360f,
                    vr = (Random.nextFloat() - 0.5f) * 520f,
                    color = particlePalette[i % particlePalette.size],
                    startNanos = now
                )
            )
        }
    }

    fun pruneExpiredFx(nowNanos: Long) {
        fxList.removeAll { (nowNanos - it.startNanos) >= it.durationMs * 1_000_000L }
    }

    fun pruneExpiredConfetti(nowNanos: Long) {
        confettiList.removeAll { (nowNanos - it.startNanos) >= it.durationMs * 1_000_000L }
    }
}
