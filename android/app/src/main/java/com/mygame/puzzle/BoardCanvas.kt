package com.mygame.puzzle

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

@Composable
fun BoardCanvasView(
    vm: Match3ViewModel,
    modifier: Modifier = Modifier
) {
    val board = vm.board
    val motionProgress = remember { Animatable(1f) }
    var activeMotionEpoch by remember { mutableLongStateOf(0L) }
    val shakeAnim = remember { Animatable(0f) }

    LaunchedEffect(vm.motionEpoch) {
        if (vm.motionEpoch > 0L) {
            motionProgress.snapTo(0f)
            activeMotionEpoch = vm.motionEpoch
            motionProgress.animateTo(
                targetValue = 1f,
                animationSpec = tween(
                    durationMillis = vm.motionDurationMs.toInt().coerceIn(120, 420),
                    easing = FastOutSlowInEasing
                )
            )
        } else {
            activeMotionEpoch = 0L
            motionProgress.snapTo(1f)
        }
    }

    LaunchedEffect(vm.shakeEpoch) {
        if (vm.shakeEpoch > 0L) {
            shakeAnim.snapTo(0f)
            shakeAnim.animateTo(1f, tween(240))
            shakeAnim.snapTo(0f)
        }
    }

    var fxClockNanos by remember { mutableLongStateOf(0L) }
    LaunchedEffect(vm.fxList.size > 0) {
        if (vm.fxList.isEmpty()) {
            fxClockNanos = 0L
            return@LaunchedEffect
        }
        while (vm.fxList.isNotEmpty()) {
            withFrameNanos { now ->
                fxClockNanos = now
                vm.pruneExpiredFx(now)
            }
        }
        fxClockNanos = 0L
    }

    val infinite = rememberInfiniteTransition(label = "pulse")
    val selectedPulse by infinite.animateFloat(
        initialValue = 1.07f,
        targetValue = 1.17f,
        animationSpec = infiniteRepeatable(tween(360), RepeatMode.Reverse),
        label = "sel"
    )
    val hintPulse by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(650), RepeatMode.Reverse),
        label = "hint"
    )
    val armedPulse by infinite.animateFloat(
        initialValue = 1.02f,
        targetValue = 1.20f,
        animationSpec = infiniteRepeatable(tween(210), RepeatMode.Reverse),
        label = "armed"
    )

    var dragOrigin by remember { mutableStateOf<GridPos?>(null) }
    var dragDx by remember { mutableFloatStateOf(0f) }
    var dragDy by remember { mutableFloatStateOf(0f) }

    val textPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }
    val strokePaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            style = Paint.Style.STROKE
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }
    val monogramPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textAlign = Paint.Align.CENTER
            color = android.graphics.Color.WHITE
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
    }

    val currentBooster by rememberUpdatedState(vm.activeBooster)
    val currentAnimating by rememberUpdatedState(vm.isAnimating)
    val currentMoves by rememberUpdatedState(vm.moves)
    val borderColor = if (currentBooster != null) Color(0xFFFACC15) else Color(0x26FFFFFF)

    Box(
        modifier = modifier
            .aspectRatio(1f)
            .clip(RoundedCornerShape(18.dp))
            .background(
                Brush.radialGradient(
                    colors = listOf(Color(0xE00F172A), Color(0xF209090B))
                )
            )
            .border(1.5.dp, borderColor, RoundedCornerShape(18.dp))
            .padding(5.dp)
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(14.dp))
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        if (currentAnimating || currentMoves <= 0) return@awaitEachGesture
                        val cellPx = size.width / GameConstants.BOARD_SIZE.toFloat()
                        if (cellPx <= 0f) return@awaitEachGesture
                        val startCol = (down.position.x / cellPx).toInt().coerceIn(0, GameConstants.BOARD_SIZE - 1)
                        val startRow = (down.position.y / cellPx).toInt().coerceIn(0, GameConstants.BOARD_SIZE - 1)

                        if (currentBooster != null) {
                            while (true) {
                                val event = awaitPointerEvent()
                                val ch = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!ch.pressed) {
                                    vm.onBoardTap(startRow, startCol)
                                    break
                                }
                            }
                            return@awaitEachGesture
                        }

                        dragOrigin = GridPos(startRow, startCol)
                        dragDx = 0f
                        dragDy = 0f
                        var swiped = false
                        var maxDist = 0f
                        val threshold = max(14f, cellPx * 0.34f)

                        try {
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!change.pressed) {
                                    if (!swiped && maxDist < cellPx * 0.22f) {
                                        vm.onBoardTap(startRow, startCol)
                                    }
                                    break
                                }
                                val dx = change.position.x - down.position.x
                                val dy = change.position.y - down.position.y
                                maxDist = max(maxDist, kotlin.math.hypot(dx, dy))
                                dragDx = dx
                                dragDy = dy

                                if (!swiped && (abs(dx) > threshold || abs(dy) > threshold)) {
                                    swiped = true
                                    dragOrigin = null
                                    dragDx = 0f
                                    dragDy = 0f
                                    val horiz = abs(dx) >= abs(dy)
                                    val axis = if (horiz) dx else dy
                                    val dragRatio = (abs(axis * 0.85f) / cellPx).coerceIn(0f, 0.48f)
                                    if (horiz) {
                                        vm.onBoardSwipe(startRow, startCol, 0, if (dx > 0f) 1 else -1, dragRatio)
                                    } else {
                                        vm.onBoardSwipe(startRow, startCol, if (dy > 0f) 1 else -1, 0, dragRatio)
                                    }
                                    change.consume()
                                    break
                                }
                                change.consume()
                            }
                        } finally {
                            dragOrigin = null
                            dragDx = 0f
                            dragDy = 0f
                        }
                    }
                }
        ) {
            val boardPx = min(size.width, size.height)
            val cellPx = boardPx / GameConstants.BOARD_SIZE.toFloat()
            val gap = cellPx * 0.055f

            val shakeP = shakeAnim.value
            val shakeX = if (shakeP > 0f) sin(shakeP * 28f) * 5f * (1f - shakeP) else 0f
            val shakeY = if (shakeP > 0f) cos(shakeP * 24f) * 3.5f * (1f - shakeP) else 0f

            withTransform({ translate(shakeX, shakeY) }) {
                // 1. Sockets & Holes (matching #boardSockets)
                for (r in 0 until GameConstants.BOARD_SIZE) {
                    for (c in 0 until GameConstants.BOARD_SIZE) {
                        val cell = board[r][c]
                        val left = c * cellPx + gap
                        val top = r * cellPx + gap
                        val boxSize = cellPx - gap * 2f
                        val corner = CornerRadius(cellPx * 0.16f, cellPx * 0.16f)

                        if (cell.isHole) {
                            drawRoundRect(
                                color = Color(0x7305060C),
                                topLeft = Offset(left, top),
                                size = Size(boxSize, boxSize),
                                cornerRadius = corner
                            )
                        } else {
                            drawRoundRect(
                                color = Color(0x0BFFFFFF),
                                topLeft = Offset(left, top),
                                size = Size(boxSize, boxSize),
                                cornerRadius = corner
                            )
                            drawRoundRect(
                                color = Color(0x10FFFFFF),
                                topLeft = Offset(left, top),
                                size = Size(boxSize, boxSize),
                                cornerRadius = corner,
                                style = Stroke(width = 1.2f)
                            )
                        }
                    }
                }

                // 1b. Hole Logos (matching renderHoleLogos() in game.js)
                drawHoleLogos(board, cellPx, monogramPaint)

                // Compute live drag partner preview
                val dOrig = dragOrigin
                var dragClampedPx = 0f
                var dragHoriz = true
                var partnerPos: GridPos? = null
                if (dOrig != null && !vm.isAnimating && vm.moves > 0 && board[dOrig.r][dOrig.c].isCandy) {
                    dragHoriz = abs(dragDx) >= abs(dragDy)
                    val axis = if (dragHoriz) dragDx else dragDy
                    val dir = if (axis > 0f) 1 else if (axis < 0f) -1 else 0
                    val nR = dOrig.r + if (!dragHoriz) dir else 0
                    val nC = dOrig.c + if (dragHoriz) dir else 0
                    if (dir != 0 && nR in 0 until GameConstants.BOARD_SIZE && nC in 0 until GameConstants.BOARD_SIZE && board[nR][nC].isCandy) {
                        partnerPos = GridPos(nR, nC)
                    }
                    dragClampedPx = (axis * 0.85f).coerceIn(-cellPx * 0.48f, cellPx * 0.48f)
                }

                val t = if (vm.motionEpoch > 0L && activeMotionEpoch != vm.motionEpoch) {
                    0f
                } else {
                    motionProgress.value
                }
                val easedT = 1f - (1f - t).pow(3)

                // 2. Draw all tiles (defer dragged tile so it stays on top)
                var deferredDragged: Triple<Int, Int, Cell>? = null
                for (r in 0 until GameConstants.BOARD_SIZE) {
                    for (c in 0 until GameConstants.BOARD_SIZE) {
                        val cell = board[r][c]
                        if (cell.isHole || cell.isEmpty) continue
                        if (dOrig != null && dOrig.r == r && dOrig.c == c) {
                            deferredDragged = Triple(r, c, cell)
                            continue
                        }
                        var drawRow = r.toFloat()
                        var drawCol = c.toFloat()
                        if (t < 1f && (cell.fromRow != null || cell.fromCol != null)) {
                            val fr = cell.fromRow ?: r.toFloat()
                            val fc = cell.fromCol ?: c.toFloat()
                            drawRow = fr + (r - fr) * easedT
                            drawCol = fc + (c - fc) * easedT
                        }

                        var extraOx = 0f
                        var extraOy = 0f
                        var scaleFactor = 1f
                        var rotDeg = 0f

                        if (partnerPos != null && partnerPos.r == r && partnerPos.c == c) {
                            val shift = -dragClampedPx * 0.55f
                            if (dragHoriz) extraOx = shift else extraOy = shift
                            scaleFactor = 0.90f
                        }

                        if (cell.destroying) {
                            scaleFactor *= 0.72f
                            rotDeg = -10f
                        } else if (cell.special == SpecialType.WRAPPED_ARMED) {
                            scaleFactor *= armedPulse
                        } else if (vm.selectedTile == GridPos(r, c) || vm.boosterSwapFirst == GridPos(r, c)) {
                            scaleFactor *= selectedPulse
                        }

                        var hintOx = 0f
                        var hintOy = 0f
                        val hp = vm.hintPair
                        if (hp != null && !vm.isAnimating) {
                            if (hp.first == GridPos(r, c)) {
                                hintOx = (hp.second.c - hp.first.c) * cellPx * 0.14f * hintPulse
                                hintOy = (hp.second.r - hp.first.r) * cellPx * 0.14f * hintPulse
                            } else if (hp.second == GridPos(r, c)) {
                                hintOx = (hp.first.c - hp.second.c) * cellPx * 0.14f * hintPulse
                                hintOy = (hp.first.r - hp.second.r) * cellPx * 0.14f * hintPulse
                            }
                        }

                        val cx = (drawCol + 0.5f) * cellPx + extraOx + hintOx
                        val cy = (drawRow + 0.5f) * cellPx + extraOy + hintOy
                        val isSelected = vm.selectedTile == GridPos(r, c) || vm.boosterSwapFirst == GridPos(r, c)
                        val isHint = hp != null && (hp.first == GridPos(r, c) || hp.second == GridPos(r, c))

                        rotate(rotDeg, pivot = Offset(cx, cy)) {
                            drawCellTile(
                                cell = cell,
                                cx = cx,
                                cy = cy,
                                cellPx = cellPx,
                                scale = scaleFactor,
                                isSelected = isSelected,
                                isHint = isHint,
                                textPaint = textPaint
                            )
                        }
                    }
                }

                // Draw dragged tile on top
                deferredDragged?.let { (r, c, cell) ->
                    val ox = if (dragHoriz) dragClampedPx else 0f
                    val oy = if (!dragHoriz) dragClampedPx else 0f
                    drawCellTile(
                        cell = cell,
                        cx = (c + 0.5f) * cellPx + ox,
                        cy = (r + 0.5f) * cellPx + oy,
                        cellPx = cellPx,
                        scale = 1.08f,
                        isSelected = true,
                        isHint = false,
                        textPaint = textPaint
                    )
                }

                // 3. Draw FX overlay
                val nowNanos = if (fxClockNanos > 0L) fxClockNanos else System.nanoTime()
                for (fx in vm.fxList) {
                    val prog = ((nowNanos - fx.startNanos) / (fx.durationMs * 1_000_000f)).coerceIn(0f, 1f)
                    when (fx) {
                        is FxBeam -> {
                            val alpha = if (prog < 0.35f) 1f else 1f - (prog - 0.35f) / 0.65f
                            val thickScale = if (prog < 0.4f) 0.8f + prog * 0.85f else max(0.25f, 1.14f - (prog - 0.4f) * 1.4f)
                            val lenScale = if (prog < 0.4f) 0.2f + prog * 2.0f else 1.04f
                            if (fx.isHorizontal) {
                                val w = boardPx * lenScale
                                val h = cellPx * 0.55f * thickScale
                                val x = (boardPx - w) * 0.5f
                                val y = (fx.index + 0.5f) * cellPx - h * 0.5f
                                drawRect(Color(0xFF38BDF8).copy(alpha = 0.42f * alpha), Offset(x, y - 3f), Size(w, h + 6f))
                                drawRect(Color.White.copy(alpha = alpha), Offset(x, y + h * 0.22f), Size(w, h * 0.56f))
                            } else {
                                val w = cellPx * 0.55f * thickScale
                                val h = boardPx * lenScale
                                val x = (fx.index + 0.5f) * cellPx - w * 0.5f
                                val y = (boardPx - h) * 0.5f
                                drawRect(Color(0xFFFB7185).copy(alpha = 0.42f * alpha), Offset(x - 3f, y), Size(w + 6f, h))
                                drawRect(Color.White.copy(alpha = alpha), Offset(x + w * 0.22f, y), Size(w * 0.56f, h))
                            }
                        }
                        is FxZap -> {
                            val lineProg = min(1f, prog / 0.45f)
                            val alpha = if (prog < 0.45f) 1f else 1f - (prog - 0.45f) / 0.55f
                            val sx = fx.x1 * cellPx
                            val sy = fx.y1 * cellPx
                            val ex = sx + (fx.x2 - fx.x1) * cellPx * lineProg
                            val ey = sy + (fx.y2 - fx.y1) * cellPx * lineProg
                            drawLine(fx.color.copy(alpha = alpha), Offset(sx, sy), Offset(ex, ey), strokeWidth = 9f, cap = StrokeCap.Round)
                            drawLine(Color.White.copy(alpha = alpha), Offset(sx, sy), Offset(ex, ey), strokeWidth = 3.5f, cap = StrokeCap.Round)
                        }
                        is FxRing -> {
                            val ease = 1f - (1f - prog).pow(3)
                            val rad = cellPx * (0.14f + fx.maxRadiusCells * ease)
                            drawCircle(
                                color = fx.color.copy(alpha = 0.92f * (1f - prog)),
                                radius = rad,
                                center = Offset(fx.gridX * cellPx, fx.gridY * cellPx),
                                style = Stroke(width = max(2f, 5.5f * (1f - prog * 0.6f)))
                            )
                        }
                        is FxParticle -> {
                            val ease = 1f - (1f - prog).pow(3)
                            val px = (fx.gridX + fx.dxCells * ease) * cellPx
                            val py = (fx.gridY + fx.dyCells * ease) * cellPx
                            val rad = max(1f, fx.radiusDp.dp.toPx() * (1f - prog * 0.85f))
                            drawCircle(
                                color = fx.color.copy(alpha = 1f - prog),
                                radius = rad,
                                center = Offset(px, py)
                            )
                        }
                        is FxRocket -> {
                            val ease = 1f - (1f - prog).pow(2.4f)
                            val rx = (fx.x1 + (fx.x2 - fx.x1) * ease) * cellPx
                            val ry = (fx.y1 + (fx.y2 - fx.y1) * ease) * cellPx
                            val angDeg = (atan2(fx.y2 - fx.y1, fx.x2 - fx.x1) * 180f / Math.PI.toFloat())
                            val alpha = if (prog < 0.82f) 1f else max(0f, 1f - (prog - 0.82f) / 0.18f)
                            rotate(angDeg, pivot = Offset(rx, ry)) {
                                val flame = Path().apply {
                                    moveTo(rx - 14f, ry - 5f)
                                    lineTo(rx - 28f, ry)
                                    lineTo(rx - 14f, ry + 5f)
                                    close()
                                }
                                drawPath(flame, Color(0xFFFDE047).copy(alpha = alpha))
                                val body = Path().apply {
                                    moveTo(rx + 18f, ry)
                                    lineTo(rx - 10f, ry - 10f)
                                    lineTo(rx - 6f, ry)
                                    lineTo(rx - 10f, ry + 10f)
                                    close()
                                }
                                drawPath(body, fx.color.copy(alpha = alpha))
                                drawPath(body, Color.White.copy(alpha = alpha), style = Stroke(width = 2.5f))
                            }
                        }
                        is FxFloatLabel -> {
                            val ease = 1f - (1f - prog).pow(3)
                            val fxX = fx.gridX * cellPx
                            val fxY = fx.gridY * cellPx - cellPx * 0.85f * ease
                            val alphaInt = ((if (prog < 0.65f) 1f else max(0f, 1f - (prog - 0.65f) / 0.35f)) * 255).toInt().coerceIn(0, 255)
                            val fontPx = cellPx * 0.34f
                            strokePaint.textSize = fontPx
                            strokePaint.strokeWidth = fontPx * 0.2f
                            strokePaint.color = android.graphics.Color.argb(alphaInt, 9, 9, 11)
                            textPaint.textSize = fontPx
                            textPaint.color = android.graphics.Color.argb(alphaInt, 253, 224, 71)
                            drawContext.canvas.nativeCanvas.drawText(fx.text, fxX, fxY, strokePaint)
                            drawContext.canvas.nativeCanvas.drawText(fx.text, fxX, fxY, textPaint)
                        }
                        is FxFlyingCollect -> {
                            val ease = 1f - (1f - prog).pow(2.5f)
                            val endCol = 1.1f
                            val endRow = -0.35f
                            val curX = (fx.startCol + (endCol - fx.startCol) * ease) * cellPx
                            val curY = (fx.startRow + (endRow - fx.startRow) * ease - sin(prog * Math.PI.toFloat()) * 0.45f) * cellPx
                            val sc = if (prog < 0.45f) 1f + 0.14f * (prog / 0.45f) else 1.14f - 0.45f * ((prog - 0.45f) / 0.55f)
                            val rad = cellPx * 0.36f * sc
                            if (fx.obstacleType < 0) {
                                drawObstacleShape(fx.obstacleType, 1, curX, curY, rad)
                            } else if (fx.candyType >= 0) {
                                drawCandyShape(fx.candyType, SpecialType.NONE, curX, curY, rad)
                            }
                        }
                        is FxConfettiPiece -> Unit
                    }
                }
            }
        }
    }
}

private fun DrawScope.drawHoleLogos(
    board: Array<Array<Cell>>,
    cellPx: Float,
    monogramPaint: Paint
) {
    val visited = HashSet<String>()
    fun isHole(r: Int, c: Int): Boolean =
        r in 0 until GameConstants.BOARD_SIZE && c in 0 until GameConstants.BOARD_SIZE && board[r][c].isHole

    for (r in 0 until GameConstants.BOARD_SIZE) {
        for (c in 0 until GameConstants.BOARD_SIZE) {
            val key = "$r,$c"
            if (!isHole(r, c) || !visited.add(key)) continue

            if (isHole(r, c + 1) && isHole(r + 1, c) && isHole(r + 1, c + 1) &&
                !visited.contains("$r,${c + 1}") && !visited.contains("${r + 1},$c") && !visited.contains("${r + 1},${c + 1}")
            ) {
                visited.add("$r,${c + 1}")
                visited.add("${r + 1},$c")
                visited.add("${r + 1},${c + 1}")

                val left = c * cellPx + cellPx * 0.12f
                val top = r * cellPx + cellPx * 0.12f
                val boxSize = cellPx * 2f - cellPx * 0.24f
                val cr = CornerRadius(cellPx * 0.26f, cellPx * 0.26f)
                drawRoundRect(
                    color = Color(0xCC0F172A),
                    topLeft = Offset(left, top),
                    size = Size(boxSize, boxSize),
                    cornerRadius = cr
                )
                drawRoundRect(
                    color = Color(0x40818CF8),
                    topLeft = Offset(left, top),
                    size = Size(boxSize, boxSize),
                    cornerRadius = cr,
                    style = Stroke(width = 1.6f)
                )
                drawAppGemLogo(
                    cx = (c + 1f) * cellPx,
                    cy = (r + 1f) * cellPx,
                    logoSize = boxSize * 0.72f,
                    alpha = 0.85f,
                    monogramPaint = monogramPaint
                )
            } else {
                drawAppGemLogo(
                    cx = (c + 0.5f) * cellPx,
                    cy = (r + 0.5f) * cellPx,
                    logoSize = cellPx * 0.66f,
                    alpha = 0.45f,
                    monogramPaint = monogramPaint
                )
            }
        }
    }
}

fun DrawScope.drawAppGemLogo(
    cx: Float,
    cy: Float,
    logoSize: Float,
    alpha: Float = 1f,
    monogramPaint: Paint? = null
) {
    val half = logoSize * 0.5f
    val left = cx - half
    val top = cy - half
    val cr = CornerRadius(logoSize * 0.22f, logoSize * 0.22f)

    // Background card matching icon.svg
    drawRoundRect(
        brush = Brush.linearGradient(
            colors = listOf(Color(0xFF1E1B4B), Color(0xFF311042), Color(0xFF09090B)),
            start = Offset(left, top),
            end = Offset(left + logoSize, top + logoSize)
        ),
        topLeft = Offset(left, top),
        size = Size(logoSize, logoSize),
        cornerRadius = cr,
        alpha = alpha
    )
    drawRoundRect(
        color = Color.White.copy(alpha = 0.14f * alpha),
        topLeft = Offset(left + logoSize * 0.023f, top + logoSize * 0.023f),
        size = Size(logoSize * 0.954f, logoSize * 0.954f),
        cornerRadius = CornerRadius(logoSize * 0.20f, logoSize * 0.20f),
        style = Stroke(width = max(1f, logoSize * 0.01f))
    )

    // 4 Corner glowing dots
    drawCircle(Color(0xFF38BDF8).copy(alpha = 0.85f * alpha), logoSize * 0.043f, Offset(left + logoSize * 0.225f, top + logoSize * 0.244f))
    drawCircle(Color(0xFF4ADE80).copy(alpha = 0.85f * alpha), logoSize * 0.035f, Offset(left + logoSize * 0.771f, top + logoSize * 0.225f))
    drawCircle(Color(0xFFC084FC).copy(alpha = 0.85f * alpha), logoSize * 0.035f, Offset(left + logoSize * 0.205f, top + logoSize * 0.762f))
    drawCircle(Color(0xFFFB7185).copy(alpha = 0.85f * alpha), logoSize * 0.047f, Offset(left + logoSize * 0.791f, top + logoSize * 0.752f))

    // Soft glow behind gem
    drawCircle(
        brush = Brush.radialGradient(
            colors = listOf(Color(0x55FF5500).copy(alpha = 0.35f * alpha), Color.Transparent),
            center = Offset(cx, cy),
            radius = logoSize * 0.44f
        ),
        radius = logoSize * 0.44f,
        center = Offset(cx, cy)
    )

    // Center crystal gem pentagon
    fun pt(px: Float, py: Float) = Offset(left + logoSize * px, top + logoSize * py)
    val gem = Path().apply {
        moveTo(pt(0.50f, 0.172f).x, pt(0.50f, 0.172f).y)
        lineTo(pt(0.797f, 0.420f).x, pt(0.797f, 0.420f).y)
        lineTo(pt(0.680f, 0.797f).x, pt(0.680f, 0.797f).y)
        lineTo(pt(0.320f, 0.797f).x, pt(0.320f, 0.797f).y)
        lineTo(pt(0.203f, 0.420f).x, pt(0.203f, 0.420f).y)
        close()
    }
    drawPath(
        path = gem,
        brush = Brush.linearGradient(
            colors = listOf(Color(0xFFFF2A85), Color(0xFFFF7B00), Color(0xFFFFD000)),
            start = Offset(left + logoSize * 0.2f, top + logoSize * 0.17f),
            end = Offset(left + logoSize * 0.8f, top + logoSize * 0.8f)
        ),
        alpha = alpha
    )
    drawPath(
        path = gem,
        color = Color(0xFFFFF7ED).copy(alpha = alpha),
        style = Stroke(width = max(1.2f, logoSize * 0.015f), join = StrokeJoin.Round)
    )

    // Inner diamond facet
    val innerFacet = Path().apply {
        moveTo(pt(0.50f, 0.172f).x, pt(0.50f, 0.172f).y)
        lineTo(pt(0.648f, 0.420f).x, pt(0.648f, 0.420f).y)
        lineTo(pt(0.50f, 0.615f).x, pt(0.50f, 0.615f).y)
        lineTo(pt(0.352f, 0.420f).x, pt(0.352f, 0.420f).y)
        close()
    }
    drawPath(innerFacet, Color.White.copy(alpha = 0.22f * alpha))

    // Top-right shine facet
    val rightShine = Path().apply {
        moveTo(pt(0.50f, 0.172f).x, pt(0.50f, 0.172f).y)
        lineTo(pt(0.797f, 0.420f).x, pt(0.797f, 0.420f).y)
        lineTo(pt(0.648f, 0.420f).x, pt(0.648f, 0.420f).y)
        close()
    }
    drawPath(
        path = rightShine,
        brush = Brush.verticalGradient(
            colors = listOf(Color.White.copy(alpha = 0.75f * alpha), Color.Transparent),
            startY = top + logoSize * 0.17f,
            endY = top + logoSize * 0.42f
        )
    )

    // Top-left facet
    val leftShine = Path().apply {
        moveTo(pt(0.50f, 0.172f).x, pt(0.50f, 0.172f).y)
        lineTo(pt(0.203f, 0.420f).x, pt(0.203f, 0.420f).y)
        lineTo(pt(0.352f, 0.420f).x, pt(0.352f, 0.420f).y)
        close()
    }
    drawPath(leftShine, Color.White.copy(alpha = 0.35f * alpha))

    // Center "M" Monogram
    val paint = monogramPaint ?: Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
    }
    paint.textSize = logoSize * 0.24f
    val aInt = (255 * alpha).toInt().coerceIn(0, 255)
    paint.color = android.graphics.Color.argb((140 * alpha).toInt().coerceIn(0, 255), 0, 0, 0)
    drawContext.canvas.nativeCanvas.drawText("M", cx, cy + logoSize * 0.088f, paint)
    paint.color = android.graphics.Color.argb(aInt, 255, 255, 255)
    drawContext.canvas.nativeCanvas.drawText("M", cx, cy + logoSize * 0.072f, paint)
}

fun DrawScope.drawBoosterIconShape(key: BoosterKey, cx: Float, cy: Float, boxSize: Float) {
    val s = boxSize / 48f
    fun x(v: Float) = cx + (v - 24f) * s
    fun y(v: Float) = cy + (v - 24f) * s

    when (key) {
        BoosterKey.HAMMER -> {
            rotate(-32f, pivot = Offset(cx, cy)) {
                drawRoundRect(
                    color = Color(0xFFB45309),
                    topLeft = Offset(x(21f), y(18f)),
                    size = Size(6f * s, 23f * s),
                    cornerRadius = CornerRadius(3f * s, 3f * s)
                )
                drawRoundRect(
                    color = Color(0xFFFDE68A),
                    topLeft = Offset(x(21f), y(18f)),
                    size = Size(6f * s, 23f * s),
                    cornerRadius = CornerRadius(3f * s, 3f * s),
                    style = Stroke(width = 1.6f * s)
                )
                drawRoundRect(
                    brush = Brush.linearGradient(
                        listOf(Color(0xFFFEF08A), Color(0xFFFACC15), Color(0xFFCA8A04)),
                        Offset(x(11f), y(9f)),
                        Offset(x(37f), y(21f))
                    ),
                    topLeft = Offset(x(11f), y(9f)),
                    size = Size(26f * s, 12f * s),
                    cornerRadius = CornerRadius(4f * s, 4f * s)
                )
                drawRoundRect(
                    color = Color.White,
                    topLeft = Offset(x(11f), y(9f)),
                    size = Size(26f * s, 12f * s),
                    cornerRadius = CornerRadius(4f * s, 4f * s),
                    style = Stroke(width = 1.8f * s)
                )
                drawRoundRect(
                    color = Color.White.copy(alpha = 0.55f),
                    topLeft = Offset(x(14f), y(11f)),
                    size = Size(20f * s, 3.5f * s),
                    cornerRadius = CornerRadius(1.5f * s, 1.5f * s)
                )
            }
            drawCircle(Color(0xFFFEF08A), radius = 2.5f * s, center = Offset(x(36f), y(11f)))
        }
        BoosterKey.GLOVE -> {
            drawCircle(Color(0xFF0EA5E9).copy(alpha = 0.22f), radius = 18f * s, center = Offset(cx, cy))
            drawCircle(Color(0xFF7DD3FC), radius = 18f * s, center = Offset(cx, cy), style = Stroke(width = 1.8f * s))
            val topArrow = Path().apply {
                moveTo(x(14f), y(19f))
                lineTo(x(32f), y(19f))
                moveTo(x(27f), y(14f))
                lineTo(x(33f), y(19f))
                lineTo(x(27f), y(24f))
            }
            drawPath(topArrow, Color(0xFFFEF08A), style = Stroke(width = 3f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
            val botArrow = Path().apply {
                moveTo(x(34f), y(29f))
                lineTo(x(16f), y(29f))
                moveTo(x(21f), y(24f))
                lineTo(x(15f), y(29f))
                lineTo(x(21f), y(34f))
            }
            drawPath(botArrow, Color.White, style = Stroke(width = 3f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        BoosterKey.SHUFFLE -> {
            drawCircle(Color(0xFF22C55E).copy(alpha = 0.22f), radius = 18f * s, center = Offset(cx, cy))
            drawCircle(Color(0xFF86EFAC), radius = 18f * s, center = Offset(cx, cy), style = Stroke(width = 1.8f * s))
            val p1 = Path().apply {
                moveTo(x(13f), y(18f))
                cubicTo(x(18f), y(18f), x(22f), y(29f), x(29f), y(29f))
                lineTo(x(34f), y(29f))
                moveTo(x(30f), y(25f))
                lineTo(x(35f), y(29f))
                lineTo(x(30f), y(33f))
            }
            drawPath(p1, Color(0xFF86EFAC), style = Stroke(width = 2.8f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
            val p2 = Path().apply {
                moveTo(x(13f), y(29f))
                cubicTo(x(18f), y(29f), x(22f), y(18f), x(29f), y(18f))
                lineTo(x(34f), y(18f))
                moveTo(x(30f), y(14f))
                lineTo(x(35f), y(18f))
                lineTo(x(30f), y(22f))
            }
            drawPath(p2, Color.White, style = Stroke(width = 2.8f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        BoosterKey.BOMB -> {
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF581C87), Color(0xFF2E1065), Color(0xFF09090B)),
                    center = Offset(cx - 4f * s, cy - 5f * s),
                    radius = 22f * s
                ),
                radius = 17f * s,
                center = Offset(cx, cy)
            )
            drawCircle(Color.White, radius = 17f * s, center = Offset(cx, cy), style = Stroke(width = 2f * s))
            val dots = listOf(
                Triple(24f, 12f, Color(0xFFFB7185)),
                Triple(34f, 18f, Color(0xFFFACC15)),
                Triple(34f, 30f, Color(0xFF4ADE80)),
                Triple(24f, 36f, Color(0xFF38BDF8)),
                Triple(14f, 30f, Color(0xFFC084FC)),
                Triple(14f, 18f, Color(0xFFFB923C))
            )
            dots.forEach { (dx, dy, col) ->
                drawCircle(col, radius = 2.8f * s, center = Offset(x(dx), y(dy)))
            }
            drawCircle(Color.White, radius = 4.5f * s, center = Offset(cx, cy))
        }
    }
}

private fun DrawScope.drawCellTile(
    cell: Cell,
    cx: Float,
    cy: Float,
    cellPx: Float,
    scale: Float,
    isSelected: Boolean,
    isHint: Boolean,
    textPaint: Paint
) {
    val tileRadius = cellPx * 0.40f * scale
    if (isSelected) {
        drawRoundRect(
            brush = Brush.radialGradient(
                colors = listOf(Color(0x40FACC15), Color.Transparent),
                center = Offset(cx, cy),
                radius = cellPx * 0.50f
            ),
            topLeft = Offset(cx - cellPx * 0.45f, cy - cellPx * 0.45f),
            size = Size(cellPx * 0.90f, cellPx * 0.90f),
            cornerRadius = CornerRadius(cellPx * 0.2f, cellPx * 0.2f)
        )
        drawRoundRect(
            color = Color(0xFFFACC15),
            topLeft = Offset(cx - cellPx * 0.45f, cy - cellPx * 0.45f),
            size = Size(cellPx * 0.90f, cellPx * 0.90f),
            cornerRadius = CornerRadius(cellPx * 0.2f, cellPx * 0.2f),
            style = Stroke(width = 3.2f)
        )
    } else if (isHint) {
        drawRoundRect(
            color = Color(0xD938BDF8),
            topLeft = Offset(cx - cellPx * 0.44f, cy - cellPx * 0.44f),
            size = Size(cellPx * 0.88f, cellPx * 0.88f),
            cornerRadius = CornerRadius(cellPx * 0.2f, cellPx * 0.2f),
            style = Stroke(width = 3f)
        )
    }

    if (cell.isObstacle) {
        drawObstacleShape(cell.type, cell.hp, cx, cy, cellPx * 0.46f * scale)
        if (cell.hp > 1) {
            val bx = cx + cellPx * 0.26f
            val by = cy + cellPx * 0.27f
            drawRoundRect(
                color = Color(0xEB020617),
                topLeft = Offset(bx - cellPx * 0.14f, by - cellPx * 0.12f),
                size = Size(cellPx * 0.28f, cellPx * 0.24f),
                cornerRadius = CornerRadius(6f, 6f)
            )
            drawRoundRect(
                color = Color(0x66FFFFFF),
                topLeft = Offset(bx - cellPx * 0.14f, by - cellPx * 0.12f),
                size = Size(cellPx * 0.28f, cellPx * 0.24f),
                cornerRadius = CornerRadius(6f, 6f),
                style = Stroke(width = 1.5f)
            )
            textPaint.textSize = cellPx * 0.20f
            textPaint.color = android.graphics.Color.WHITE
            drawContext.canvas.nativeCanvas.drawText("${cell.hp}", bx, by + cellPx * 0.07f, textPaint)
        }
        return
    }

    if (cell.special != SpecialType.NONE && cell.special != SpecialType.WRAPPED_ARMED) {
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0x2EFFFFFF), Color.Transparent),
                center = Offset(cx, cy),
                radius = tileRadius * 1.15f
            ),
            radius = tileRadius * 1.15f,
            center = Offset(cx, cy)
        )
    }

    drawCandyShape(cell.type, cell.special, cx, cy, tileRadius)
}

fun DrawScope.drawCandyShape(type: Int, special: SpecialType, cx: Float, cy: Float, r: Float) {
    // Map normalized 0..64 SVG coordinates to canvas around (cx, cy) where radius r = ~25 SVG units
    val s = r / 25.5f
    fun x(v: Float) = cx + (v - 32f) * s
    fun y(v: Float) = cy + (v - 32f) * s

    if (special == SpecialType.BOMB) {
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0xFF581C87), Color(0xFF2E1065), Color(0xFF09090B)),
                center = Offset(x(24f), y(21f)),
                radius = 34f * s
            ),
            radius = 24f * s,
            center = Offset(cx, cy)
        )
        drawCircle(Color.White, radius = 24f * s, center = Offset(cx, cy), style = Stroke(width = 2.4f * s))
        rotate(-22f, pivot = Offset(x(25f), y(18f))) {
            drawOval(
                brush = Brush.verticalGradient(
                    listOf(Color.White.copy(alpha = 0.72f), Color.Transparent),
                    startY = y(13f),
                    endY = y(23f)
                ),
                topLeft = Offset(x(15f), y(13f)),
                size = Size(20f * s, 10f * s)
            )
        }
        val dots = listOf(
            Triple(32f, 14f, Color(0xFFFB7185)),
            Triple(47f, 23f, Color(0xFFFACC15)),
            Triple(47f, 41f, Color(0xFF4ADE80)),
            Triple(32f, 50f, Color(0xFF38BDF8)),
            Triple(17f, 41f, Color(0xFFC084FC)),
            Triple(17f, 23f, Color(0xFFFB923C))
        )
        dots.forEach { (dx, dy, col) ->
            drawCircle(col, radius = 4f * s, center = Offset(x(dx), y(dy)))
        }
        drawCircle(Color.White.copy(alpha = 0.92f), radius = 6f * s, center = Offset(cx, cy))
        return
    }

    if (special == SpecialType.WRAPPED_ARMED) {
        val pts = listOf(
            32f to 3f, 40f to 18f, 57f to 12f, 47f to 27f, 61f to 36f, 45f to 42f, 52f to 58f, 36f to 48f,
            27f to 61f, 23f to 45f, 6f to 49f, 17f to 35f, 4f to 25f, 20f to 21f, 15f to 6f, 28f to 16f
        )
        val star = Path().apply {
            pts.forEachIndexed { idx, (px, py) ->
                if (idx == 0) moveTo(x(px), y(py)) else lineTo(x(px), y(py))
            }
            close()
        }
        drawPath(star, Color(0xFFF97316))
        drawPath(star, Color(0xFFFEF08A), style = Stroke(width = 2.4f * s, join = StrokeJoin.Round))
        drawCircle(Color(0xFFFEF08A), radius = 13f * s, center = Offset(cx, cy))
        drawCircle(Color.White, radius = 6f * s, center = Offset(cx, cy))
        return
    }

    val pal = when (type) {
        0 -> CandyPalette(Color(0xFFFF6B8B), Color(0xFFF43F5E), Color(0xFF9F1239), Color(0xFFFECDD3), Color(0xFFFB7185))
        1 -> CandyPalette(Color(0xFFFEF08A), Color(0xFFFACC15), Color(0xFFCA8A04), Color(0xFFFEF9C3), Color(0xFFFACC15))
        2 -> CandyPalette(Color(0xFF86EFAC), Color(0xFF22C55E), Color(0xFF15803D), Color(0xFFDCFCE7), Color(0xFF4ADE80))
        3 -> CandyPalette(Color(0xFF7DD3FC), Color(0xFF0EA5E9), Color(0xFF1D4ED8), Color(0xFFE0F2FE), Color(0xFF38BDF8))
        4 -> CandyPalette(Color(0xFFE879F9), Color(0xFFA855F7), Color(0xFF6B21A8), Color(0xFFF3E8FF), Color(0xFFC084FC))
        else -> CandyPalette(Color(0xFFFED7AA), Color(0xFFFB923C), Color(0xFFC2410C), Color(0xFFFFEDD5), Color(0xFFFB923C))
    }
    val grad = Brush.linearGradient(
        colors = listOf(pal.light, pal.mid, pal.dark),
        start = Offset(x(10f), y(6f)),
        end = Offset(x(54f), y(58f))
    )

    if (special == SpecialType.FISH) {
        drawCircle(pal.mid.copy(alpha = 0.28f), radius = 25f * s, center = Offset(cx, cy))
        drawCircle(
            color = pal.stroke,
            radius = 25f * s,
            center = Offset(cx, cy),
            style = Stroke(
                width = 2f * s,
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(4f * s, 3f * s), 0f)
            )
        )
        rotate(-35f, pivot = Offset(cx, cy)) {
            val leftWing = Path().apply {
                moveTo(x(23f), y(36f))
                lineTo(x(14f), y(48f))
                lineTo(x(24f), y(45f))
                close()
            }
            val rightWing = Path().apply {
                moveTo(x(41f), y(36f))
                lineTo(x(50f), y(48f))
                lineTo(x(40f), y(45f))
                close()
            }
            drawPath(leftWing, pal.accent)
            drawPath(leftWing, Color.White, style = Stroke(width = 1.6f * s, join = StrokeJoin.Round))
            drawPath(rightWing, pal.accent)
            drawPath(rightWing, Color.White, style = Stroke(width = 1.6f * s, join = StrokeJoin.Round))

            val body = Path().apply {
                moveTo(x(32f), y(9f))
                cubicTo(x(42f), y(20f), x(44f), y(35f), x(40f), y(48f))
                lineTo(x(24f), y(48f))
                cubicTo(x(20f), y(35f), x(22f), y(20f), x(32f), y(9f))
                close()
            }
            drawPath(body, grad)
            drawPath(body, Color.White, style = Stroke(width = 2.2f * s, join = StrokeJoin.Round))
            drawCircle(Color.White.copy(alpha = 0.9f), radius = 5f * s, center = Offset(x(32f), y(27f)))
            val flame = Path().apply {
                moveTo(x(27f), y(49f))
                lineTo(x(32f), y(58f))
                lineTo(x(37f), y(49f))
                close()
            }
            drawPath(flame, Color(0xFFFDE047))
        }
        return
    }

    when (type) {
        0 -> { // Heart
            val heart = Path().apply {
                moveTo(x(32f), y(56f))
                cubicTo(x(18f), y(46f), x(8f), y(36f), x(8f), y(23f))
                cubicTo(x(8f), y(14f), x(15f), y(8f), x(23f), y(8f))
                cubicTo(x(28f), y(8f), x(30.5f), y(11f), x(32f), y(14f))
                cubicTo(x(33.5f), y(11f), x(36f), y(8f), x(41f), y(8f))
                cubicTo(x(49f), y(8f), x(56f), y(14f), x(56f), y(23f))
                cubicTo(x(56f), y(36f), x(46f), y(46f), x(32f), y(56f))
                close()
            }
            drawPath(heart, grad)
            drawPath(heart, pal.stroke, style = Stroke(width = 2.2f * s, join = StrokeJoin.Round))
            val shine = Path().apply {
                moveTo(x(16f), y(20f))
                cubicTo(x(16f), y(14f), x(21f), y(12f), x(26f), y(14f))
                cubicTo(x(23f), y(16f), x(20f), y(20f), x(18f), y(26f))
                cubicTo(x(16.5f), y(24f), x(16f), y(22f), x(16f), y(20f))
                close()
            }
            drawPath(shine, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.82f), Color.Transparent), y(12f), y(26f)))
        }
        1 -> { // Hexagon
            val pts = listOf(32f to 6f, 54f to 19f, 54f to 45f, 32f to 58f, 10f to 45f, 10f to 19f)
            val hex = Path().apply {
                pts.forEachIndexed { i, (px, py) -> if (i == 0) moveTo(x(px), y(py)) else lineTo(x(px), y(py)) }
                close()
            }
            drawPath(hex, grad)
            drawPath(hex, pal.stroke, style = Stroke(width = 2.2f * s, join = StrokeJoin.Round))

            val innerPts = listOf(32f to 12f, 48f to 22f, 48f to 42f, 32f to 52f, 16f to 42f, 16f to 22f)
            val innerHex = Path().apply {
                innerPts.forEachIndexed { i, (px, py) -> if (i == 0) moveTo(x(px), y(py)) else lineTo(x(px), y(py)) }
                close()
            }
            drawPath(innerHex, Color.White.copy(alpha = 0.35f), style = Stroke(width = 1.5f * s))

            val shine = Path().apply {
                moveTo(x(32f), y(6f))
                lineTo(x(54f), y(19f))
                lineTo(x(42f), y(24f))
                lineTo(x(22f), y(24f))
                lineTo(x(10f), y(19f))
                close()
            }
            drawPath(shine, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.82f), Color.Transparent), y(6f), y(24f)))
        }
        2 -> { // Emerald Cushion
            drawRoundRect(
                brush = grad,
                topLeft = Offset(x(9f), y(9f)),
                size = Size(46f * s, 46f * s),
                cornerRadius = CornerRadius(14f * s, 14f * s)
            )
            drawRoundRect(
                color = pal.stroke,
                topLeft = Offset(x(9f), y(9f)),
                size = Size(46f * s, 46f * s),
                cornerRadius = CornerRadius(14f * s, 14f * s),
                style = Stroke(width = 2.2f * s)
            )
            drawRoundRect(
                color = Color.White.copy(alpha = 0.38f),
                topLeft = Offset(x(16f), y(16f)),
                size = Size(32f * s, 32f * s),
                cornerRadius = CornerRadius(9f * s, 9f * s),
                style = Stroke(width = 1.6f * s)
            )
            val shine = Path().apply {
                moveTo(x(15f), y(15f))
                quadraticBezierTo(x(32f), y(11f), x(49f), y(15f))
                lineTo(x(45f), y(25f))
                quadraticBezierTo(x(32f), y(21f), x(19f), y(25f))
                close()
            }
            drawPath(shine, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.82f), Color.Transparent), y(12f), y(25f)))
        }
        3 -> { // Sapphire Orb
            drawCircle(grad, radius = 23f * s, center = Offset(cx, cy))
            drawCircle(pal.stroke, radius = 23f * s, center = Offset(cx, cy), style = Stroke(width = 2.2f * s))
            rotate(-24f, pivot = Offset(x(26f), y(20f))) {
                drawOval(
                    brush = Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.82f), Color.Transparent), y(14f), y(26f)),
                    topLeft = Offset(x(15f), y(14f)),
                    size = Size(22f * s, 12f * s)
                )
            }
            drawCircle(Color.White.copy(alpha = 0.35f), radius = 3.5f * s, center = Offset(x(43f), y(43f)))
        }
        4 -> { // Amethyst Diamond
            val dia = Path().apply {
                moveTo(x(32f), y(5f))
                lineTo(x(56f), y(26f))
                lineTo(x(45f), y(56f))
                lineTo(x(19f), y(56f))
                lineTo(x(8f), y(26f))
                close()
            }
            drawPath(dia, grad)
            drawPath(dia, pal.stroke, style = Stroke(width = 2.2f * s, join = StrokeJoin.Round))
            val facet = Path().apply {
                moveTo(x(32f), y(5f))
                lineTo(x(44f), y(26f))
                lineTo(x(32f), y(42f))
                lineTo(x(20f), y(26f))
                close()
            }
            drawPath(facet, Color.White.copy(alpha = 0.20f))
            val rightShine = Path().apply {
                moveTo(x(32f), y(5f))
                lineTo(x(56f), y(26f))
                lineTo(x(44f), y(26f))
                close()
            }
            drawPath(rightShine, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.82f), Color.Transparent), y(5f), y(26f)))
            val leftShine = Path().apply {
                moveTo(x(32f), y(5f))
                lineTo(x(8f), y(26f))
                lineTo(x(20f), y(26f))
                close()
            }
            drawPath(leftShine, Color.White.copy(alpha = 0.36f))
        }
        else -> { // Tangerine Star
            val pts = listOf(
                32f to 6f, 39f to 20f, 55f to 22f, 43f to 33f, 46f to 49f,
                32f to 41f, 18f to 49f, 21f to 33f, 9f to 22f, 25f to 20f
            )
            val star = Path().apply {
                pts.forEachIndexed { i, (px, py) -> if (i == 0) moveTo(x(px), y(py)) else lineTo(x(px), y(py)) }
                close()
            }
            drawPath(star, grad)
            drawPath(star, pal.stroke, style = Stroke(width = 2.6f * s, join = StrokeJoin.Round))
            drawCircle(Color.White.copy(alpha = 0.22f), radius = 9f * s, center = Offset(x(32f), y(29f)))
            val shine = Path().apply {
                moveTo(x(24f), y(21f))
                lineTo(x(32f), y(10f))
                lineTo(x(40f), y(21f))
                close()
            }
            drawPath(shine, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.82f), Color.Transparent), y(10f), y(21f)))
        }
    }

    // Special Overlays matching game.js
    when (special) {
        SpecialType.STRIPED_H -> {
            drawRoundRect(Color.White.copy(alpha = 0.84f), Offset(x(10f), y(19f)), Size(44f * s, 5f * s), CornerRadius(2.5f * s, 2.5f * s))
            drawRoundRect(Color.White.copy(alpha = 0.90f), Offset(x(8f), y(29.5f)), Size(48f * s, 5f * s), CornerRadius(2.5f * s, 2.5f * s))
            drawRoundRect(Color.White.copy(alpha = 0.84f), Offset(x(10f), y(40f)), Size(44f * s, 5f * s), CornerRadius(2.5f * s, 2.5f * s))
            val leftArr = Path().apply { moveTo(x(6f), y(32f)); lineTo(x(13f), y(26f)); lineTo(x(13f), y(38f)); close() }
            val rightArr = Path().apply { moveTo(x(58f), y(32f)); lineTo(x(51f), y(26f)); lineTo(x(51f), y(38f)); close() }
            drawPath(leftArr, Color(0xFF38BDF8))
            drawPath(leftArr, Color.White, style = Stroke(width = 1f * s))
            drawPath(rightArr, Color(0xFF38BDF8))
            drawPath(rightArr, Color.White, style = Stroke(width = 1f * s))
        }
        SpecialType.STRIPED_V -> {
            drawRoundRect(Color.White.copy(alpha = 0.84f), Offset(x(19f), y(10f)), Size(5f * s, 44f * s), CornerRadius(2.5f * s, 2.5f * s))
            drawRoundRect(Color.White.copy(alpha = 0.90f), Offset(x(29.5f), y(8f)), Size(5f * s, 48f * s), CornerRadius(2.5f * s, 2.5f * s))
            drawRoundRect(Color.White.copy(alpha = 0.84f), Offset(x(40f), y(10f)), Size(5f * s, 44f * s), CornerRadius(2.5f * s, 2.5f * s))
            val topArr = Path().apply { moveTo(x(32f), y(6f)); lineTo(x(26f), y(13f)); lineTo(x(38f), y(13f)); close() }
            val botArr = Path().apply { moveTo(x(32f), y(58f)); lineTo(x(26f), y(51f)); lineTo(x(38f), y(51f)); close() }
            drawPath(topArr, Color(0xFFFB7185))
            drawPath(topArr, Color.White, style = Stroke(width = 1f * s))
            drawPath(botArr, Color(0xFFFB7185))
            drawPath(botArr, Color.White, style = Stroke(width = 1f * s))
        }
        SpecialType.WRAPPED -> {
            drawRoundRect(
                brush = Brush.linearGradient(
                    listOf(Color(0x52FEF08A), Color(0x28F59E0B), Color(0x52FFFFFF)),
                    Offset(x(6f), y(6f)),
                    Offset(x(58f), y(58f))
                ),
                topLeft = Offset(x(6f), y(6f)),
                size = Size(52f * s, 52f * s),
                cornerRadius = CornerRadius(14f * s, 14f * s)
            )
            drawRoundRect(
                color = Color(0xFFFDE047),
                topLeft = Offset(x(6f), y(6f)),
                size = Size(52f * s, 52f * s),
                cornerRadius = CornerRadius(14f * s, 14f * s),
                style = Stroke(width = 2.6f * s)
            )
            drawLine(Color.White, Offset(x(8f), y(16f)), Offset(x(16f), y(8f)), strokeWidth = 2.6f * s, cap = StrokeCap.Round)
            drawLine(Color.White, Offset(x(48f), y(8f)), Offset(x(56f), y(16f)), strokeWidth = 2.6f * s, cap = StrokeCap.Round)
            drawLine(Color.White, Offset(x(8f), y(48f)), Offset(x(16f), y(56f)), strokeWidth = 2.6f * s, cap = StrokeCap.Round)
            drawLine(Color.White, Offset(x(48f), y(56f)), Offset(x(56f), y(48f)), strokeWidth = 2.6f * s, cap = StrokeCap.Round)
            drawCircle(Color.White, radius = 2.5f * s, center = Offset(x(14f), y(14f)))
            drawCircle(Color.White, radius = 2.5f * s, center = Offset(x(50f), y(50f)))
        }
        else -> Unit
    }
}

fun DrawScope.drawObstacleShape(type: Int, hp: Int, cx: Float, cy: Float, r: Float) {
    val s = r / 30f
    fun x(v: Float) = cx + (v - 32f) * s
    fun y(v: Float) = cy + (v - 32f) * s

    when (type) {
        -2 -> { // Es / Es Kristal
            drawRoundRect(
                brush = Brush.linearGradient(
                    listOf(Color(0xFFE0F2FE), Color(0xFF7DD3FC), Color(0xFF0284C7)),
                    Offset(x(2f), y(2f)),
                    Offset(x(62f), y(62f))
                ),
                topLeft = Offset(x(2f), y(2f)),
                size = Size(60f * s, 60f * s),
                cornerRadius = CornerRadius(9f * s, 9f * s),
                alpha = if (hp >= 2) 0.96f else 0.82f
            )
            drawRoundRect(
                color = Color(0xFF7DD3FC),
                topLeft = Offset(x(2f), y(2f)),
                size = Size(60f * s, 60f * s),
                cornerRadius = CornerRadius(9f * s, 9f * s),
                style = Stroke(width = 2.2f * s)
            )
            // Frosted snow-cap wave
            val snowCap = Path().apply {
                moveTo(x(3f), y(16f))
                quadraticBezierTo(x(13f), y(23f), x(22f), y(15f))
                quadraticBezierTo(x(32f), y(22f), x(42f), y(14f))
                quadraticBezierTo(x(52f), y(21f), x(61f), y(15f))
                lineTo(x(61f), y(6f))
                quadraticBezierTo(x(61f), y(3f), x(58f), y(3f))
                lineTo(x(6f), y(3f))
                quadraticBezierTo(x(3f), y(3f), x(3f), y(6f))
                close()
            }
            drawPath(snowCap, Color(0xFFF0F9FF).copy(alpha = 0.92f))
            // Snowflake cross + center orb
            drawLine(Color.White.copy(alpha = 0.9f), Offset(x(32f), y(22f)), Offset(x(32f), y(50f)), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
            drawLine(Color.White.copy(alpha = 0.9f), Offset(x(20f), y(29f)), Offset(x(44f), y(43f)), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
            drawLine(Color.White.copy(alpha = 0.9f), Offset(x(44f), y(29f)), Offset(x(20f), y(43f)), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
            drawCircle(Color(0xFFBAE6FD), radius = 4.5f * s, center = Offset(x(32f), y(36f)))
            drawCircle(Color.White, radius = 4.5f * s, center = Offset(x(32f), y(36f)), style = Stroke(width = 1.8f * s))

            if (hp >= 2) {
                drawRoundRect(
                    color = Color(0xFFE0F2FE),
                    topLeft = Offset(x(2f), y(2f)),
                    size = Size(60f * s, 60f * s),
                    cornerRadius = CornerRadius(9f * s, 9f * s),
                    style = Stroke(width = 3.2f * s)
                )
                drawLine(Color(0xFFBAE6FD), Offset(x(2f), y(2f)), Offset(x(14f), y(14f)), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
                drawLine(Color(0xFFBAE6FD), Offset(x(62f), y(2f)), Offset(x(50f), y(14f)), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
                drawLine(Color(0xFFBAE6FD), Offset(x(2f), y(62f)), Offset(x(14f), y(50f)), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
                drawLine(Color(0xFFBAE6FD), Offset(x(62f), y(62f)), Offset(x(50f), y(50f)), strokeWidth = 2.4f * s, cap = StrokeCap.Round)
            } else if (hp == 1) {
                val crk1 = Path().apply {
                    moveTo(x(10f), y(18f)); lineTo(x(24f), y(31f)); lineTo(x(18f), y(45f)); lineTo(x(30f), y(58f))
                }
                val crk2 = Path().apply {
                    moveTo(x(52f), y(20f)); lineTo(x(38f), y(35f)); lineTo(x(49f), y(52f))
                }
                drawPath(crk1, Color.White, style = Stroke(width = 2.6f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
                drawPath(crk2, Color.White, style = Stroke(width = 2.6f * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
        -3 -> { // Madu / Sarang Madu
            drawRoundRect(
                brush = Brush.linearGradient(
                    listOf(Color(0xFFFEF08A), Color(0xFFFBBF24), Color(0xFFB45309)),
                    Offset(x(2f), y(2f)),
                    Offset(x(62f), y(62f))
                ),
                topLeft = Offset(x(2f), y(2f)),
                size = Size(60f * s, 60f * s),
                cornerRadius = CornerRadius(9f * s, 9f * s),
                alpha = if (hp >= 2) 0.96f else 0.86f
            )
            drawRoundRect(
                color = Color(0xFFFBBF24),
                topLeft = Offset(x(2f), y(2f)),
                size = Size(60f * s, 60f * s),
                cornerRadius = CornerRadius(9f * s, 9f * s),
                style = Stroke(width = 2.2f * s)
            )
            val combs = listOf(
                listOf(22f to 26f, 29f to 30f, 29f to 38f, 22f to 42f, 15f to 38f, 15f to 30f),
                listOf(42f to 26f, 49f to 30f, 49f to 38f, 42f to 42f, 35f to 38f, 35f to 30f),
                listOf(32f to 39f, 39f to 43f, 39f to 51f, 32f to 55f, 25f to 51f, 25f to 43f)
            )
            combs.forEach { pts ->
                val p = Path().apply {
                    pts.forEachIndexed { idx, (px, py) -> if (idx == 0) moveTo(x(px), y(py)) else lineTo(x(px), y(py)) }
                    close()
                }
                drawPath(p, Color(0x4778350F))
                drawPath(p, Color(0xFFFEF08A), style = Stroke(width = 1.6f * s, join = StrokeJoin.Round))
            }
            val drip = Path().apply {
                moveTo(x(3f), y(16f))
                cubicTo(x(8f), y(28f), x(15f), y(28f), x(19f), y(18f))
                cubicTo(x(23f), y(11f), x(27f), y(29f), x(33f), y(29f))
                cubicTo(x(39f), y(29f), x(42f), y(13f), x(47f), y(21f))
                cubicTo(x(51f), y(28f), x(57f), y(25f), x(61f), y(16f))
                lineTo(x(61f), y(6f))
                quadraticBezierTo(x(61f), y(3f), x(58f), y(3f))
                lineTo(x(6f), y(3f))
                quadraticBezierTo(x(3f), y(3f), x(3f), y(6f))
                close()
            }
            drawPath(drip, Color(0xFFFEF08A).copy(alpha = 0.94f))
            drawCircle(Color.White.copy(alpha = 0.7f), radius = 2.2f * s, center = Offset(x(15f), y(12f)))
            drawCircle(Color.White.copy(alpha = 0.6f), radius = 2.5f * s, center = Offset(x(38f), y(11f)))
            if (hp >= 2) {
                drawRoundRect(
                    color = Color(0xFF78350F),
                    topLeft = Offset(x(2f), y(2f)),
                    size = Size(60f * s, 60f * s),
                    cornerRadius = CornerRadius(9f * s, 9f * s),
                    style = Stroke(width = 3.2f * s)
                )
                drawRoundRect(
                    color = Color(0xFFFEF08A),
                    topLeft = Offset(x(4.5f), y(4.5f)),
                    size = Size(55f * s, 55f * s),
                    cornerRadius = CornerRadius(7f * s, 7f * s),
                    style = Stroke(width = 1.6f * s)
                )
            }
        }
        -4 -> { // Peti Kayu
            drawRoundRect(
                brush = Brush.linearGradient(
                    listOf(Color(0xFFD97706), Color(0xFF92400E), Color(0xFF451A03)),
                    Offset(x(2f), y(2f)),
                    Offset(x(62f), y(62f))
                ),
                topLeft = Offset(x(2f), y(2f)),
                size = Size(60f * s, 60f * s),
                cornerRadius = CornerRadius(6f * s, 6f * s)
            )
            drawRoundRect(
                color = Color(0xFF451A03),
                topLeft = Offset(x(2f), y(2f)),
                size = Size(60f * s, 60f * s),
                cornerRadius = CornerRadius(6f * s, 6f * s),
                style = Stroke(width = 2.4f * s)
            )
            drawLine(Color(0xFF451A03), Offset(x(4f), y(22f)), Offset(x(60f), y(22f)), strokeWidth = 2f * s)
            drawLine(Color(0xFF451A03), Offset(x(4f), y(42f)), Offset(x(60f), y(42f)), strokeWidth = 2f * s)
            drawRoundRect(
                color = Color(0xFF78350F),
                topLeft = Offset(x(9f), y(9f)),
                size = Size(46f * s, 46f * s),
                cornerRadius = CornerRadius(3f * s, 3f * s),
                style = Stroke(width = 4.5f * s)
            )
            drawLine(Color(0xFF92400E), Offset(x(11f), y(11f)), Offset(x(53f), y(53f)), strokeWidth = 6.5f * s, cap = StrokeCap.Round)
            drawLine(Color(0xFFB45309), Offset(x(53f), y(11f)), Offset(x(11f), y(53f)), strokeWidth = 5.5f * s, cap = StrokeCap.Round)
            val corners = listOf(2f to 2f, 51f to 2f, 2f to 51f, 51f to 51f)
            corners.forEach { (bx, by) ->
                drawRoundRect(Color(0xFF475569), Offset(x(bx), y(by)), Size(11f * s, 11f * s), CornerRadius(2f * s, 2f * s))
                drawRoundRect(Color(0xFFCBD5E1), Offset(x(bx), y(by)), Size(11f * s, 11f * s), CornerRadius(2f * s, 2f * s), style = Stroke(width = 1.2f * s))
                drawCircle(Color(0xFFE2E8F0), radius = 1.6f * s, center = Offset(x(bx + 5.5f), y(by + 5.5f)))
            }
            if (hp == 1) {
                val crk = Path().apply { moveTo(x(12f), y(16f)); lineTo(x(33f), y(32f)); lineTo(x(22f), y(46f)); lineTo(x(52f), y(54f)) }
                drawPath(crk, Color(0xFFFEF3C7), style = Stroke(width = 2.8f * s, cap = StrokeCap.Round))
            }
        }
        else -> { // -5 Batu Obsidian
            val outerPts = listOf(8f to 2f, 56f to 2f, 62f to 8f, 62f to 56f, 56f to 62f, 8f to 62f, 2f to 56f, 2f to 8f)
            val outer = Path().apply {
                outerPts.forEachIndexed { idx, (px, py) -> if (idx == 0) moveTo(x(px), y(py)) else lineTo(x(px), y(py)) }
                close()
            }
            drawPath(
                outer,
                Brush.linearGradient(listOf(Color(0xFF94A3B8), Color(0xFF475569), Color(0xFF1E293B)), Offset(x(2f), y(2f)), Offset(x(62f), y(62f)))
            )
            drawPath(outer, Color(0xFF334155), style = Stroke(width = 2.6f * s, join = StrokeJoin.Round))

            val innerPts = listOf(14f to 10f, 50f to 10f, 54f to 16f, 54f to 48f, 50f to 54f, 14f to 54f, 10f to 48f, 10f to 16f)
            val inner = Path().apply {
                innerPts.forEachIndexed { idx, (px, py) -> if (idx == 0) moveTo(x(px), y(py)) else lineTo(x(px), y(py)) }
                close()
            }
            drawPath(inner, Color(0xFF1E293B).copy(alpha = 0.55f))
            drawPath(inner, Color(0xFF64748B), style = Stroke(width = 1.6f * s))

            drawRect(Color(0xFF334155).copy(alpha = 0.85f), Offset(x(2f), y(27f)), Size(60f * s, 10f * s))
            drawRect(Color(0xFF94A3B8), Offset(x(2f), y(27f)), Size(60f * s, 10f * s), style = Stroke(width = 1.2f * s))
            drawCircle(Color(0xFFCBD5E1), radius = 2.2f * s, center = Offset(x(9f), y(32f)))
            drawCircle(Color(0xFFCBD5E1), radius = 2.2f * s, center = Offset(x(55f), y(32f)))

            if (hp <= 2) {
                val f1 = Path().apply { moveTo(x(12f), y(12f)); lineTo(x(31f), y(30f)); lineTo(x(20f), y(48f)) }
                val f2 = Path().apply { moveTo(x(50f), y(14f)); lineTo(x(31f), y(30f)); lineTo(x(52f), y(50f)) }
                val w = (if (hp == 1) 3f else 2f) * s
                drawPath(f1, Color(0xFFF59E0B), style = Stroke(width = w, cap = StrokeCap.Round))
                drawPath(f2, Color(0xFFF59E0B), style = Stroke(width = w, cap = StrokeCap.Round))
            }
            if (hp == 1) {
                val ex = Path().apply { moveTo(x(8f), y(34f)); lineTo(x(31f), y(30f)); lineTo(x(34f), y(58f)) }
                drawPath(ex, Color(0xFFFEF08A), style = Stroke(width = 2.6f * s, cap = StrokeCap.Round))
            }
        }
    }
}

private data class CandyPalette(
    val light: Color,
    val mid: Color,
    val dark: Color,
    val stroke: Color,
    val accent: Color
)
