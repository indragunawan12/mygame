package com.mygame.puzzle

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

data class AppUpdateInfo(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val notes: String
)

sealed interface UpdateCheckResult {
    data class Available(val info: AppUpdateInfo) : UpdateCheckResult
    data class UpToDate(val currentVersionName: String, val currentVersionCode: Int) : UpdateCheckResult
    data class Error(val message: String) : UpdateCheckResult
}

object AppUpdater {
    private const val VERSION_METADATA_URL =
        "https://github.com/indragunawan12/mygame/releases/download/latest-apk/apk-version.json"
    private const val DEFAULT_APK_URL =
        "https://github.com/indragunawan12/mygame/releases/download/latest-apk/MyGame.apk"
    private const val CHANNEL_ID = "mygame_updates"
    private const val NOTIFICATION_ID = 1002

    private fun openWithRedirects(rawUrl: String): HttpURLConnection {
        var currentUrl = rawUrl
        var redirects = 0
        while (redirects < 8) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                useCaches = false
                connectTimeout = 15000
                readTimeout = 30000
                requestMethod = "GET"
                setRequestProperty("User-Agent", "MyGame-Android-Updater/${BuildConfig.VERSION_NAME}")
                setRequestProperty("Cache-Control", "no-cache")
                setRequestProperty("Accept", "*/*")
            }
            val code = conn.responseCode
            if (code in listOf(301, 302, 303, 307, 308)) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc.isNullOrBlank()) throw IllegalStateException("Redirect lokasi kosong")
                currentUrl = URL(URL(currentUrl), loc).toString()
                redirects++
                continue
            }
            return conn
        }
        throw IllegalStateException("Terlalu banyak redirect saat mengecek update")
    }

    suspend fun checkForUpdate(): UpdateCheckResult = withContext(Dispatchers.IO) {
        try {
            val url = "$VERSION_METADATA_URL?t=${System.currentTimeMillis()}"
            val conn = openWithRedirects(url)
            try {
                val code = conn.responseCode
                if (code !in 200..299) {
                    return@withContext UpdateCheckResult.UpToDate(
                        BuildConfig.VERSION_NAME,
                        BuildConfig.VERSION_CODE
                    )
                }
                val raw = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use {
                    it.readText()
                }
                val obj = JSONObject(raw)
                val remoteCode = obj.optInt("versionCode", BuildConfig.VERSION_CODE)
                val remoteName = obj.optString("versionName", BuildConfig.VERSION_NAME)
                    .ifBlank { BuildConfig.VERSION_NAME }
                val apkUrl = obj.optString("apkUrl", DEFAULT_APK_URL).ifBlank { DEFAULT_APK_URL }
                val notes = obj.optString(
                    "notes",
                    "Pembaruan aplikasi MyGame tersedia dengan peningkatan tampilan & performa."
                )

                if (remoteCode > BuildConfig.VERSION_CODE) {
                    UpdateCheckResult.Available(
                        AppUpdateInfo(
                            versionCode = remoteCode,
                            versionName = remoteName,
                            apkUrl = apkUrl,
                            notes = notes
                        )
                    )
                } else {
                    UpdateCheckResult.UpToDate(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)
                }
            } finally {
                conn.disconnect()
            }
        } catch (e: Exception) {
            UpdateCheckResult.Error("Gagal mengecek pembaruan. Pastikan koneksi internet aktif.")
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun postUpdateNotification(context: Context, info: AppUpdateInfo) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Update Aplikasi MyGame",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Pemberitahuan saat versi terbaru MyGame sudah tersedia untuk diunduh."
            }
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.createNotificationChannel(channel)
        }

        if (!hasNotificationPermission(context)) return

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("open_update_modal", true)
        }
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getActivity(context, 0, intent, piFlags)

        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_update_notif)
            .setContentTitle("Update MyGame v${info.versionName} Tersedia!")
            .setContentText("Ketuk untuk download dan pasang versi terbaru langsung dari aplikasi.")
            .setStyle(
                NotificationCompat.BigTextStyle().bigText(
                    "Versi terbaru v${info.versionName} sudah siap! ${info.notes}"
                )
            )
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notif)
        } catch (_: SecurityException) {
        }
    }

    suspend fun downloadApk(
        context: Context,
        apkUrl: String,
        onProgress: suspend (downloadedBytes: Long, totalBytes: Long, percent: Int) -> Unit
    ): Result<File> = withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        val partFile = File(dir, "MyGame-update.apk.part")
        val finalFile = File(dir, "MyGame-update.apk")
        if (partFile.exists()) partFile.delete()

        var conn: HttpURLConnection? = null
        try {
            conn = openWithRedirects(apkUrl)
            val code = conn.responseCode
            if (code !in 200..299) {
                return@withContext Result.failure(IllegalStateException("Server mengembalikan kode HTTP $code"))
            }
            val totalBytes = conn.contentLengthLong.coerceAtLeast(0L)
            var downloaded = 0L
            var lastEmitPct = -1
            var lastEmitBytes = 0L

            conn.inputStream.use { input ->
                FileOutputStream(partFile).use { output ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val read = input.read(buf)
                        if (read < 0) break
                        output.write(buf, 0, read)
                        downloaded += read
                        val pct = if (totalBytes > 0L) {
                            ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100)
                        } else {
                            -1
                        }
                        if ((pct >= 0 && pct != lastEmitPct) || (pct < 0 && downloaded - lastEmitBytes >= 131_072L)) {
                            lastEmitPct = pct
                            lastEmitBytes = downloaded
                            withContext(Dispatchers.Main) {
                                onProgress(downloaded, totalBytes, pct.coerceAtLeast(0))
                            }
                        }
                    }
                    output.flush()
                }
            }

            if (downloaded < 100_000L) {
                partFile.delete()
                return@withContext Result.failure(IllegalStateException("File update terlalu kecil atau rusak."))
            }

            val magic = ByteArray(2)
            partFile.inputStream().use { it.read(magic) }
            if (magic[0].toInt() != 0x50 || magic[1].toInt() != 0x4B) {
                partFile.delete()
                return@withContext Result.failure(IllegalStateException("File yang diunduh bukan paket APK yang valid."))
            }

            if (finalFile.exists()) finalFile.delete()
            if (!partFile.renameTo(finalFile)) {
                partFile.copyTo(finalFile, overwrite = true)
                partFile.delete()
            }
            withContext(Dispatchers.Main) {
                onProgress(downloaded, totalBytes, 100)
            }
            Result.success(finalFile)
        } catch (e: kotlinx.coroutines.CancellationException) {
            if (partFile.exists()) partFile.delete()
            throw e
        } catch (e: Exception) {
            if (partFile.exists()) partFile.delete()
            Result.failure(e)
        } finally {
            conn?.disconnect()
        }
    }

    fun canInstallPackages(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun buildUnknownSourcesSettingsIntent(context: Context): Intent {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            )
        } else {
            Intent(Settings.ACTION_SECURITY_SETTINGS)
        }
    }

    fun buildInstallIntent(context: Context, apkFile: File): Intent {
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }
}
