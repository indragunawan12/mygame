package com.mygame.puzzle

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

class SoundEngine {
    @Volatile
    var enabled: Boolean = true

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val sampleRate = 22050
    private val pentatonic = doubleArrayOf(523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51)

    private fun playTone(
        freqStart: Double,
        freqEnd: Double,
        durationSec: Double,
        vol: Double = 0.22,
        triangle: Boolean = false,
        delayMs: Long = 0L
    ) {
        if (!enabled) return
        scope.launch {
            if (delayMs > 0) delay(delayMs)
            try {
                val numSamples = max(64, (sampleRate * durationSec).toInt())
                val pcm = ShortArray(numSamples)
                var phase = 0.0
                for (i in 0 until numSamples) {
                    val t = i.toDouble() / numSamples
                    val freq = freqStart * (max(20.0, freqEnd) / max(20.0, freqStart)).pow(t)
                    phase += 2.0 * PI * freq / sampleRate
                    val raw = if (triangle) {
                        (2.0 / PI) * kotlin.math.asin(sin(phase))
                    } else {
                        sin(phase)
                    }
                    val env = if (t < 0.08) t / 0.08 else exp(-3.5 * (t - 0.08))
                    pcm[i] = (raw * env * vol * Short.MAX_VALUE).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
                }
                val bufBytes = pcm.size * 2
                val track = AudioTrack.Builder()
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(sampleRate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build()
                    )
                    .setBufferSizeInBytes(bufBytes)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()

                track.write(pcm, 0, pcm.size)
                track.play()
                delay((durationSec * 1000).toLong() + 80L)
                track.stop()
                track.release()
            } catch (_: Throwable) {
            }
        }
    }

    fun playSelect() = playTone(540.0, 720.0, 0.055, vol = 0.14)
    fun playSwap() = playTone(260.0, 460.0, 0.09, vol = 0.15, triangle = true)

    fun playInvalidSwap() {
        playTone(220.0, 140.0, 0.11, vol = 0.18, triangle = true)
        playTone(165.0, 110.0, 0.11, vol = 0.14, delayMs = 60L)
    }

    fun playPop(combo: Int = 1) {
        val note = pentatonic[min(max(0, combo - 1), pentatonic.lastIndex)]
        playTone(note, note * 1.25, 0.14, vol = 0.22, triangle = true)
        playTone(note * 2.0, note * 2.1, 0.09, vol = 0.09, delayMs = 20L)
    }

    fun playSpecialSpawn() {
        playTone(523.25, 523.25, 0.09, vol = 0.18, triangle = true, delayMs = 0L)
        playTone(659.25, 659.25, 0.09, vol = 0.18, triangle = true, delayMs = 50L)
        playTone(783.99, 783.99, 0.11, vol = 0.20, triangle = true, delayMs = 100L)
        playTone(1046.5, 1046.5, 0.16, vol = 0.22, delayMs = 150L)
    }

    fun playLaser() {
        playTone(980.0, 240.0, 0.18, vol = 0.16, triangle = true)
        playTone(680.0, 180.0, 0.16, vol = 0.15, delayMs = 20L)
    }

    fun playExplosion() {
        if (!enabled) return
        playTone(150.0, 38.0, 0.22, vol = 0.28)
        scope.launch {
            try {
                val numSamples = (sampleRate * 0.16).toInt()
                val pcm = ShortArray(numSamples)
                for (i in 0 until numSamples) {
                    val env = (1.0 - i.toDouble() / numSamples) * 0.18
                    pcm[i] = ((Random.nextDouble() * 2.0 - 1.0) * env * Short.MAX_VALUE).toInt().toShort()
                }
                val track = AudioTrack.Builder()
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(sampleRate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build()
                    )
                    .setBufferSizeInBytes(pcm.size * 2)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()
                track.write(pcm, 0, pcm.size)
                track.play()
                delay(220L)
                track.stop()
                track.release()
            } catch (_: Throwable) {
            }
        }
    }

    fun playRocket() = playTone(420.0, 1180.0, 0.20, vol = 0.18)

    fun playColorBomb() {
        val freqs = doubleArrayOf(523.25, 659.25, 783.99, 987.77, 1174.66)
        freqs.forEachIndexed { idx, f ->
            playTone(f, f * 1.15, 0.20, vol = 0.16, triangle = true, delayMs = idx * 40L)
        }
    }

    fun playCrack() = playTone(320.0, 130.0, 0.08, vol = 0.14, triangle = true)

    fun playBonusTick(step: Int = 0) {
        val f = 520.0 + min(step, 12) * 55.0
        playTone(f, f * 1.15, 0.08, vol = 0.16, triangle = true)
    }

    fun playWin() {
        playTone(523.25, 523.25, 0.12, vol = 0.22, triangle = true, delayMs = 0L)
        playTone(659.25, 659.25, 0.12, vol = 0.22, triangle = true, delayMs = 100L)
        playTone(783.99, 783.99, 0.14, vol = 0.24, triangle = true, delayMs = 200L)
        playTone(1046.5, 1046.5, 0.34, vol = 0.26, triangle = true, delayMs = 310L)
    }

    fun playLose() {
        playTone(392.0, 369.99, 0.16, vol = 0.20, triangle = true, delayMs = 0L)
        playTone(349.23, 329.63, 0.16, vol = 0.20, triangle = true, delayMs = 160L)
        playTone(293.66, 246.94, 0.32, vol = 0.22, triangle = true, delayMs = 320L)
    }
}
