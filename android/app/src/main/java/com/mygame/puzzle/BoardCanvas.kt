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
    val shakeAnim = remember { Animatable(0f) }

    LaunchedEffect(vm.motionEpoch) {
        if (vm.motionEpoch > 0L) {
            motionProgress.snapTo(0f)
            motionProgress.animateTo(
                targetValue = 1f,
                animationSpec = tween(
                    durationMillis = vm.motionDurationMs.toInt().coerceIn(120, 420),
                    easing = FastOutSlowInEasing
                )
            )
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
        while (vm.fxList.isNotEmpty()) {
            withFrameNanos { now ->
                fxClockNanos = now
                vm.pruneExpiredFx(now)
            }
        }
    }

    val infinite = rememberInfiniteTransition(label = "pulse")
    val selectedPulse by infinite.animateFloat(
        initialValue = 1.05f,
        targetValue = 1.15f,
        animationSpec = infiniteRepeatable(tween(420), RepeatMode.Reverse),
        label = "sel"
    )
    val hintPulse by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(750), RepeatMode.Reverse),
        label = "hint"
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

    val borderColor = if (vm.activeBooster != null) Color(0xFFFACC15) else Color(0x26FFFFFF)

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
            .padding(6.dp)
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(12.dp))
                .pointerInput(vm.activeBooster, vm.isAnimating, vm.moves) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        val cellPx = size.width / GameConstants.BOARD_SIZE.toFloat()
                        if (cellPx <= 0f) return@awaitEachGesture
                        val startCol = (down.position.x / cellPx).toInt().coerceIn(0, GameConstants.BOARD_SIZE - 1)
                        val startRow = (down.position.y / cellPx).toInt().coerceIn(0, GameConstants.BOARD_SIZE - 1)

                        if (vm.activeBooster != null) {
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

                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            if (!change.pressed) {
                                dragOrigin = null
                                dragDx = 0f
                                dragDy = 0f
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
                                if (abs(dx) >= abs(dy)) {
                                    vm.onBoardSwipe(startRow, startCol, 0, if (dx > 0f) 1 else -1)
                                } else {
                                    vm.onBoardSwipe(startRow, startCol, if (dy > 0f) 1 else -1, 0)
                                }
                                change.consume()
                                break
                            }
                            change.consume()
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
                // 1. Sockets & Holes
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

                val t = motionProgress.value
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

                        if (partnerPos != null && partnerPos.r == r && partnerPos.c == c) {
                            val shift = -dragClampedPx * 0.55f
                            if (dragHoriz) extraOx = shift else extraOy = shift
                            scaleFactor = 0.95f
                        }

                        if (cell.destroying) {
                            scaleFactor *= 0.78f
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

                // Draw dragged tile on top
                deferredDragged?.let { (r, c, cell) ->
                    val ox = if (dragHoriz) dragClampedPx else 0f
                    val oy = if (!dragHoriz) dragClampedPx else 0f
                    drawCellTile(
                        cell = cell,
                        cx = (c + 0.5f) * cellPx + ox,
                        cy = (r + 0.5f) * cellPx + oy,
                        cellPx = cellPx,
                        scale = 1.09f,
                        isSelected = true,
                        isHint = false,
                        textPaint = textPaint
                    )
                }

                // 3. Draw FX overlay on same hardware canvas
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
                        is FxConfettiPiece -> Unit
                    }
                }
            }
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
            color = Color(0x38FACC15),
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
            color = Color(0xCC38BDF8),
            topLeft = Offset(cx - cellPx * 0.44f, cy - cellPx * 0.44f),
            size = Size(cellPx * 0.88f, cellPx * 0.88f),
            cornerRadius = CornerRadius(cellPx * 0.2f, cellPx * 0.2f),
            style = Stroke(width = 3f)
        )
    }

    if (cell.isObstacle) {
        drawObstacleShape(cell.type, cell.hp, cx, cy, cellPx * 0.45f * scale)
        if (cell.hp > 1) {
            val bx = cx + cellPx * 0.25f
            val by = cy + cellPx * 0.26f
            drawRoundRect(
                color = Color(0xE6020617),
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
                colors = listOf(Color(0x36FFFFFF), Color.Transparent),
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
    if (special == SpecialType.BOMB) {
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0xFF581C87), Color(0xFF2E1065), Color(0xFF09090B)),
                center = Offset(cx - r * 0.2f, cy - r * 0.25f),
                radius = r * 1.4f
            ),
            radius = r,
            center = Offset(cx, cy)
        )
        drawCircle(Color.White, radius = r, center = Offset(cx, cy), style = Stroke(width = r * 0.09f))
        val dots = listOf(
            Color(0xFFFB7185), Color(0xFFFACC15), Color(0xFF4ADE80),
            Color(0xFF38BDF8), Color(0xFFC084FC), Color(0xFFFB923C)
        )
        dots.forEachIndexed { idx, col ->
            val ang = (idx * 60f - 90f) * Math.PI.toFloat() / 180f
            drawCircle(
                color = col,
                radius = r * 0.16f,
                center = Offset(cx + cos(ang) * r * 0.6f, cy + sin(ang) * r * 0.6f)
            )
        }
        drawCircle(Color.White, radius = r * 0.22f, center = Offset(cx, cy))
        return
    }

    if (special == SpecialType.WRAPPED_ARMED) {
        val star = Path()
        for (i in 0 until 16) {
            val rad = if (i % 2 == 0) r * 1.05f else r * 0.56f
            val a = i * (Math.PI.toFloat() / 8f)
            val px = cx + cos(a) * rad
            val py = cy + sin(a) * rad
            if (i == 0) star.moveTo(px, py) else star.lineTo(px, py)
        }
        star.close()
        drawPath(star, Color(0xFFF97316))
        drawPath(star, Color(0xFFFEF08A), style = Stroke(width = r * 0.08f, join = StrokeJoin.Round))
        drawCircle(Color(0xFFFEF08A), radius = r * 0.45f, center = Offset(cx, cy))
        drawCircle(Color.White, radius = r * 0.22f, center = Offset(cx, cy))
        return
    }

    val (cLight, cMid, cDark, cStroke) = when (type) {
        0 -> CandyPalette(Color(0xFFFF6B8B), Color(0xFFF43F5E), Color(0xFF9F1239), Color(0xFFFECDD3))
        1 -> CandyPalette(Color(0xFFFEF08A), Color(0xFFFACC15), Color(0xFFCA8A04), Color(0xFFFEF9C3))
        2 -> CandyPalette(Color(0xFF86EFAC), Color(0xFF22C55E), Color(0xFF15803D), Color(0xFFDCFCE7))
        3 -> CandyPalette(Color(0xFF7DD3FC), Color(0xFF0EA5E9), Color(0xFF1D4ED8), Color(0xFFE0F2FE))
        4 -> CandyPalette(Color(0xFFE879F9), Color(0xFFA855F7), Color(0xFF6B21A8), Color(0xFFF3E8FF))
        else -> CandyPalette(Color(0xFFFED7AA), Color(0xFFFB923C), Color(0xFFC2410C), Color(0xFFFFEDD5))
    }
    val grad = Brush.linearGradient(
        colors = listOf(cLight, cMid, cDark),
        start = Offset(cx - r * 0.7f, cy - r * 0.8f),
        end = Offset(cx + r * 0.7f, cy + r * 0.8f)
    )

    if (special == SpecialType.FISH) {
        drawCircle(cMid.copy(alpha = 0.28f), radius = r, center = Offset(cx, cy))
        drawCircle(cStroke, radius = r, center = Offset(cx, cy), style = Stroke(width = r * 0.08f))
        rotate(-35f, pivot = Offset(cx, cy)) {
            val rocket = Path().apply {
                moveTo(cx, cy - r * 0.86f)
                cubicTo(cx + r * 0.4f, cy - r * 0.35f, cx + r * 0.45f, cy + r * 0.2f, cx + r * 0.3f, cy + r * 0.62f)
                lineTo(cx - r * 0.3f, cy + r * 0.62f)
                cubicTo(cx - r * 0.45f, cy + r * 0.2f, cx - r * 0.4f, cy - r * 0.35f, cx, cy - r * 0.86f)
                close()
            }
            drawPath(rocket, grad)
            drawPath(rocket, Color.White, style = Stroke(width = r * 0.08f, join = StrokeJoin.Round))
            drawCircle(Color.White.copy(alpha = 0.9f), radius = r * 0.19f, center = Offset(cx, cy - r * 0.15f))
            val flame = Path().apply {
                moveTo(cx - r * 0.18f, cy + r * 0.66f)
                lineTo(cx, cy + r * 0.95f)
                lineTo(cx + r * 0.18f, cy + r * 0.66f)
                close()
            }
            drawPath(flame, Color(0xFFFDE047))
        }
        return
    }

    when (type) {
        0 -> { // Heart
            val heart = Path().apply {
                moveTo(cx, cy + r * 0.92f)
                cubicTo(cx - r * 0.6f, cy + r * 0.5f, cx - r * 1.0f, cy + r * 0.05f, cx - r * 1.0f, cy - r * 0.35f)
                cubicTo(cx - r * 1.0f, cy - r * 0.72f, cx - r * 0.65f, cy - r * 0.95f, cx - r * 0.32f, cy - r * 0.95f)
                cubicTo(cx - r * 0.12f, cy - r * 0.95f, cx - r * 0.03f, cy - r * 0.78f, cx, cy - r * 0.62f)
                cubicTo(cx + r * 0.03f, cy - r * 0.78f, cx + r * 0.12f, cy - r * 0.95f, cx + r * 0.32f, cy - r * 0.95f)
                cubicTo(cx + r * 0.65f, cy - r * 0.95f, cx + r * 1.0f, cy - r * 0.72f, cx + r * 1.0f, cy - r * 0.35f)
                cubicTo(cx + r * 1.0f, cy + r * 0.05f, cx + r * 0.6f, cy + r * 0.5f, cx, cy + r * 0.92f)
                close()
            }
            drawPath(heart, grad)
            drawPath(heart, cStroke, style = Stroke(width = r * 0.09f, join = StrokeJoin.Round))
            drawCircle(Color.White.copy(alpha = 0.45f), radius = r * 0.18f, center = Offset(cx - r * 0.42f, cy - r * 0.42f))
        }
        1 -> { // Hexagon
            val hex = Path()
            for (i in 0 until 6) {
                val a = (i * 60f - 90f) * Math.PI.toFloat() / 180f
                val px = cx + cos(a) * r * 0.95f
                val py = cy + sin(a) * r * 0.95f
                if (i == 0) hex.moveTo(px, py) else hex.lineTo(px, py)
            }
            hex.close()
            drawPath(hex, grad)
            drawPath(hex, cStroke, style = Stroke(width = r * 0.09f, join = StrokeJoin.Round))
        }
        2 -> { // Emerald Cushion
            val sz = r * 1.74f
            drawRoundRect(
                brush = grad,
                topLeft = Offset(cx - sz * 0.5f, cy - sz * 0.5f),
                size = Size(sz, sz),
                cornerRadius = CornerRadius(r * 0.48f, r * 0.48f)
            )
            drawRoundRect(
                color = cStroke,
                topLeft = Offset(cx - sz * 0.5f, cy - sz * 0.5f),
                size = Size(sz, sz),
                cornerRadius = CornerRadius(r * 0.48f, r * 0.48f),
                style = Stroke(width = r * 0.09f)
            )
            val inSz = sz * 0.68f
            drawRoundRect(
                color = Color.White.copy(alpha = 0.35f),
                topLeft = Offset(cx - inSz * 0.5f, cy - inSz * 0.5f),
                size = Size(inSz, inSz),
                cornerRadius = CornerRadius(r * 0.28f, r * 0.28f),
                style = Stroke(width = r * 0.06f)
            )
        }
        3 -> { // Sapphire Orb
            drawCircle(grad, radius = r * 0.92f, center = Offset(cx, cy))
            drawCircle(cStroke, radius = r * 0.92f, center = Offset(cx, cy), style = Stroke(width = r * 0.09f))
            drawCircle(Color.White.copy(alpha = 0.52f), radius = r * 0.24f, center = Offset(cx - r * 0.28f, cy - r * 0.32f))
        }
        4 -> { // Amethyst Diamond
            val dia = Path().apply {
                moveTo(cx, cy - r * 0.95f)
                lineTo(cx + r * 0.92f, cy - r * 0.16f)
                lineTo(cx + r * 0.50f, cy + r * 0.92f)
                lineTo(cx - r * 0.50f, cy + r * 0.92f)
                lineTo(cx - r * 0.92f, cy - r * 0.16f)
                close()
            }
            drawPath(dia, grad)
            drawPath(dia, cStroke, style = Stroke(width = r * 0.09f, join = StrokeJoin.Round))
            val facet = Path().apply {
                moveTo(cx, cy - r * 0.95f)
                lineTo(cx + r * 0.42f, cy - r * 0.16f)
                lineTo(cx, cy + r * 0.45f)
                lineTo(cx - r * 0.42f, cy - r * 0.16f)
                close()
            }
            drawPath(facet, Color.White.copy(alpha = 0.24f))
        }
        else -> { // Tangerine Star
            val star = Path()
            for (i in 0 until 10) {
                val rad = if (i % 2 == 0) r * 0.96f else r * 0.44f
                val a = (i * 36f - 90f) * Math.PI.toFloat() / 180f
                val px = cx + cos(a) * rad
                val py = cy + sin(a) * rad
                if (i == 0) star.moveTo(px, py) else star.lineTo(px, py)
            }
            star.close()
            drawPath(star, grad)
            drawPath(star, cStroke, style = Stroke(width = r * 0.09f, join = StrokeJoin.Round))
        }
    }

    // Special Overlays
    when (special) {
        SpecialType.STRIPED_H -> {
            for (dy in listOf(-r * 0.36f, 0f, r * 0.36f)) {
                drawRoundRect(
                    color = Color.White.copy(alpha = 0.92f),
                    topLeft = Offset(cx - r * 0.72f, cy + dy - r * 0.08f),
                    size = Size(r * 1.44f, r * 0.16f),
                    cornerRadius = CornerRadius(r * 0.08f, r * 0.08f)
                )
            }
        }
        SpecialType.STRIPED_V -> {
            for (dx in listOf(-r * 0.36f, 0f, r * 0.36f)) {
                drawRoundRect(
                    color = Color.White.copy(alpha = 0.92f),
                    topLeft = Offset(cx + dx - r * 0.08f, cy - r * 0.72f),
                    size = Size(r * 0.16f, r * 1.44f),
                    cornerRadius = CornerRadius(r * 0.08f, r * 0.08f)
                )
            }
        }
        SpecialType.WRAPPED -> {
            drawRoundRect(
                color = Color(0x55FACC15),
                topLeft = Offset(cx - r * 0.95f, cy - r * 0.95f),
                size = Size(r * 1.9f, r * 1.9f),
                cornerRadius = CornerRadius(r * 0.42f, r * 0.42f)
            )
            drawRoundRect(
                color = Color(0xFFFDE047),
                topLeft = Offset(cx - r * 0.95f, cy - r * 0.95f),
                size = Size(r * 1.9f, r * 1.9f),
                cornerRadius = CornerRadius(r * 0.42f, r * 0.42f),
                style = Stroke(width = r * 0.11f)
            )
        }
        else -> Unit
    }
}

fun DrawScope.drawObstacleShape(type: Int, hp: Int, cx: Float, cy: Float, r: Float) {
    val sz = r * 1.96f
    val left = cx - sz * 0.5f
    val top = cy - sz * 0.5f
    val cr = CornerRadius(r * 0.28f, r * 0.28f)

    when (type) {
        -2 -> { // Ice
            drawRoundRect(
                brush = Brush.linearGradient(listOf(Color(0xFFE0F2FE), Color(0xFF7DD3FC), Color(0xFF0284C7)), Offset(left, top), Offset(left + sz, top + sz)),
                topLeft = Offset(left, top),
                size = Size(sz, sz),
                cornerRadius = cr,
                alpha = if (hp >= 2) 0.96f else 0.84f
            )
            drawRoundRect(Color(0xFF7DD3FC), Offset(left, top), Size(sz, sz), cr, style = Stroke(width = r * 0.09f))
            // Snowflake cross
            drawLine(Color.White, Offset(cx, cy - r * 0.45f), Offset(cx, cy + r * 0.45f), strokeWidth = r * 0.1f, cap = StrokeCap.Round)
            drawLine(Color.White, Offset(cx - r * 0.4f, cy - r * 0.24f), Offset(cx + r * 0.4f, cy + r * 0.24f), strokeWidth = r * 0.1f, cap = StrokeCap.Round)
            drawLine(Color.White, Offset(cx + r * 0.4f, cy - r * 0.24f), Offset(cx - r * 0.4f, cy + r * 0.24f), strokeWidth = r * 0.1f, cap = StrokeCap.Round)
            if (hp == 1) {
                drawLine(Color.White, Offset(left + sz * 0.2f, top + sz * 0.28f), Offset(cx, cy + sz * 0.1f), strokeWidth = r * 0.09f, cap = StrokeCap.Round)
            }
        }
        -3 -> { // Honey / Jelly
            drawRoundRect(
                brush = Brush.linearGradient(listOf(Color(0xFFFEF08A), Color(0xFFFBBF24), Color(0xFFB45309)), Offset(left, top), Offset(left + sz, top + sz)),
                topLeft = Offset(left, top),
                size = Size(sz, sz),
                cornerRadius = cr,
                alpha = if (hp >= 2) 0.96f else 0.86f
            )
            drawRoundRect(Color(0xFFFBBF24), Offset(left, top), Size(sz, sz), cr, style = Stroke(width = r * 0.09f))
            drawCircle(Color(0x4878350F), radius = r * 0.28f, center = Offset(cx - r * 0.28f, cy + r * 0.15f))
            drawCircle(Color(0x4878350F), radius = r * 0.28f, center = Offset(cx + r * 0.28f, cy + r * 0.15f))
            drawRoundRect(Color(0xE8FEF08A), Offset(left + 2f, top + 2f), Size(sz - 4f, sz * 0.28f), CornerRadius(r * 0.2f, r * 0.2f))
        }
        -4 -> { // Wood Crate
            drawRoundRect(
                brush = Brush.linearGradient(listOf(Color(0xFFD97706), Color(0xFF92400E), Color(0xFF451A03)), Offset(left, top), Offset(left + sz, top + sz)),
                topLeft = Offset(left, top),
                size = Size(sz, sz),
                cornerRadius = CornerRadius(r * 0.18f, r * 0.18f)
            )
            drawRoundRect(Color(0xFF451A03), Offset(left, top), Size(sz, sz), CornerRadius(r * 0.18f, r * 0.18f), style = Stroke(width = r * 0.1f))
            drawLine(Color(0xFF78350F), Offset(left + sz * 0.18f, top + sz * 0.18f), Offset(left + sz * 0.82f, top + sz * 0.82f), strokeWidth = r * 0.2f, cap = StrokeCap.Round)
            drawLine(Color(0xFFB45309), Offset(left + sz * 0.82f, top + sz * 0.18f), Offset(left + sz * 0.18f, top + sz * 0.82f), strokeWidth = r * 0.18f, cap = StrokeCap.Round)
            if (hp == 1) {
                drawLine(Color(0xFFFEF3C7), Offset(left + sz * 0.2f, top + sz * 0.3f), Offset(left + sz * 0.78f, top + sz * 0.72f), strokeWidth = r * 0.1f, cap = StrokeCap.Round)
            }
        }
        else -> { // Obsidian Stone (-5)
            drawRoundRect(
                brush = Brush.linearGradient(listOf(Color(0xFF94A3B8), Color(0xFF475569), Color(0xFF1E293B)), Offset(left, top), Offset(left + sz, top + sz)),
                topLeft = Offset(left, top),
                size = Size(sz, sz),
                cornerRadius = CornerRadius(r * 0.22f, r * 0.22f)
            )
            drawRect(Color(0xD9334155), Offset(left + 2f, cy - r * 0.16f), Size(sz - 4f, r * 0.32f))
            drawRoundRect(Color(0xFF334155), Offset(left, top), Size(sz, sz), CornerRadius(r * 0.22f, r * 0.22f), style = Stroke(width = r * 0.11f))
            if (hp <= 2) {
                drawLine(Color(0xFFF59E0B), Offset(left + sz * 0.2f, top + sz * 0.2f), Offset(cx, cy), strokeWidth = r * 0.11f, cap = StrokeCap.Round)
                drawLine(Color(0xFFF59E0B), Offset(cx, cy), Offset(left + sz * 0.8f, top + sz * 0.75f), strokeWidth = r * 0.11f, cap = StrokeCap.Round)
            }
        }
    }
}

private data class CandyPalette(val light: Color, val mid: Color, val dark: Color, val stroke: Color)
