package dev.openstream.mobile

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.util.Log
import androidx.core.content.FileProvider
import androidx.fragment.app.FragmentActivity
import androidx.media3.common.util.UnstableApi
import com.lagradost.cloudstream3.CommonActivity
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Lightweight loopback HTTP bridge used by Rust on Android for:
 * - player endpoints (Media3 ExoPlayer control and state snapshots)
 * - thumb endpoint (MediaMetadataRetriever seek-bar frame thumbnails)
 * - external endpoints (VLC / MX Player / MPV-Android / system video chooser)
 * - window endpoints (immersive landscape fullscreen and Picture-in-Picture)
 * - deeplink/take (cloudstreamrepo:// and cs3repo:// intents)
 * - update/install (APK install via FileProvider)
 */
@UnstableApi
class AndroidBridgeServer(private val context: Context) {
    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private val pendingDeepLink = AtomicReference<String?>(null)

    @Volatile
    var port: Int = 0
        private set

    fun setPendingDeepLink(url: String) {
        pendingDeepLink.set(url)
    }

    fun start(): Int {
        if (running.getAndSet(true)) return port
        val socket = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        serverSocket = socket
        port = socket.localPort
        Log.i("AndroidBridge", "Listening on 127.0.0.1:$port")

        Thread({
            while (running.get()) {
                try {
                    val client = socket.accept()
                    client.tcpNoDelay = true
                    Thread({ handle(client) }, "cs-bridge-req").apply {
                        isDaemon = true
                        start()
                    }
                } catch (e: Throwable) {
                    if (running.get()) Log.w("AndroidBridge", "Accept error: ${e.message}")
                }
            }
        }, "cs-bridge-accept").apply {
            isDaemon = true
            start()
        }
        return port
    }

    private fun handle(socket: Socket) {
        socket.use { sock ->
            try {
                val input = BufferedInputStream(sock.getInputStream())
                val headerBytes = ByteArrayOutputStream()
                var prev = 0
                var state = 0
                while (true) {
                    val b = input.read()
                    if (b == -1) return
                    headerBytes.write(b)
                    state = when {
                        state == 0 && b == '\r'.code -> 1
                        state == 1 && b == '\n'.code -> 2
                        state == 2 && b == '\r'.code -> 3
                        state == 3 && b == '\n'.code -> break
                        b == '\r'.code -> 1
                        else -> 0
                    }
                    prev = b
                    if (headerBytes.size() > 32768) return
                }

                val headerText = headerBytes.toString(StandardCharsets.UTF_8.name())
                val lines = headerText.split("\r\n")
                val requestLine = lines.firstOrNull() ?: return
                val parts = requestLine.split(" ")
                if (parts.size < 2) return
                val method = parts[0].uppercase()
                val rawTarget = parts[1]
                val path = rawTarget.substringBefore("?")
                val query = parseQuery(rawTarget.substringAfter("?", ""))

                var contentLength = 0
                for (line in lines.drop(1)) {
                    if (line.startsWith("Content-Length:", ignoreCase = true)) {
                        contentLength = line.substringAfter(":").trim().toIntOrNull() ?: 0
                    }
                }
                val bodyBytes = if (contentLength > 0 && contentLength <= 2 * 1024 * 1024) {
                    val buf = ByteArray(contentLength)
                    var readTotal = 0
                    while (readTotal < contentLength) {
                        val n = input.read(buf, readTotal, contentLength - readTotal)
                        if (n <= 0) break
                        readTotal += n
                    }
                    buf.copyOf(readTotal)
                } else {
                    ByteArray(0)
                }
                val bodyText = String(bodyBytes, StandardCharsets.UTF_8)

                route(sock, method, path, query, bodyText)
            } catch (e: Throwable) {
                Log.d("AndroidBridge", "Request error: ${e.message}")
            }
        }
    }

    private fun route(sock: Socket, method: String, path: String, query: Map<String, String>, body: String) {
        when {
            method == "POST" && path == "/player/open" -> {
                AndroidNativePlayer.open(JSONObject(body.ifBlank { "{}" }))
                writeJson(sock, 200, """{"ok":true}""")
            }
            method == "POST" && path == "/player/command" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                AndroidNativePlayer.command(obj.optString("action"), obj.opt("value"))
                writeJson(sock, 200, """{"ok":true}""")
            }
            method == "POST" && path == "/player/close" -> {
                AndroidNativePlayer.close()
                writeJson(sock, 200, """{"ok":true}""")
            }
            method == "GET" && path == "/player/state" -> {
                writeJson(sock, 200, AndroidNativePlayer.getStateSnapshot())
            }
            method == "GET" && path == "/thumb" -> {
                val url = query["url"].orEmpty()
                val secs = query["t"]?.toDoubleOrNull() ?: 0.0
                val jpeg = extractThumbnail(url, secs)
                if (jpeg != null && jpeg.isNotEmpty()) {
                    writeBytes(sock, 200, "image/jpeg", jpeg)
                } else {
                    writeBytes(sock, 204, "text/plain", ByteArray(0))
                }
            }
            method == "GET" && path == "/external/detect" -> {
                writeJson(sock, 200, detectPlayersJson())
            }
            method == "POST" && path == "/external/launch" -> {
                val ok = launchExternalPlayer(JSONObject(body.ifBlank { "{}" }))
                writeJson(sock, if (ok) 200 else 500, """{"ok":$ok}""")
            }
            method == "POST" && path == "/window/fullscreen" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                AndroidNativePlayer.setFullscreen(obj.optBoolean("fullscreen", false))
                writeJson(sock, 200, """{"ok":true}""")
            }
            method == "POST" && path == "/window/pip" -> {
                val ok = AndroidNativePlayer.enterPip()
                writeJson(sock, if (ok) 200 else 500, """{"ok":$ok}""")
            }
            method == "POST" && path == "/window/pip-config" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                AndroidNativePlayer.setAutoPipEnabled(obj.optBoolean("autoEnter", true))
                writeJson(sock, 200, """{"ok":true}""")
            }
            method == "POST" && path == "/window/orientation" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                AndroidNativePlayer.setOrientationMode(obj.optString("mode", "auto"))
                writeJson(sock, 200, """{"ok":true}""")
            }
            method == "GET" && path == "/cast/devices" -> {
                writeJson(sock, 200, AndroidCastManager.discoverDevicesJson(context))
            }
            method == "GET" && path == "/cast/state" -> {
                writeJson(sock, 200, AndroidCastManager.getStateJson())
            }
            method == "POST" && path == "/cast/load" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                val res = AndroidCastManager.loadMedia(context, obj)
                writeJson(sock, if (res.optBoolean("ok", false)) 200 else 500, res.toString())
            }
            method == "POST" && path == "/cast/command" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                val res = AndroidCastManager.command(obj.optString("action"), obj.opt("value"))
                writeJson(sock, if (res.optBoolean("ok", false)) 200 else 500, res.toString())
            }
            method == "GET" && path == "/security/biometric-status" -> {
                writeJson(sock, 200, AndroidSecurityHelper.getBiometricStatusJson(context))
            }
            method == "POST" && path == "/security/biometric-auth" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                val act = (AndroidNativePlayer.getActivity() ?: CommonActivity.activity) as? FragmentActivity
                val res = AndroidSecurityHelper.authenticate(
                    act,
                    obj.optString("title", "Unlock OpenStream"),
                    obj.optString("subtitle", "Verify your identity to continue")
                )
                writeJson(sock, 200, res.toString())
            }
            method == "GET" && path == "/system/battery-status" -> {
                writeJson(sock, 200, AndroidSecurityHelper.getBatteryOptimizationStatusJson(context))
            }
            method == "POST" && path == "/system/battery-optimize" -> {
                val ok = AndroidSecurityHelper.requestIgnoreBatteryOptimization(context)
                writeJson(sock, if (ok) 200 else 500, """{"ok":$ok}""")
            }
            method == "GET" && path == "/storage/dirs" -> {
                writeJson(sock, 200, AndroidStorageHelper.getStorageDirectoriesJson(context))
            }
            method == "POST" && path == "/storage/pick-dir" -> {
                val act = (AndroidNativePlayer.getActivity() ?: CommonActivity.activity) as? MainActivity
                val res = AndroidStorageHelper.pickDownloadDirectory(act)
                writeJson(sock, 200, res.toString())
            }
            method == "POST" && path == "/storage/request-all-files" -> {
                val ok = AndroidStorageHelper.requestAllFilesAccess(context)
                writeJson(sock, if (ok) 200 else 500, """{"ok":$ok}""")
            }
            method == "GET" && path == "/deeplink/take" -> {
                val link = pendingDeepLink.getAndSet(null).orEmpty()
                writeBytes(sock, 200, "text/plain; charset=utf-8", link.toByteArray(StandardCharsets.UTF_8))
            }
            method == "POST" && path == "/update/install" -> {
                val obj = JSONObject(body.ifBlank { "{}" })
                val apkPath = obj.optString("path", "")
                val ok = installApk(apkPath)
                writeJson(sock, if (ok) 200 else 500, """{"ok":$ok}""")
            }
            else -> writeJson(sock, 404, """{"error":"not found"}""")
        }
    }

    private fun extractThumbnail(url: String, secs: Double): ByteArray? {
        if (url.isBlank()) return null
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(url, emptyMap())
            val timeUs = (secs.coerceAtLeast(0.0) * 1_000_000.0).toLong()
            val bmp = retriever.getScaledFrameAtTime(
                timeUs,
                MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                160,
                90
            ) ?: return null
            val out = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.JPEG, 70, out)
            bmp.recycle()
            out.toByteArray()
        } catch (_: Throwable) {
            null
        } finally {
            try {
                retriever.release()
            } catch (_: Throwable) {
            }
        }
    }

    private fun detectPlayersJson(): String {
        val pm = context.packageManager
        val specs = listOf(
            Triple("vlc", "VLC Media Player", "org.videolan.vlc"),
            Triple("mx", "MX Player", "com.mxtech.videoplayer.ad"),
            Triple("mx_pro", "MX Player Pro", "com.mxtech.videoplayer.pro"),
            Triple("mpv", "mpv-android", "is.xyz.mpv"),
            Triple("just", "Just Player", "com.brouken.player")
        )
        val arr = JSONArray()
        for ((id, name, pkg) in specs) {
            try {
                pm.getPackageInfo(pkg, 0)
                arr.put(JSONObject().put("id", id).put("name", name).put("path", pkg))
            } catch (_: PackageManager.NameNotFoundException) {
            }
        }
        // Always include Android's system video player chooser
        arr.put(JSONObject().put("id", "system").put("name", "System Video Chooser").put("path", "system"))
        return arr.toString()
    }

    private fun launchExternalPlayer(obj: JSONObject): Boolean {
        val id = obj.optString("playerId", "system")
        val url = obj.optString("url", "")
        if (url.isBlank()) return false
        val title = obj.optString("title", "")
        val pkg = when (id) {
            "vlc" -> "org.videolan.vlc"
            "mx" -> "com.mxtech.videoplayer.ad"
            "mx_pro" -> "com.mxtech.videoplayer.pro"
            "mpv" -> "is.xyz.mpv"
            "just" -> "com.brouken.player"
            else -> null
        }
        return try {
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(Uri.parse(url), "video/*")
                if (title.isNotBlank()) putExtra("title", title)
                if (pkg != null) setPackage(pkg)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val chooser = if (pkg == null) Intent.createChooser(intent, "Open video with") else intent
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(chooser)
            true
        } catch (e: Throwable) {
            Log.w("AndroidBridge", "External launch failed: ${e.message}")
            false
        }
    }

    private fun installApk(path: String): Boolean {
        if (path.isBlank()) return false
        val file = File(path)
        if (!file.isFile) return false
        return try {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (e: Throwable) {
            Log.w("AndroidBridge", "APK install intent failed: ${e.message}")
            false
        }
    }

    private fun parseQuery(qs: String): Map<String, String> {
        if (qs.isBlank()) return emptyMap()
        val map = mutableMapOf<String, String>()
        for (pair in qs.split("&")) {
            if (pair.isBlank()) continue
            val k = URLDecoder.decode(pair.substringBefore("="), "UTF-8")
            val v = URLDecoder.decode(pair.substringAfter("=", ""), "UTF-8")
            map[k] = v
        }
        return map
    }

    private fun writeJson(sock: Socket, status: Int, json: String) {
        writeBytes(sock, status, "application/json; charset=utf-8", json.toByteArray(StandardCharsets.UTF_8))
    }

    private fun writeBytes(sock: Socket, status: Int, contentType: String, body: ByteArray) {
        val reason = when (status) {
            200 -> "OK"
            204 -> "No Content"
            404 -> "Not Found"
            else -> "Error"
        }
        val hdr = "HTTP/1.1 $status $reason\r\nContent-Type: $contentType\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n"
        val out = sock.getOutputStream()
        out.write(hdr.toByteArray(StandardCharsets.UTF_8))
        if (body.isNotEmpty()) out.write(body)
        out.flush()
    }
}
