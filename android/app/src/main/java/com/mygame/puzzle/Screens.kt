package com.mygame.puzzle

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import java.io.File
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

private val PanelBg = Color(0xE00F172A)
private val GlassBg = Color(0xB80F172A)
private val CardBg = Color(0x0DFFFFFF)
private val BorderLight = Color(0x1EFFFFFF)
private val idLocale = Locale("id", "ID")

private fun fmtNum(v: Int): String = NumberFormat.getNumberInstance(idLocale).format(v)

private fun fmtBytesMb(bytes: Long): String =
    String.format(Locale.US, "%.1f MB", bytes / (1024f * 1024f))

@Composable
fun MyGameRoot(
    vm: Match3ViewModel,
    onRequestInstallPermission: () -> Unit,
    onLaunchApkInstaller: (File) -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF09090B))
    ) {
        Canvas(Modifier.fillMaxSize()) {
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF1E1B4B), Color(0xFF09090B)),
                    center = Offset(size.width * 0.5f, 0f),
                    radius = max(size.width, size.height) * 0.72f
                )
            )
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
        ) {
            if (!vm.isInGame) {
                HomeScreen(
                    vm = vm,
                    onOpenUpdate = { vm.showUpdateModal = true }
                )
            } else {
                GameScreen(vm)
            }

            ConfettiOverlay(vm)

            if (vm.resultModal.visible) ResultModal(vm)
            if (vm.showAuthModal) AuthModal(vm)
            if (vm.showLeaderboardModal) LeaderboardModal(vm)
            if (vm.showSettingsModal) SettingsModal(vm)
            if (vm.showDailyModal) DailyModal(vm)
            if (vm.showShopModal) ShopModal(vm)
            if (vm.showLivesModal) LivesModal(vm)
            if (vm.showUpdateModal) {
                UpdateModal(
                    vm = vm,
                    onRequestInstallPermission = onRequestInstallPermission,
                    onLaunchApkInstaller = onLaunchApkInstaller
                )
            }
        }
    }
}

@Composable
private fun HomeScreen(
    vm: Match3ViewModel,
    onOpenUpdate: () -> Unit
) {
    val st = vm.playerState
    val daily = vm.getDailyStreakState()
    val chestProg = vm.getStarChestProgress()
    val hasSaved = vm.hasSavedGame()
    val upd = vm.updateInfo

    val infinite = rememberInfiniteTransition(label = "logo")
    val floatY by infinite.animateFloat(
        initialValue = -5f,
        targetValue = 5f,
        animationSpec = infiniteRepeatable(tween(1700), RepeatMode.Reverse),
        label = "float"
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        // Top Bar Home matching Web #homeScreen
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(16.dp))
                    .background(GlassBg)
                    .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                    .clickable {
                        vm.authFeedback = null
                        vm.showAuthModal = true
                    }
                    .padding(horizontal = 11.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("👤", fontSize = 13.sp)
                Spacer(Modifier.width(5.dp))
                Text(
                    text = st.username?.let { "@$it" } ?: "Login",
                    color = if (st.username != null) Color(0xFFA5B4FC) else Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(16.dp))
                        .background(GlassBg)
                        .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                        .clickable {
                            vm.syncLivesRegen()
                            vm.showLivesModal = true
                        }
                        .padding(horizontal = 9.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("❤️", fontSize = 12.sp)
                    Spacer(Modifier.width(3.dp))
                    Text("${st.lives}", color = Color(0xFFFDA4AF), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                    val timer = vm.formatLifeTimerText()
                    if (timer.isNotEmpty()) {
                        Spacer(Modifier.width(4.dp))
                        Text(timer, color = Color(0xFF94A3B8), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    }
                }

                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(16.dp))
                        .background(GlassBg)
                        .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                        .clickable {
                            vm.sound.playSelect()
                            vm.showShopModal = true
                        }
                        .padding(horizontal = 9.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("🪙", fontSize = 12.sp)
                    Spacer(Modifier.width(3.dp))
                    Text(fmtNum(st.coins), color = Color(0xFFFCD34D), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                }

                IconChip(if (st.soundEnabled) "🔊" else "🔇") { vm.toggleSound() }
                IconChip("⚙️") { vm.showSettingsModal = true }
            }
        }

        // In-App Update Notification Banner when update exists
        if (upd != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0x2410B981))
                    .border(1.dp, Color(0x6634D399), RoundedCornerShape(16.dp))
                    .clickable(onClick = onOpenUpdate)
                    .padding(horizontal = 12.dp, vertical = 9.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(modifier = Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                    Text("📲", fontSize = 16.sp)
                    Spacer(Modifier.width(8.dp))
                    Column {
                        Text(
                            "Update v${upd.versionName} Tersedia!",
                            color = Color(0xFF6EE7B7),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                        Text(
                            if (vm.updateDownloading) "Mengunduh ${vm.updateProgressPercent}%..." else "Ketuk untuk download langsung dari aplikasi",
                            color = Color(0xFFCBD5E1),
                            fontSize = 10.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0xFF10B981))
                        .padding(horizontal = 10.dp, vertical = 5.dp)
                ) {
                    Text(
                        if (vm.downloadedApkFile != null) "Pasang" else "Update",
                        color = Color(0xFF020617),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                }
            }
        }

        // Center Hero: Glow + AppGemLogo + Gradient Title + Stats + Hub Cards
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(contentAlignment = Alignment.Center) {
                Canvas(Modifier.size(134.dp)) {
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(Color(0x456366F1), Color.Transparent),
                            center = center,
                            radius = size.minDimension * 0.5f
                        ),
                        radius = size.minDimension * 0.5f
                    )
                }
                Box(
                    modifier = Modifier
                        .offset(y = floatY.dp)
                        .size(92.dp)
                        .clip(RoundedCornerShape(24.dp))
                        .border(1.5.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                ) {
                    Canvas(Modifier.fillMaxSize()) {
                        drawAppGemLogo(
                            cx = size.width * 0.5f,
                            cy = size.height * 0.5f,
                            logoSize = min(size.width, size.height)
                        )
                    }
                }
            }

            Spacer(Modifier.height(8.dp))
            Text(
                text = "MyGame",
                style = TextStyle(
                    fontSize = 34.sp,
                    fontWeight = FontWeight.ExtraBold,
                    brush = Brush.horizontalGradient(
                        listOf(Color.White, Color(0xFFC7D2FE), Color(0xFFFDE68A))
                    )
                )
            )
            Text(
                text = vm.syncStatusText,
                fontSize = 12.sp,
                color = if (st.username != null) Color(0xFF34D399) else Color(0xFF94A3B8),
                fontWeight = if (st.username != null) FontWeight.SemiBold else FontWeight.Medium
            )

            Spacer(Modifier.height(14.dp))

            // Kartu Statistik Singkat
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(GlassBg)
                    .border(1.dp, Color(0x26FFFFFF), RoundedCornerShape(18.dp))
                    .padding(vertical = 11.dp, horizontal = 14.dp),
                horizontalArrangement = Arrangement.SpaceAround,
                verticalAlignment = Alignment.CenterVertically
            ) {
                StatCol("Level", "${st.unlockedLevel}", Color(0xFFFBBF24))
                Box(Modifier.width(1.dp).height(26.dp).background(Color(0x1AFFFFFF)))
                StatCol("Total Bintang", "${vm.getTotalStars()} ⭐", Color(0xFFFDE047))
                Box(Modifier.width(1.dp).height(26.dp).background(Color(0x1AFFFFFF)))
                StatCol("Rekor", fmtNum(st.highScore), Color(0xFF34D399))
            }

            Spacer(Modifier.height(10.dp))

            // Hub Fitur Game (3-Column Grid matching Web)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                HubCard(
                    modifier = Modifier.weight(1f),
                    icon = "🎁",
                    title = "Hadiah Harian",
                    sub = if (daily.canClaim) "Hari ${daily.nextDayIndex + 1} · Klaim!" else "Sudah Diklaim",
                    subColor = if (daily.canClaim) Color(0xFFFCD34D) else Color(0xFF94A3B8),
                    highlight = daily.canClaim,
                    highlightBorder = Color(0x80FBBF24),
                    highlightBg = Color(0x1FFBBF24)
                ) {
                    vm.sound.playSelect()
                    vm.showDailyModal = true
                }

                HubCard(
                    modifier = Modifier.weight(1f),
                    icon = "🏆",
                    title = "Peti Bintang",
                    sub = vm.chestStatusOverride
                        ?: if (chestProg >= GameConstants.STAR_CHEST_GOAL) "Siap Buka!" else "$chestProg / ${GameConstants.STAR_CHEST_GOAL} ⭐",
                    subColor = if (chestProg >= GameConstants.STAR_CHEST_GOAL) Color(0xFF6EE7B7) else Color(0xFF7DD3FC),
                    highlight = chestProg >= GameConstants.STAR_CHEST_GOAL,
                    highlightBorder = Color(0x8034D399),
                    highlightBg = Color(0x1F10B981)
                ) {
                    vm.claimOrInspectStarChest()
                }

                HubCard(
                    modifier = Modifier.weight(1f),
                    icon = "🛒",
                    title = "Toko Item",
                    sub = "Beli Booster",
                    subColor = Color(0xFF6EE7B7),
                    highlight = false,
                    highlightBorder = BorderLight,
                    highlightBg = GlassBg
                ) {
                    vm.sound.playSelect()
                    vm.showShopModal = true
                }
            }
        }

        // Bottom CTAs matching Web #homeScreen layout
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(
                        Brush.horizontalGradient(
                            listOf(Color(0xFF4F46E5), Color(0xFF9333EA), Color(0xFFDB2777))
                        )
                    )
                    .clickable { vm.enterGameFromHome() }
                    .padding(vertical = 15.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = if (hasSaved) "▶  LANJUTKAN LEVEL ${st.unlockedLevel}" else "▶  MAIN LEVEL ${st.unlockedLevel}",
                    color = Color.White,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.ExtraBold
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(16.dp))
                        .background(GlassBg)
                        .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                        .clickable { vm.openLeaderboard() }
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "🏆  Leaderboard",
                        color = Color(0xFFE2E8F0),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(16.dp))
                        .background(if (upd != null) Color(0x2610B981) else Color(0x1F10B981))
                        .border(
                            1.dp,
                            if (upd != null) Color(0x8034D399) else Color(0x4D34D399),
                            RoundedCornerShape(16.dp)
                        )
                        .clickable {
                            vm.sound.playSelect()
                            if (upd != null) {
                                vm.showUpdateModal = true
                            } else {
                                vm.showUpdateModal = true
                                vm.checkForAppUpdate(manual = true)
                            }
                        }
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = if (upd != null) "📲 Update v${upd.versionName}" else "🔄  Cek Update",
                        color = Color(0xFFA7F3D0),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }
}

@Composable
private fun GameScreen(vm: Match3ViewModel) {
    val st = vm.playerState
    val cfg = vm.levelConfig
    val (s1, s2, s3) = LevelsRepository.getStarThresholds(vm.currentLevel, cfg)
    val liveStars = when {
        vm.score >= s3 -> 3
        vm.score >= s2 -> 2
        vm.score >= s1 -> 1
        else -> 0
    }

    val displayedScore by animateIntAsState(
        targetValue = vm.score,
        animationSpec = tween(durationMillis = 220, easing = FastOutSlowInEasing),
        label = "score"
    )
    val animatedRatio by animateFloatAsState(
        targetValue = computeMissionProgressRatio(vm),
        animationSpec = tween(durationMillis = 220, easing = FastOutSlowInEasing),
        label = "progress"
    )

    val moveUrgencyInf = rememberInfiniteTransition(label = "movesUrg")
    val movesScale by moveUrgencyInf.animateFloat(
        initialValue = 1f,
        targetValue = if (vm.moves in 1..5) 1.13f else 1f,
        animationSpec = infiniteRepeatable(tween(450), RepeatMode.Reverse),
        label = "movesScale"
    )

    val hudPopScale = remember { Animatable(1f) }
    LaunchedEffect(vm.hudPopEpoch) {
        if (vm.hudPopEpoch > 0L) {
            hudPopScale.snapTo(1f)
            hudPopScale.animateTo(1.16f, tween(95))
            hudPopScale.animateTo(1f, tween(135))
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 8.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        // Top Navbar matching Web #gameScreen header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(PanelBg)
                .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                .padding(horizontal = 8.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0x1AFFFFFF))
                    .clickable { vm.backToHome() }
                    .padding(horizontal = 10.dp, vertical = 7.dp)
            ) {
                Text("🏠 Home", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }

            Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0x26FBBF24))
                        .border(1.dp, Color(0x4DFBBF24), RoundedCornerShape(12.dp))
                        .padding(horizontal = 9.dp, vertical = 7.dp)
                ) {
                    Text("Lv ${vm.currentLevel}", color = Color(0xFFFCD34D), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0x1AFFFFFF))
                        .clickable {
                            vm.sound.playSelect()
                            vm.showShopModal = true
                        }
                        .padding(horizontal = 9.dp, vertical = 7.dp)
                ) {
                    Text("🪙 ${fmtNum(st.coins)}", color = Color(0xFFFCD34D), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                SmallNavBtn("🏆") { vm.openLeaderboard() }
                SmallNavBtn(if (st.soundEnabled) "🔊" else "🔇") { vm.toggleSound() }
                SmallNavBtn("🔄") { vm.restartCurrentLevel() }
                SmallNavBtn("⚙️") { vm.showSettingsModal = true }
            }
        }

        // Mission & Stats Card matching #missionCard
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(PanelBg)
                .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                .padding(horizontal = 11.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(
                        text = buildAnnotatedString {
                            withStyle(SpanStyle(color = Color(0xFF94A3B8))) {
                                append("Lv ${vm.currentLevel} · ")
                            }
                            withStyle(SpanStyle(color = Color(0xFFA5B4FC))) {
                                append(cfg.name)
                            }
                        },
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Box(Modifier.scale(hudPopScale.value)) {
                        MissionTargetsRow(vm)
                    }
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Sisa Langkah", color = Color(0xFF94A3B8), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Text(
                        text = "${vm.moves}",
                        color = if (vm.moves <= 5) Color(0xFFFB7185) else Color(0xFFFDA4AF),
                        fontSize = 24.sp,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.scale(movesScale)
                    )
                }
            }

            // Progress Bar
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(8.dp)
                    .clip(CircleShape)
                    .background(Color(0xCC1E293B))
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(animatedRatio)
                        .height(8.dp)
                        .clip(CircleShape)
                        .background(Brush.horizontalGradient(listOf(Color(0xFF34D399), Color(0xFF22D3EE))))
                )
            }

            // Score & Stars
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 2.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = buildAnnotatedString {
                        withStyle(SpanStyle(color = Color(0xFF94A3B8))) { append("Skor: ") }
                        withStyle(SpanStyle(color = Color.White, fontWeight = FontWeight.ExtraBold)) { append(fmtNum(displayedScore)) }
                    },
                    fontSize = 11.sp
                )
                Text("⭐".repeat(liveStars) + "☆".repeat(3 - liveStars), fontSize = 12.sp)
                Text(
                    text = buildAnnotatedString {
                        withStyle(SpanStyle(color = Color(0xFF94A3B8))) { append("Rekor: ") }
                        withStyle(SpanStyle(color = Color(0xFFFBBF24), fontWeight = FontWeight.ExtraBold)) { append(fmtNum(st.highScore)) }
                    },
                    fontSize = 11.sp
                )
            }
        }

        // Board + Combo Toast
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(vertical = 4.dp),
            contentAlignment = Alignment.Center
        ) {
            BoardCanvasView(vm = vm, modifier = Modifier.fillMaxWidth())
            ComboToastOverlay(vm.comboToastText)
        }

        // Booster Prompt + Bottom Bar matching #boosterBar (Vector SVG Icons!)
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (vm.activeBooster != null) {
                val prompt = when (vm.activeBooster) {
                    BoosterKey.HAMMER -> "🔨 Ketuk 1 permata atau rintangan untuk dihancurkan"
                    BoosterKey.GLOVE -> if (vm.boosterSwapFirst != null) "🧤 Sekarang ketuk permata di sebelahnya untuk ditukar" else "🧤 Ketuk permata pertama yang ingin ditukar bebas"
                    BoosterKey.BOMB -> "🌈 Ketuk 1 warna permata untuk diledakkan semua"
                    else -> ""
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0x26FBBF24))
                        .border(1.dp, Color(0x66FCD34D), RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        prompt,
                        color = Color(0xFFFDE68A),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.width(8.dp))
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(Color(0xCC0F172A))
                            .clickable { vm.cancelActiveBooster() }
                            .padding(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        Text("Batal", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(PanelBg)
                    .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                    .padding(6.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                BoosterKey.entries.forEach { b ->
                    val qty = st.boosters[b] ?: 0
                    val isActive = vm.activeBooster == b
                    Box(modifier = Modifier.weight(1f)) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (isActive) Color(0x33FACC15) else Color(0x1AFFFFFF))
                                .border(
                                    1.dp,
                                    if (isActive) Color(0xFFFACC15) else Color(0x26FFFFFF),
                                    RoundedCornerShape(12.dp)
                                )
                                .clickable { vm.onBoosterClick(b) }
                                .padding(vertical = 6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp)
                        ) {
                            BoosterVectorIcon(b, Modifier.size(26.dp))
                            Text(b.shortName, color = Color(0xFFF1F5F9), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .offset(x = 2.dp, y = (-4).dp)
                                .clip(CircleShape)
                                .background(if (qty > 0) Color(0xFF4F46E5) else Color(0xFFFBBF24))
                                .border(
                                    1.dp,
                                    if (qty > 0) Color(0x99A5B4FC) else Color(0xFFFDE68A),
                                    CircleShape
                                )
                                .padding(horizontal = 6.dp, vertical = 1.dp)
                        ) {
                            Text(
                                text = if (qty > 0) "$qty" else "+",
                                color = if (qty > 0) Color.White else Color(0xFF09090B),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Black
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BoosterVectorIcon(key: BoosterKey, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        drawBoosterIconShape(
            key = key,
            cx = size.width * 0.5f,
            cy = size.height * 0.5f,
            boxSize = min(size.width, size.height)
        )
    }
}

@Composable
private fun ComboToastOverlay(comboText: String?) {
    AnimatedVisibility(
        visible = comboText != null,
        enter = fadeIn(tween(140)) + scaleIn(tween(180), initialScale = 0.6f),
        exit = fadeOut(tween(180)) + scaleOut(tween(180), targetScale = 0.9f)
    ) {
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(16.dp))
                .background(Color(0xCC020617))
                .border(1.dp, Color(0x73FCD34D), RoundedCornerShape(16.dp))
                .padding(horizontal = 20.dp, vertical = 10.dp)
        ) {
            Text(
                text = comboText.orEmpty(),
                color = Color(0xFFFCD34D),
                fontSize = 22.sp,
                fontWeight = FontWeight.ExtraBold
            )
        }
    }
}

@Composable
private fun MissionTargetsRow(vm: Match3ViewModel) {
    val cfg = vm.levelConfig
    val startIce = max(vm.initialIce, vm.iceRemaining)
    val startJelly = max(vm.initialJelly, vm.jellyRemaining)
    val startBox = max(vm.initialBox, vm.boxRemaining)
    val startStone = max(vm.initialStone, vm.stoneRemaining)

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        if (startIce > 0) TargetObsBadge(-2, vm.iceRemaining)
        if (startJelly > 0) TargetObsBadge(-3, vm.jellyRemaining)
        if (startBox > 0) TargetObsBadge(-4, vm.boxRemaining)
        if (startStone > 0) TargetObsBadge(-5, vm.stoneRemaining)
        if (cfg.type == "collect") {
            val rem = max(0, cfg.targetCandyCount - vm.collectedCount)
            TargetCandyBadge(cfg.targetCandy, rem)
        }
        if (cfg.type == "score") {
            val done = vm.score >= cfg.targetScore
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (done) Color(0x2610B981) else Color(0x1AFFFFFF))
                    .border(1.dp, if (done) Color(0x8034D399) else BorderLight, RoundedCornerShape(12.dp))
                    .padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text("🎯", fontSize = 16.sp)
                Text(
                    if (done) "✓ Selesai" else fmtNum(cfg.targetScore),
                    color = if (done) Color(0xFF6EE7B7) else Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.ExtraBold
                )
            }
        }
    }
}

@Composable
private fun TargetObsBadge(obsType: Int, rem: Int) {
    val done = rem == 0
    Box(
        modifier = Modifier
            .size(40.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (done) Color(0x2610B981) else Color(0x1AFFFFFF))
            .border(1.dp, if (done) Color(0x9934D399) else Color(0x26FFFFFF), RoundedCornerShape(12.dp))
            .padding(5.dp)
    ) {
        Canvas(Modifier.fillMaxSize()) {
            drawObstacleShape(
                obsType,
                when (obsType) {
                    -4 -> 2
                    -5 -> 3
                    else -> 1
                },
                size.width / 2f,
                size.height / 2f,
                min(size.width, size.height) * 0.45f
            )
        }
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .clip(RoundedCornerShape(6.dp))
                .background(if (done) Color(0xFF10B981) else Color(0xE6020617))
                .border(
                    0.8.dp,
                    if (done) Color(0xFF34D399) else Color(0x40FFFFFF),
                    RoundedCornerShape(6.dp)
                )
                .padding(horizontal = 4.dp)
        ) {
            Text(
                if (done) "✓" else "$rem",
                color = if (done) Color(0xFF020617) else Color.White,
                fontSize = 10.sp,
                fontWeight = FontWeight.Black
            )
        }
    }
}

@Composable
private fun TargetCandyBadge(candyType: Int, rem: Int) {
    val done = rem == 0
    Box(
        modifier = Modifier
            .size(40.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (done) Color(0x2610B981) else Color(0x1AFFFFFF))
            .border(1.dp, if (done) Color(0x9934D399) else Color(0x26FFFFFF), RoundedCornerShape(12.dp))
            .padding(5.dp)
    ) {
        Canvas(Modifier.fillMaxSize()) {
            drawCandyShape(candyType, SpecialType.NONE, size.width / 2f, size.height / 2f, min(size.width, size.height) * 0.44f)
        }
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .clip(RoundedCornerShape(6.dp))
                .background(if (done) Color(0xFF10B981) else Color(0xE6020617))
                .border(
                    0.8.dp,
                    if (done) Color(0xFF34D399) else Color(0x40FFFFFF),
                    RoundedCornerShape(6.dp)
                )
                .padding(horizontal = 4.dp)
        ) {
            Text(
                if (done) "✓" else "$rem",
                color = if (done) Color(0xFF020617) else Color.White,
                fontSize = 10.sp,
                fontWeight = FontWeight.Black
            )
        }
    }
}

private fun computeMissionProgressRatio(vm: Match3ViewModel): Float {
    val cfg = vm.levelConfig
    var totalGoal = 0
    var totalDone = 0
    val sIce = max(vm.initialIce, vm.iceRemaining)
    val sJelly = max(vm.initialJelly, vm.jellyRemaining)
    val sBox = max(vm.initialBox, vm.boxRemaining)
    val sStone = max(vm.initialStone, vm.stoneRemaining)

    if (sIce > 0) { totalGoal += sIce; totalDone += max(0, sIce - vm.iceRemaining) }
    if (sJelly > 0) { totalGoal += sJelly; totalDone += max(0, sJelly - vm.jellyRemaining) }
    if (sBox > 0) { totalGoal += sBox; totalDone += max(0, sBox - vm.boxRemaining) }
    if (sStone > 0) { totalGoal += sStone; totalDone += max(0, sStone - vm.stoneRemaining) }
    if (cfg.type == "collect") { totalGoal += cfg.targetCandyCount; totalDone += min(cfg.targetCandyCount, vm.collectedCount) }
    if (cfg.type == "score") { totalGoal += cfg.targetScore; totalDone += min(cfg.targetScore, vm.score) }
    return if (totalGoal > 0) (totalDone.toFloat() / totalGoal).coerceIn(0f, 1f) else 0f
}

// ==========================================
// MODALS & CONFETTI
// ==========================================
@Composable
private fun ConfettiOverlay(vm: Match3ViewModel) {
    if (vm.confettiList.isEmpty()) return
    var clockNanos by remember { mutableLongStateOf(System.nanoTime()) }
    LaunchedEffect(vm.confettiList.size > 0) {
        while (vm.confettiList.isNotEmpty()) {
            withFrameNanos { now ->
                clockNanos = now
                vm.pruneExpiredConfetti(now)
            }
        }
    }
    Canvas(Modifier.fillMaxSize()) {
        for (c in vm.confettiList) {
            val t = ((clockNanos - c.startNanos) / (c.durationMs * 1_000_000f)).coerceIn(0f, 1f)
            val x = (c.startXFrac + c.vxFrac * t) * size.width
            val y = (c.startYFrac + c.vyFrac * t + 0.32f * t * t) * size.height
            val alpha = if (t < 0.72f) 1f else max(0f, 1f - (t - 0.72f) / 0.28f)
            rotate(c.rot0 + c.vr * t, pivot = Offset(x, y)) {
                drawRect(c.color.copy(alpha = alpha), Offset(x - 5f, y - 8f), Size(10f, 16f))
            }
        }
    }
}

@Composable
private fun ResultModal(vm: Match3ViewModel) {
    val rm = vm.resultModal
    Dialog(onDismissRequest = {}) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(if (rm.isWin) "🏆" else "😢", fontSize = 46.sp)
            if (rm.isWin) {
                Text("⭐".repeat(rm.starsEarned) + "☆".repeat(3 - rm.starsEarned), fontSize = 28.sp)
            }
            Text(rm.title, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, textAlign = TextAlign.Center)
            Text(rm.subtitle, color = Color(0xFFCBD5E1), fontSize = 13.sp, textAlign = TextAlign.Center)
            if (rm.isWin && rm.coinsEarned > 0) {
                Text("+${rm.coinsEarned} 🪙 Koin Hadiah", color = Color(0xFFFCD34D), fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
            }
            if (rm.showExtraMoves) {
                Button(
                    onClick = { vm.buyExtraMoves() },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFF59E0B))
                ) {
                    Text("+5 Langkah (${GameConstants.EXTRA_MOVES_COST} 🪙)", color = Color(0xFF09090B), fontWeight = FontWeight.ExtraBold)
                }
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = { vm.retryAfterResult() },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0x22FFFFFF))
                ) {
                    Text(if (rm.isWin) "Main Lagi" else "Ulangi Level", color = Color.White, fontWeight = FontWeight.Bold)
                }
                if (rm.isWin) {
                    Button(
                        onClick = { vm.nextLevel() },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981))
                    ) {
                        Text("Lanjut ➔", color = Color.White, fontWeight = FontWeight.ExtraBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun AuthModal(vm: Match3ViewModel) {
    var user by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }

    Dialog(onDismissRequest = { vm.showAuthModal = false }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Akun Cloud MyGame", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                Text("✕", color = Color(0xFF94A3B8), fontSize = 18.sp, modifier = Modifier.clickable { vm.showAuthModal = false }.padding(4.dp))
            }

            val currentUsername = vm.playerState.username
            if (!currentUsername.isNullOrBlank()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(CardBg)
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text("Akun aktif:", color = Color(0xFF94A3B8), fontSize = 12.sp)
                    Text("@$currentUsername", color = Color(0xFF818CF8), fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                    Text("✓ Progres permainan tersimpan otomatis", color = Color(0xFF34D399), fontSize = 12.sp)
                }
                Button(
                    onClick = { vm.logoutUser() },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFE11D48))
                ) {
                    Text("Keluar Akun", color = Color.White, fontWeight = FontWeight.Bold)
                }
            } else {
                Text("Simpan progres level dan skor tertinggimu agar tidak hilang!", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                OutlinedTextField(
                    value = user,
                    onValueChange = { user = it },
                    label = { Text("Username (tanpa spasi)") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(focusedTextColor = Color.White, unfocusedTextColor = Color.White),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = pass,
                    onValueChange = { pass = it },
                    label = { Text("Password") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    colors = OutlinedTextFieldDefaults.colors(focusedTextColor = Color.White, unfocusedTextColor = Color.White),
                    modifier = Modifier.fillMaxWidth()
                )
                vm.authFeedback?.let {
                    Text(it, color = Color(0xFFFB7185), fontSize = 12.sp)
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { vm.submitAuth("login", user, pass) },
                        enabled = !vm.authBusy,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5))
                    ) {
                        Text(if (vm.authBusy) "..." else "Login", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                    Button(
                        onClick = { vm.submitAuth("register", user, pass) },
                        enabled = !vm.authBusy,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669))
                    ) {
                        Text(if (vm.authBusy) "..." else "Daftar Baru", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun LeaderboardModal(vm: Match3ViewModel) {
    val entries = vm.sortedLeaderboard()
    val st = vm.playerState
    val selfIdx = entries.indexOfFirst { st.username != null && it.username.equals(st.username, ignoreCase = true) }

    Dialog(onDismissRequest = { vm.showLeaderboardModal = false }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 600.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                    Text("🏆", fontSize = 20.sp)
                    Column {
                        Text("Leaderboard Pemain", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                        Text("Peringkat global pemain MyGame", color = Color(0xFF94A3B8), fontSize = 11.sp)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(Color(0x1AFFFFFF))
                            .clickable { vm.refreshLeaderboard(true) }
                            .padding(horizontal = 8.dp, vertical = 5.dp)
                    ) {
                        Text("🔄", fontSize = 13.sp)
                    }
                    Text("✕", color = Color(0xFF94A3B8), fontSize = 18.sp, modifier = Modifier.clickable { vm.showLeaderboardModal = false }.padding(4.dp))
                }
            }

            // Self card matching Web
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(CardBg)
                    .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(st.username?.let { "@$it" } ?: "Pemain Tamu", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                        Text("Lv ${st.unlockedLevel} • ${vm.getTotalStars()} ⭐ • Rekor ${fmtNum(st.highScore)}", color = Color(0xFFCBD5E1), fontSize = 11.sp)
                    }
                    val badgeBg = when {
                        st.username != null && selfIdx >= 0 -> Color(0x3310B981)
                        st.username != null -> Color(0x330EA5E9)
                        else -> Color(0x26FBBF24)
                    }
                    val badgeTextColor = when {
                        st.username != null && selfIdx >= 0 -> Color(0xFF6EE7B7)
                        st.username != null -> Color(0xFF7DD3FC)
                        else -> Color(0xFFFCD34D)
                    }
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(badgeBg)
                            .border(1.dp, badgeTextColor.copy(alpha = 0.4f), RoundedCornerShape(10.dp))
                            .padding(horizontal = 9.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = if (st.username == null) "Tamu" else if (selfIdx >= 0) "Peringkat #${selfIdx + 1}" else "Akun Cloud",
                            color = badgeTextColor,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(0.dp, Color.Transparent)
                        .padding(top = 4.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = if (st.username != null) "✓ Terhubung ke akun @${st.username}" else "Login atau daftar akun agar skor & peringkatmu tersimpan.",
                        color = if (st.username != null) Color(0xFF6EE7B7) else Color(0xFF94A3B8),
                        fontSize = 10.sp,
                        modifier = Modifier.weight(1f).padding(end = 8.dp)
                    )
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (st.username != null) Color(0x1AFFFFFF) else Color(0xFF4F46E5))
                            .clickable {
                                vm.showLeaderboardModal = false
                                vm.authFeedback = null
                                vm.showAuthModal = true
                            }
                            .padding(horizontal = 10.dp, vertical = 5.dp)
                    ) {
                        Text(
                            if (st.username != null) "Akun" else "Login / Daftar",
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                }
            }

            // Sort Tabs
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xB30F172A))
                    .border(1.dp, BorderLight, RoundedCornerShape(14.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf(
                    LeaderboardSort.HIGH_SCORE to "🏆 Skor",
                    LeaderboardSort.UNLOCKED_LEVEL to "🚀 Level",
                    LeaderboardSort.TOTAL_STARS to "⭐ Bintang"
                ).forEach { (sort, label) ->
                    val sel = vm.leaderboardSort == sort
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (sel) Color(0xFFFBBF24) else Color.Transparent)
                            .clickable { vm.leaderboardSort = sort }
                            .padding(vertical = 6.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = if (sel) Color(0xFF09090B) else Color(0xFFCBD5E1), fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                    }
                }
            }

            when {
                vm.leaderboardLoading -> {
                    Box(Modifier.fillMaxWidth().height(160.dp), contentAlignment = Alignment.Center) {
                        Text("Memuat peringkat pemain...", color = Color(0xFF94A3B8), fontSize = 12.sp)
                    }
                }
                vm.leaderboardError != null -> {
                    Column(Modifier.fillMaxWidth().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(vm.leaderboardError!!, color = Color(0xFFFB7185), fontSize = 12.sp, textAlign = TextAlign.Center)
                        Button(onClick = { vm.refreshLeaderboard(true) }) { Text("Coba Lagi") }
                    }
                }
                entries.isEmpty() -> {
                    Box(Modifier.fillMaxWidth().height(140.dp), contentAlignment = Alignment.Center) {
                        Text("Belum ada data peringkat.", color = Color(0xFF94A3B8), fontSize = 12.sp)
                    }
                }
                else -> {
                    LazyColumn(modifier = Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        itemsIndexed(entries) { idx, e ->
                            val rank = idx + 1
                            val medal = when (rank) { 1 -> "🥇"; 2 -> "🥈"; 3 -> "🥉"; else -> "#$rank" }
                            val isSelf = st.username != null && e.username.equals(st.username, ignoreCase = true)
                            val rowBg = when {
                                isSelf -> Color(0x336366F1)
                                rank == 1 -> Color(0x1FFACC15)
                                rank == 2 -> Color(0x1ACBD5E1)
                                rank == 3 -> Color(0x1AFB923C)
                                else -> CardBg
                            }
                            val rowBorder = when {
                                isSelf -> Color(0x80818CF8)
                                rank == 1 -> Color(0x59FACC15)
                                rank == 2 -> Color(0x40CBD5E1)
                                rank == 3 -> Color(0x40FB923C)
                                else -> BorderLight
                            }
                            val primary = when (vm.leaderboardSort) {
                                LeaderboardSort.HIGH_SCORE -> fmtNum(e.highScore)
                                LeaderboardSort.UNLOCKED_LEVEL -> "Lv ${e.unlockedLevel}"
                                LeaderboardSort.TOTAL_STARS -> "${e.totalStars} ⭐"
                            }
                            val metricLabel = when (vm.leaderboardSort) {
                                LeaderboardSort.HIGH_SCORE -> "Skor"
                                LeaderboardSort.UNLOCKED_LEVEL -> "${fmtNum(e.highScore)} pts"
                                LeaderboardSort.TOTAL_STARS -> "Lv ${e.unlockedLevel}"
                            }
                            val initial = e.username.firstOrNull()?.uppercaseChar()?.toString() ?: "P"

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(rowBg)
                                    .border(1.dp, rowBorder, RoundedCornerShape(14.dp))
                                    .padding(10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                                    Text(
                                        medal,
                                        color = if (rank <= 3) Color.White else Color(0xFF94A3B8),
                                        fontSize = if (rank <= 3) 16.sp else 12.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier.width(28.dp)
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Box(
                                        modifier = Modifier
                                            .size(32.dp)
                                            .clip(CircleShape)
                                            .background(Brush.linearGradient(listOf(Color(0xFF6366F1), Color(0xFF9333EA)))),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(initial, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                                    }
                                    Spacer(Modifier.width(8.dp))
                                    Column {
                                        Text(
                                            "@${e.username}${if (isSelf) " (Kamu)" else ""}",
                                            color = Color.White,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text("Lv ${e.unlockedLevel} • ${e.totalStars} ⭐", color = Color(0xFF94A3B8), fontSize = 10.sp)
                                    }
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(primary, color = Color(0xFFFCD34D), fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                                    Text(metricLabel, color = Color(0xFF94A3B8), fontSize = 10.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsModal(vm: Match3ViewModel) {
    val st = vm.playerState
    val upd = vm.updateInfo
    Dialog(onDismissRequest = { vm.showSettingsModal = false }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 590.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("⚙️ Pengaturan", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                Text("✕", color = Color(0xFF94A3B8), fontSize = 18.sp, modifier = Modifier.clickable { vm.showSettingsModal = false }.padding(4.dp))
            }

            Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                // 1. Toggle Efek Suara
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(16.dp)).padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f).padding(end = 8.dp)) {
                        Text("🔊 Efek Suara", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Text("Suara pop, ledakan kombo, dan musik kemenangan", color = Color(0xFF94A3B8), fontSize = 11.sp)
                    }
                    Switch(checked = st.soundEnabled, onCheckedChange = { vm.toggleSound() })
                }

                // 2. Toggle Penunjuk Langkah
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(16.dp)).padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f).padding(end = 8.dp)) {
                        Text("💡 Penunjuk Langkah", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Text("Tampilkan gerakan petunjuk pada permata yang bisa digeser", color = Color(0xFF94A3B8), fontSize = 11.sp)
                    }
                    Switch(checked = st.hintEnabled, onCheckedChange = { vm.toggleHint() })
                }

                // 3. Pembaruan Aplikasi
                Column(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(16.dp)).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("📲 Pembaruan Aplikasi", color = Color(0xFF6EE7B7), fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                            Text("Versi terpasang: v${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})", color = Color(0xFF94A3B8), fontSize = 11.sp)
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (upd != null) Color(0xFF10B981) else Color(0xFF4F46E5))
                                .clickable {
                                    if (upd != null) {
                                        vm.showSettingsModal = false
                                        vm.showUpdateModal = true
                                    } else {
                                        vm.checkForAppUpdate(manual = true)
                                    }
                                }
                                .padding(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Text(
                                text = when {
                                    vm.updateChecking -> "Cek..."
                                    upd != null -> "Update v${upd.versionName}"
                                    else -> "Cek Update"
                                },
                                color = if (upd != null) Color(0xFF020617) else Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.ExtraBold
                            )
                        }
                    }
                    vm.updateStatusMessage?.let { msg ->
                        Text(msg, color = Color(0xFFCBD5E1), fontSize = 11.sp)
                    }
                }

                // 4. Tentang Game Guide matching Web renderSettingsGuide()
                Column(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(16.dp)).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("📖 Tentang Game", color = Color(0xFFFCD34D), fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)

                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("Cara Bermain:", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Text("• Geser atau ketuk dua permata bersebelahan untuk mencocokkan minimal 3 permata sama.", color = Color(0xFFCBD5E1), fontSize = 11.sp)
                    }

                    // 6 Jenis Permata
                    Text("6 Jenis Permata:", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    for (row in 0..1) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            for (col in 0..2) {
                                val id = row * 3 + col
                                Column(
                                    modifier = Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(12.dp)).padding(8.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Canvas(Modifier.size(30.dp)) {
                                        drawCandyShape(id, SpecialType.NONE, size.width * 0.5f, size.height * 0.5f, size.minDimension * 0.44f)
                                    }
                                    Text(LevelsRepository.CANDY_NAMES[id], color = Color(0xFFE2E8F0), fontSize = 10.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, lineHeight = 12.sp)
                                }
                            }
                        }
                    }

                    // Rintangan Papan
                    Text("Rintangan Papan (Cocokkan di Sebelahnya):", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    val obsGuide = listOf(
                        Triple(-2, 1, "Es" to "1× Hit"),
                        Triple(-2, 2, "Es Kristal" to "2× Hit"),
                        Triple(-3, 1, "Madu" to "1× Hit"),
                        Triple(-3, 2, "Sarang Madu" to "2× Hit"),
                        Triple(-4, 2, "Peti Kayu" to "2× Hit"),
                        Triple(-5, 3, "Batu Obsidian" to "3× Hit")
                    )
                    for (row in 0..1) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            for (col in 0..2) {
                                val (t, hp, labels) = obsGuide[row * 3 + col]
                                Column(
                                    modifier = Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(12.dp)).padding(8.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    Canvas(Modifier.size(30.dp)) {
                                        drawObstacleShape(t, hp, size.width * 0.5f, size.height * 0.5f, size.minDimension * 0.46f)
                                    }
                                    Text(labels.first, color = Color(0xFFE2E8F0), fontSize = 10.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, lineHeight = 12.sp)
                                    Text(labels.second, color = Color(0xFFFCD34D), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    // Item Spesial
                    Text("Item Spesial (Hasil Match):", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    val specialsGuide = listOf(
                        Triple(0, SpecialType.FISH, Triple("Roket (Persegi 2×2)", Color(0xFF6EE7B7), "Terbang otomatis menghancurkan target misi (Es, Madu, atau permata target).")),
                        Triple(3, SpecialType.STRIPED_H, Triple("Laser Mendatar (4 Sebaris)", Color(0xFF7DD3FC), "Menyapu bersih 1 baris mendatar penuh.")),
                        Triple(0, SpecialType.STRIPED_V, Triple("Laser Tegak (4 Sebaris)", Color(0xFFFDA4AF), "Menyapu bersih 1 kolom tegak penuh.")),
                        Triple(1, SpecialType.WRAPPED, Triple("Bom (5 Bentuk L / T)", Color(0xFFFCD34D), "Meledak 2 kali di area 3×3 sekitarnya.")),
                        Triple(0, SpecialType.BOMB, Triple("Bola Pelangi (5 Sebaris Lurus)", Color(0xFFF9A8D4), "Tukar dengan permata apa saja untuk menghancurkan semua warna tersebut."))
                    )
                    specialsGuide.forEach { (cType, sp, info) ->
                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(12.dp)).padding(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Canvas(Modifier.size(32.dp)) {
                                drawCandyShape(cType, sp, size.width * 0.5f, size.height * 0.5f, size.minDimension * 0.44f)
                            }
                            Column(Modifier.weight(1f)) {
                                Text(info.first, color = info.second, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                                Text(info.third, color = Color(0xFFCBD5E1), fontSize = 10.sp, lineHeight = 13.sp)
                            }
                        }
                    }
                    Text("*Tips: Ketuk 2× pada item spesial untuk langsung meledakkannya!", color = Color(0xFF94A3B8), fontSize = 10.sp)

                    // Booster Bawah Papan
                    Text("Booster Bawah Papan (Tanpa Mengurangi Langkah):", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    BoosterKey.entries.forEach { b ->
                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(12.dp)).padding(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            BoosterVectorIcon(b, Modifier.size(30.dp))
                            Column(Modifier.weight(1f)) {
                                Text(b.fullName, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                                Text(b.description, color = Color(0xFFCBD5E1), fontSize = 10.sp, lineHeight = 13.sp)
                            }
                        }
                    }

                    // Kombinasi Spesial & Hadiah
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text("Kombinasi Spesial (Tukar 2 Spesial):", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Text("• Roket + Roket: Meluncurkan 3 roket target sekaligus!", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                        Text("• Roket + Laser / Bom: Roket membawa ledakan besar langsung ke target misi.", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                        Text("• Laser + Laser: Hancurkan 1 baris & 1 kolom sekaligus (+).", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                        Text("• Laser + Bom: Ledakan raksasa 3 baris & 3 kolom.", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                        Text("• Bom + Bom: Ledakan besar area 5×5.", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                        Text("• Bola Pelangi + Spesial: Ubah semua warna yang ditukar jadi item spesial tersebut lalu meledak!", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                        Text("• Bola Pelangi + Bola Pelangi: Bersihkan seluruh papan seketika.", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text("Hadiah & Koin:", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Text("• Klaim Hadiah Harian setiap hari (streak 7 hari) dan buka Peti Bintang tiap mengumpulkan 10 ⭐.", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                        Text("• Gunakan Koin 🪙 di Toko Item atau untuk membeli +5 Langkah saat hampir menang.", color = Color(0xFFCBD5E1), fontSize = 10.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun UpdateModal(
    vm: Match3ViewModel,
    onRequestInstallPermission: () -> Unit,
    onLaunchApkInstaller: (File) -> Unit
) {
    val upd = vm.updateInfo
    Dialog(onDismissRequest = { if (!vm.updateDownloading) vm.showUpdateModal = false }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("📲", fontSize = 22.sp)
                    Text("Update Aplikasi", color = Color(0xFF6EE7B7), fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                }
                if (!vm.updateDownloading) {
                    Text("✕", color = Color(0xFF94A3B8), fontSize = 18.sp, modifier = Modifier.clickable { vm.showUpdateModal = false }.padding(4.dp))
                }
            }

            if (vm.updateChecking) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 18.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text("⏳", fontSize = 30.sp)
                    Text("Sedang mengecek versi terbaru...", color = Color(0xFFCBD5E1), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            } else if (upd == null) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(CardBg)
                        .border(1.dp, BorderLight, RoundedCornerShape(16.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text("✓ Sudah Versi Terbaru", color = Color(0xFF34D399), fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
                    Text("Versi terpasang saat ini: v${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                    vm.updateStatusMessage?.let { msg ->
                        Text(msg, color = Color(0xFF94A3B8), fontSize = 11.sp)
                    }
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { vm.showUpdateModal = false },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0x1AFFFFFF))
                    ) {
                        Text("Tutup", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                    Button(
                        onClick = { vm.checkForAppUpdate(manual = true) },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5))
                    ) {
                        Text("Cek Lagi", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                }
            } else {
                // Version diff pill
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color(0x1F10B981))
                        .border(1.dp, Color(0x4D34D399), RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("Versi Baru Tersedia", color = Color(0xFF6EE7B7), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                        Text("v${BuildConfig.VERSION_NAME} ➔ v${upd.versionName}", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                    }
                    Text("Build ${upd.versionCode}", color = Color(0xFFA7F3D0), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(CardBg)
                        .border(1.dp, BorderLight, RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text("Catatan Pembaruan:", color = Color(0xFFFCD34D), fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                    Text(upd.notes, color = Color(0xFFE2E8F0), fontSize = 12.sp, lineHeight = 17.sp)
                }

                if (vm.updateDownloading) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Mengunduh MyGame.apk...", color = Color(0xFFCBD5E1), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            val sizeLabel = if (vm.updateTotalBytes > 0L) {
                                "${fmtBytesMb(vm.updateDownloadedBytes)} / ${fmtBytesMb(vm.updateTotalBytes)} (${vm.updateProgressPercent}%)"
                            } else {
                                "${fmtBytesMb(vm.updateDownloadedBytes)}"
                            }
                            Text(sizeLabel, color = Color(0xFF6EE7B7), fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(10.dp)
                                .clip(CircleShape)
                                .background(Color(0xCC1E293B))
                        ) {
                            val frac = (vm.updateProgressPercent / 100f).coerceIn(0.04f, 1f)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(frac)
                                    .height(10.dp)
                                    .clip(CircleShape)
                                    .background(Brush.horizontalGradient(listOf(Color(0xFF10B981), Color(0xFF22D3EE))))
                            )
                        }
                    }
                } else {
                    vm.updateStatusMessage?.let { msg ->
                        Text(
                            msg,
                            color = if (vm.needsInstallPermission) Color(0xFFFCD34D) else Color(0xFFCBD5E1),
                            fontSize = 11.sp,
                            lineHeight = 15.sp
                        )
                    }
                }

                if (vm.needsInstallPermission && vm.downloadedApkFile != null) {
                    Button(
                        onClick = onRequestInstallPermission,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFF59E0B))
                    ) {
                        Text("Izinkan Pemasangan Aplikasi", color = Color(0xFF09090B), fontWeight = FontWeight.ExtraBold)
                    }
                }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            if (vm.updateDownloading) vm.cancelUpdateDownload() else vm.showUpdateModal = false
                        },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0x1AFFFFFF))
                    ) {
                        Text(if (vm.updateDownloading) "Batal" else "Nanti", color = Color.White, fontWeight = FontWeight.Bold)
                    }

                    Button(
                        onClick = { vm.startUpdateDownload(onRequestInstallPermission, onLaunchApkInstaller) },
                        enabled = !vm.updateDownloading,
                        modifier = Modifier.weight(1.4f),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981))
                    ) {
                        Text(
                            text = when {
                                vm.updateDownloading -> "${vm.updateProgressPercent}%"
                                vm.downloadedApkFile != null -> "Pasang Sekarang"
                                else -> "⬇️ Download & Pasang"
                            },
                            color = Color(0xFF020617),
                            fontWeight = FontWeight.ExtraBold
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DailyModal(vm: Match3ViewModel) {
    val streak = vm.getDailyStreakState()
    Dialog(onDismissRequest = { vm.showDailyModal = false }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column {
                    Text("🎁 Hadiah Harian", color = Color(0xFFFCD34D), fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                    Text(
                        if (streak.canClaim) "Hari ke-${streak.nextDayIndex + 1} siap diklaim!" else "Sudah diklaim hari ini. Kembali besok!",
                        color = Color(0xFF94A3B8),
                        fontSize = 11.sp
                    )
                }
                Text("✕", color = Color(0xFF94A3B8), fontSize = 18.sp, modifier = Modifier.clickable { vm.showDailyModal = false }.padding(4.dp))
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (rowIdx in 0..1) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (colIdx in 0..2) {
                            val idx = rowIdx * 3 + colIdx
                            val item = LevelsRepository.DAILY_REWARDS[idx]
                            val claimed = idx < streak.claimedDays
                            val isToday = streak.canClaim && idx == streak.nextDayIndex
                            DailyCell(item, claimed, isToday, Modifier.weight(1f))
                        }
                    }
                }
                val day7 = LevelsRepository.DAILY_REWARDS[6]
                DailyCell(day7, 6 < streak.claimedDays, streak.canClaim && streak.nextDayIndex == 6, Modifier.fillMaxWidth())
            }

            Button(
                onClick = { vm.claimDailyReward() },
                enabled = streak.canClaim,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (streak.canClaim) Color(0xFFF59E0B) else Color(0x1AFFFFFF)
                )
            ) {
                Text(
                    if (streak.canClaim) "Klaim Hadiah Hari ${streak.nextDayIndex + 1}" else "✓ Sudah Diklaim Hari Ini",
                    color = if (streak.canClaim) Color(0xFF09090B) else Color(0xFF94A3B8),
                    fontWeight = FontWeight.ExtraBold
                )
            }
        }
    }
}

@Composable
private fun DailyCell(item: DailyRewardDef, claimed: Boolean, isToday: Boolean, modifier: Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(if (isToday) Color(0x33FBBF24) else if (claimed) Color(0x2610B981) else CardBg)
            .border(1.dp, if (isToday) Color(0xFFFCD34D) else if (claimed) Color(0x6634D399) else BorderLight, RoundedCornerShape(14.dp))
            .padding(8.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text("HARI ${item.day}", color = if (isToday) Color(0xFFFCD34D) else Color(0xFF94A3B8), fontSize = 10.sp, fontWeight = FontWeight.ExtraBold)
        Text(if (item.day == 7) "👑" else if (claimed) "✅" else "🎁", fontSize = 18.sp)
        Text(item.title, color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
    }
}

@Composable
private fun ShopModal(vm: Match3ViewModel) {
    val st = vm.playerState
    Dialog(onDismissRequest = { vm.showShopModal = false }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column {
                    Text("🛒 Toko Item", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                    Text("Saldo Kamu: 🪙 ${fmtNum(st.coins)}", color = Color(0xFFFCD34D), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                }
                Text("✕", color = Color(0xFF94A3B8), fontSize = 18.sp, modifier = Modifier.clickable { vm.showShopModal = false }.padding(4.dp))
            }

            BoosterKey.entries.forEach { b ->
                val owned = st.boosters[b] ?: 0
                val canAfford = st.coins >= b.price
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(16.dp)).padding(10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(Modifier.weight(1f).padding(end = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(
                            modifier = Modifier
                                .size(42.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color(0xCC0F172A))
                                .border(1.dp, Color(0x26FFFFFF), RoundedCornerShape(12.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            BoosterVectorIcon(b, Modifier.size(28.dp))
                        }
                        Column {
                            Text("${b.fullName} (×$owned)", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                            Text(b.description, color = Color(0xFF94A3B8), fontSize = 10.sp, lineHeight = 13.sp)
                        }
                    }
                    Button(
                        onClick = { vm.buyShopItem(b) },
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = if (canAfford) Color(0xFFFBBF24) else Color(0x1AFFFFFF))
                    ) {
                        Text("🪙 ${b.price}", color = if (canAfford) Color(0xFF09090B) else Color(0xFF94A3B8), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                    }
                }
            }

            val full = st.lives >= GameConstants.MAX_LIVES
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(CardBg).border(1.dp, BorderLight, RoundedCornerShape(16.dp)).padding(10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(Modifier.weight(1f).padding(end = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color(0x26F43F5E))
                            .border(1.dp, Color(0x40FB7185), RoundedCornerShape(12.dp)),
                        contentAlignment = Alignment.Center
                    ) {
                        Text("❤️", fontSize = 20.sp)
                    }
                    Column {
                        Text("Isi Penuh Nyawa (${st.lives}/${GameConstants.MAX_LIVES})", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                        Text("Pulihkan semua nyawa permainan seketika.", color = Color(0xFF94A3B8), fontSize = 10.sp)
                    }
                }
                Button(
                    onClick = { vm.buyFullLives() },
                    enabled = !full,
                    shape = RoundedCornerShape(12.dp),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = if (full) Color(0x14FFFFFF) else Color(0xFFF43F5E))
                ) {
                    Text(if (full) "Penuh" else "🪙 ${GameConstants.REFILL_LIVES_COST}", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                }
            }
        }
    }
}

@Composable
private fun LivesModal(vm: Match3ViewModel) {
    val st = vm.playerState
    val full = st.lives >= GameConstants.MAX_LIVES
    Dialog(onDismissRequest = { vm.showLivesModal = false }) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xF50F172A))
                .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(24.dp))
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text("❤️", fontSize = 44.sp)
            Text(if (full) "Nyawa Penuh" else if (st.lives <= 0) "Nyawa Habis!" else "Isi Nyawa", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
            Text(
                if (full) "${GameConstants.MAX_LIVES} / ${GameConstants.MAX_LIVES} Nyawa tersedia. Siap bermain!"
                else "${st.lives} / ${GameConstants.MAX_LIVES} Nyawa · +1 lagi dalam ${vm.formatLifeTimerText()}",
                color = Color(0xFFCBD5E1),
                fontSize = 12.sp,
                textAlign = TextAlign.Center
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = { vm.showLivesModal = false },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0x1AFFFFFF))
                ) { Text("Tutup", color = Color.White, fontWeight = FontWeight.Bold) }
                Button(
                    onClick = { vm.buyFullLives() },
                    enabled = !full,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = if (full) Color(0x1AFFFFFF) else Color(0xFFF43F5E))
                ) { Text(if (full) "Penuh" else "Isi (${GameConstants.REFILL_LIVES_COST} 🪙)", color = Color.White, fontWeight = FontWeight.Bold) }
            }
        }
    }
}

// ==========================================
// UI HELPERS
// ==========================================
@Composable
private fun IconChip(icon: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(36.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(GlassBg)
            .border(1.dp, BorderLight, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(icon, fontSize = 14.sp)
    }
}

@Composable
private fun SmallNavBtn(icon: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(32.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(Color(0x1AFFFFFF))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(icon, fontSize = 13.sp)
    }
}

@Composable
private fun StatCol(label: String, value: String, color: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(label, color = Color(0xFF94A3B8), fontSize = 10.sp, fontWeight = FontWeight.Bold)
        Text(value, color = color, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
    }
}

@Composable
private fun HubCard(
    modifier: Modifier,
    icon: String,
    title: String,
    sub: String,
    subColor: Color,
    highlight: Boolean,
    highlightBorder: Color,
    highlightBg: Color,
    onClick: () -> Unit
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(if (highlight) highlightBg else GlassBg)
            .border(1.dp, if (highlight) highlightBorder else BorderLight, RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp)
    ) {
        Text(icon, fontSize = 20.sp)
        Text(title, color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(sub, color = subColor, fontSize = 10.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
