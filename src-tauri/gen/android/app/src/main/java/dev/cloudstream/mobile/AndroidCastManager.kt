package dev.cloudstream.mobile

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.mediarouter.media.MediaRouteSelector
import androidx.mediarouter.media.MediaRouter
import com.google.android.gms.cast.CastMediaControlIntent
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaLoadRequestData
import com.google.android.gms.cast.MediaMetadata
import com.google.android.gms.cast.MediaSeekOptions
import com.google.android.gms.cast.MediaTrack
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.common.images.WebImage
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.URI
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

data class DlnaDeviceInfo(
    val location: String,
    val friendlyName: String,
    val controlUrl: String,
    val modelName: String? = null
)

/** Pure XML/SSDP parser helper (safe to run in JVM JUnit tests without Android framework). */
object DlnaDiscoveryParser {
    private val FRIENDLY_NAME_RE = Regex("<friendlyName>([^<]+)</friendlyName>", RegexOption.IGNORE_CASE)
    private val MODEL_NAME_RE = Regex("<modelName>([^<]+)</modelName>", RegexOption.IGNORE_CASE)
    private val SERVICE_BLOCK_RE = Regex("<service>(.*?)</service>", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
    private val SERVICE_TYPE_RE = Regex("<serviceType>([^<]+)</serviceType>", RegexOption.IGNORE_CASE)
    private val CONTROL_URL_RE = Regex("<controlURL>([^<]+)</controlURL>", RegexOption.IGNORE_CASE)
    private val LOCATION_RE = Regex("^LOCATION:\\s*(.+)$", setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE))
    private val REL_TIME_RE = Regex("<RelTime>(\\d+):(\\d+):(\\d+)", RegexOption.IGNORE_CASE)
    private val TRACK_DUR_RE = Regex("<TrackDuration>(\\d+):(\\d+):(\\d+)", RegexOption.IGNORE_CASE)

    fun extractLocation(ssdpResponse: String): String? {
        return LOCATION_RE.find(ssdpResponse)?.groupValues?.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
    }

    fun parseDeviceDescription(location: String, xml: String): DlnaDeviceInfo? {
        val friendlyName = FRIENDLY_NAME_RE.find(xml)?.groupValues?.getOrNull(1)?.trim() ?: return null
        val modelName = MODEL_NAME_RE.find(xml)?.groupValues?.getOrNull(1)?.trim()
        var rawControlUrl: String? = null
        for (match in SERVICE_BLOCK_RE.findAll(xml)) {
            val block = match.groupValues[1]
            val type = SERVICE_TYPE_RE.find(block)?.groupValues?.getOrNull(1)?.trim().orEmpty()
            if (type.contains("AVTransport", ignoreCase = true)) {
                rawControlUrl = CONTROL_URL_RE.find(block)?.groupValues?.getOrNull(1)?.trim()
                break
            }
        }
        val control = rawControlUrl?.takeIf { it.isNotEmpty() } ?: return null
        val resolvedControlUrl = try {
            URI(location).resolve(control).toString()
        } catch (_: Throwable) {
            return null
        }
        return DlnaDeviceInfo(
            location = location,
            friendlyName = friendlyName,
            controlUrl = resolvedControlUrl,
            modelName = modelName
        )
    }

    fun formatHms(secs: Double): String {
        val total = secs.toLong().coerceAtLeast(0L)
        val h = total / 3600
        val m = (total % 3600) / 60
        val s = total % 60
        return String.format(Locale.US, "%02d:%02d:%02d", h, m, s)
    }

    fun parsePositionResponseSecs(xml: String): Pair<Double, Double> {
        val rel = REL_TIME_RE.find(xml)?.let {
            it.groupValues[1].toLong() * 3600 + it.groupValues[2].toLong() * 60 + it.groupValues[3].toLong()
        } ?: 0L
        val dur = TRACK_DUR_RE.find(xml)?.let {
            it.groupValues[1].toLong() * 3600 + it.groupValues[2].toLong() * 60 + it.groupValues[3].toLong()
        } ?: 0L
        return rel.toDouble() to dur.toDouble()
    }
}

/**
 * Universal Cast engine supporting:
 * 1) Google Cast / Chromecast (via Play Services Cast Framework + MediaRouter)
 * 2) DLNA / UPnP Smart TVs (via SSDP M-SEARCH + SOAP AVTransport)
 * 3) External Cast apps (Web Video Caster, BubbleUPnP, LocalCast, VLC, System chooser)
 */
object AndroidCastManager {
    private const val TAG = "AndroidCastManager"
    private const val SSDP_ADDR = "239.255.255.250"
    private const val SSDP_PORT = 1900

    private val mainHandler = Handler(Looper.getMainLooper())
    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(6, TimeUnit.SECONDS)
            .build()
    }

    private var castContext: CastContext? = null
    private var mediaRouter: MediaRouter? = null
    private var routeSelector: MediaRouteSelector? = null
    private var castInitialized = false

    private val chromecastRoutes = ConcurrentHashMap<String, MediaRouter.RouteInfo>()
    private val dlnaDevices = ConcurrentHashMap<String, DlnaDeviceInfo>()

    @Volatile
    private var activeProtocol: String? = null // "chromecast" | "dlna"
    @Volatile
    private var activeDeviceId: String? = null
    @Volatile
    private var activeDeviceName: String? = null
    @Volatile
    private var activeTitle: String? = null
    @Volatile
    private var activePaused: Boolean = false
    @Volatile
    private var activePositionSecs: Double = 0.0
    @Volatile
    private var activeDurationSecs: Double = 0.0
    @Volatile
    private var lastError: String? = null

    private val routeCallback = object : MediaRouter.Callback() {
        override fun onRouteAdded(router: MediaRouter, route: MediaRouter.RouteInfo) {
            if (!route.isDefault && route.isEnabled) {
                chromecastRoutes[route.id] = route
            }
        }

        override fun onRouteChanged(router: MediaRouter, route: MediaRouter.RouteInfo) {
            if (!route.isDefault && route.isEnabled) {
                chromecastRoutes[route.id] = route
            }
        }

        override fun onRouteRemoved(router: MediaRouter, route: MediaRouter.RouteInfo) {
            chromecastRoutes.remove(route.id)
        }
    }

    private fun ensureCastInitialized(context: Context) {
        if (castInitialized) return
        val latch = CountDownLatch(1)
        mainHandler.post {
            try {
                if (!castInitialized) {
                    val appCtx = context.applicationContext
                    castContext = try {
                        CastContext.getSharedInstance(appCtx)
                    } catch (e: Throwable) {
                        Log.w(TAG, "CastContext unavailable (Play Services?): ${e.message}")
                        null
                    }
                    val router = MediaRouter.getInstance(appCtx)
                    val selector = MediaRouteSelector.Builder()
                        .addControlCategory(
                            CastMediaControlIntent.categoryForCast(
                                CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID
                            )
                        )
                        .build()
                    mediaRouter = router
                    routeSelector = selector
                    router.addCallback(selector, routeCallback, MediaRouter.CALLBACK_FLAG_REQUEST_DISCOVERY)
                    for (route in router.routes) {
                        if (route.matchesSelector(selector) && !route.isDefault && route.isEnabled) {
                            chromecastRoutes[route.id] = route
                        }
                    }
                    castInitialized = true
                }
            } catch (e: Throwable) {
                Log.w(TAG, "MediaRouter init failed: ${e.message}")
            } finally {
                latch.countDown()
            }
        }
        latch.await(3, TimeUnit.SECONDS)
    }

    fun discoverDevicesJson(context: Context): String {
        ensureCastInitialized(context)
        // Brief SSDP multicast discovery for DLNA / UPnP Smart TVs
        discoverDlnaDevices(context)

        val devicesArr = JSONArray()
        for ((id, route) in chromecastRoutes) {
            devicesArr.put(
                JSONObject()
                    .put("id", id)
                    .put("name", route.name)
                    .put("protocol", "chromecast")
                    .put("description", route.description ?: "Google Cast")
            )
        }
        for ((location, info) in dlnaDevices) {
            devicesArr.put(
                JSONObject()
                    .put("id", "dlna:$location")
                    .put("name", info.friendlyName)
                    .put("protocol", "dlna")
                    .put("description", info.modelName ?: "Smart TV (DLNA)")
            )
        }

        val appsArr = detectCastApps(context)
        return JSONObject()
            .put("devices", devicesArr)
            .put("externalApps", appsArr)
            .put("castFrameworkReady", castContext != null)
            .toString()
    }

    private fun discoverDlnaDevices(context: Context) {
        val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val lock = try {
            wifi?.createMulticastLock("cs-dlna-ssdp")?.apply {
                setReferenceCounted(false)
                acquire()
            }
        } catch (_: Throwable) {
            null
        }
        val locations = mutableSetOf<String>()
        var socket: DatagramSocket? = null
        try {
            socket = DatagramSocket().apply { soTimeout = 700 }
            val group = InetAddress.getByName(SSDP_ADDR)
            val targets = listOf(
                "urn:schemas-upnp-org:device:MediaRenderer:1",
                "urn:schemas-upnp-org:service:AVTransport:1"
            )
            for (st in targets) {
                val msg = buildString {
                    append("M-SEARCH * HTTP/1.1\r\n")
                    append("HOST: $SSDP_ADDR:$SSDP_PORT\r\n")
                    append("MAN: \"ssdp:discover\"\r\n")
                    append("MX: 2\r\n")
                    append("ST: $st\r\n\r\n")
                }.toByteArray(Charsets.UTF_8)
                socket.send(DatagramPacket(msg, msg.size, group, SSDP_PORT))
            }
            val deadline = System.currentTimeMillis() + 2000L
            val buf = ByteArray(2048)
            while (System.currentTimeMillis() < deadline) {
                try {
                    val pkt = DatagramPacket(buf, buf.size)
                    socket.receive(pkt)
                    val text = String(pkt.data, 0, pkt.length, Charsets.UTF_8)
                    DlnaDiscoveryParser.extractLocation(text)?.let { locations.add(it) }
                } catch (_: Throwable) {
                    // Timeout slice elapsed, loop until deadline
                }
            }
        } catch (e: Throwable) {
            Log.d(TAG, "SSDP scan note: ${e.message}")
        } finally {
            try {
                socket?.close()
            } catch (_: Throwable) {
            }
            try {
                if (lock?.isHeld == true) lock.release()
            } catch (_: Throwable) {
            }
        }

        for (loc in locations) {
            try {
                val req = Request.Builder().url(loc).get().build()
                httpClient.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) return@use
                    val xml = resp.body?.string().orEmpty()
                    DlnaDiscoveryParser.parseDeviceDescription(loc, xml)?.let { info ->
                        dlnaDevices[loc] = info
                    }
                }
            } catch (_: Throwable) {
            }
        }
    }

    private fun detectCastApps(context: Context): JSONArray {
        val pm = context.packageManager
        val specs = listOf(
            Triple("web_video_caster", "Web Video Caster", "com.instantbits.cast.webvideo"),
            Triple("bubble_upnp", "BubbleUPnP", "com.bubblesoft.android.bubbleupnp"),
            Triple("localcast", "LocalCast", "de.stefanpledl.localcast"),
            Triple("vlc", "VLC Media Player", "org.videolan.vlc")
        )
        val arr = JSONArray()
        for ((id, name, pkg) in specs) {
            try {
                pm.getPackageInfo(pkg, 0)
                arr.put(JSONObject().put("id", id).put("name", name).put("packageName", pkg))
            } catch (_: PackageManager.NameNotFoundException) {
            }
        }
        arr.put(JSONObject().put("id", "system").put("name", "System Video Chooser").put("packageName", "system"))
        return arr
    }

    fun getStateJson(): String {
        if (activeProtocol == "chromecast") {
            val session = currentCastSession()
            val remote = session?.remoteMediaClient
            if (remote != null) {
                activePositionSecs = (remote.approximateStreamPosition.coerceAtLeast(0L)) / 1000.0
                activeDurationSecs = (remote.streamDuration.coerceAtLeast(0L)) / 1000.0
                activePaused = remote.isPaused
            }
        } else if (activeProtocol == "dlna") {
            val dev = activeDeviceId?.removePrefix("dlna:")?.let { dlnaDevices[it] }
            if (dev != null) {
                runCatching {
                    val xml = sendSoap(
                        dev.controlUrl,
                        "GetPositionInfo",
                        """<u:GetPositionInfo xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID></u:GetPositionInfo>"""
                    )
                    val (pos, dur) = DlnaDiscoveryParser.parsePositionResponseSecs(xml)
                    if (dur > 0) activeDurationSecs = dur
                    if (pos > 0) activePositionSecs = pos
                }
            }
        }
        return JSONObject()
            .put("connected", activeProtocol != null)
            .put("protocol", activeProtocol ?: JSONObject.NULL)
            .put("deviceId", activeDeviceId ?: JSONObject.NULL)
            .put("deviceName", activeDeviceName ?: JSONObject.NULL)
            .put("title", activeTitle ?: JSONObject.NULL)
            .put("paused", activePaused)
            .put("positionSecs", activePositionSecs)
            .put("durationSecs", activeDurationSecs)
            .put("error", lastError ?: JSONObject.NULL)
            .toString()
    }

    fun loadMedia(context: Context, req: JSONObject): JSONObject {
        val deviceId = req.optString("deviceId", "").trim()
        val protocol = req.optString("protocol", "").trim().lowercase()
        val url = req.optString("url", "").trim()
        val title = req.optString("title", "CloudStream Video")
        val subtitle = req.optString("subtitle", "")
        val posterUrl = req.optString("posterUrl", "").trim()
        val positionSecs = req.optDouble("positionSecs", 0.0).takeIf { it.isFinite() && it >= 0 } ?: 0.0
        val mimeType = req.optString("contentType", "").ifBlank {
            when {
                url.contains(".m3u8", true) -> "application/x-mpegURL"
                url.contains(".mpd", true) -> "application/dash+xml"
                url.contains(".mkv", true) -> "video/x-matroska"
                else -> "video/mp4"
            }
        }
        val subs = req.optJSONArray("subtitles")

        if (url.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "Stream URL is empty")
        }
        lastError = null

        return when (protocol) {
            "chromecast" -> loadChromecast(context, deviceId, url, title, subtitle, posterUrl, mimeType, positionSecs, subs)
            "dlna" -> loadDlna(deviceId, url, title, mimeType, positionSecs)
            "external" -> launchExternalCastApp(context, deviceId, url, title, mimeType)
            else -> JSONObject().put("ok", false).put("error", "Unsupported cast protocol: $protocol")
        }
    }

    private fun loadChromecast(
        context: Context,
        deviceId: String,
        url: String,
        title: String,
        subtitle: String,
        posterUrl: String,
        mimeType: String,
        positionSecs: Double,
        subs: JSONArray?
    ): JSONObject {
        ensureCastInitialized(context)
        val router = mediaRouter ?: return JSONObject().put("ok", false).put("error", "MediaRouter unavailable")
        val route = chromecastRoutes[deviceId]
            ?: return JSONObject().put("ok", false).put("error", "Chromecast device not found. Rescan and retry.")

        mainHandler.post {
            try {
                router.selectRoute(route)
            } catch (e: Throwable) {
                Log.w(TAG, "selectRoute failed: ${e.message}")
            }
        }

        // Wait up to 8 seconds for CastSession to establish
        var session: CastSession? = null
        val deadline = System.currentTimeMillis() + 8000L
        while (System.currentTimeMillis() < deadline) {
            session = currentCastSession()
            if (session != null && session.isConnected && session.remoteMediaClient != null) break
            Thread.sleep(250)
        }
        val activeSession = session
        val remote = activeSession?.remoteMediaClient
            ?: return JSONObject().put("ok", false).put("error", "Timed out connecting to ${route.name}")

        val meta = MediaMetadata(MediaMetadata.MEDIA_TYPE_MOVIE).apply {
            putString(MediaMetadata.KEY_TITLE, title)
            if (subtitle.isNotBlank()) putString(MediaMetadata.KEY_SUBTITLE, subtitle)
            if (posterUrl.isNotBlank()) addImage(WebImage(Uri.parse(posterUrl)))
        }
        val tracks = mutableListOf<MediaTrack>()
        if (subs != null) {
            for (i in 0 until subs.length()) {
                val s = subs.optJSONObject(i) ?: continue
                val sUrl = s.optString("url", "").trim()
                if (sUrl.isEmpty()) continue
                val lang = s.optString("lang", "en").ifBlank { "en" }
                tracks.add(
                    MediaTrack.Builder((i + 1).toLong(), MediaTrack.TYPE_TEXT)
                        .setName(lang)
                        .setLanguage(lang)
                        .setSubtype(MediaTrack.SUBTYPE_SUBTITLES)
                        .setContentId(sUrl)
                        .setContentType("text/vtt")
                        .build()
                )
            }
        }

        val mediaInfo = MediaInfo.Builder(url)
            .setStreamType(MediaInfo.STREAM_TYPE_BUFFERED)
            .setContentType(mimeType)
            .setMetadata(meta)
            .setMediaTracks(tracks)
            .build()

        val loadReq = MediaLoadRequestData.Builder()
            .setMediaInfo(mediaInfo)
            .setAutoplay(true)
            .setCurrentTime((positionSecs * 1000.0).toLong())
            .build()

        mainHandler.post {
            try {
                remote.load(loadReq)
            } catch (e: Throwable) {
                lastError = e.message
                Log.w(TAG, "remote.load failed: ${e.message}")
            }
        }

        activeProtocol = "chromecast"
        activeDeviceId = deviceId
        activeDeviceName = route.name
        activeTitle = title
        activePaused = false
        activePositionSecs = positionSecs
        return JSONObject().put("ok", true)
    }

    private fun loadDlna(
        deviceId: String,
        url: String,
        title: String,
        mimeType: String,
        positionSecs: Double
    ): JSONObject {
        val loc = deviceId.removePrefix("dlna:")
        val dev = dlnaDevices[loc]
            ?: return JSONObject().put("ok", false).put("error", "Smart TV not found. Rescan and retry.")
        return try {
            val escapedUrl = escapeXml(url)
            val escapedTitle = escapeXml(title)
            val didl = """<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="0" parentID="-1" restricted="1"><dc:title>$escapedTitle</dc:title><upnp:class>object.item.videoItem</upnp:class><res protocolInfo="http-get:*:$mimeType:*">$escapedUrl</res></item></DIDL-Lite>"""
            sendSoap(
                dev.controlUrl,
                "SetAVTransportURI",
                """<u:SetAVTransportURI xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID><CurrentURI>$escapedUrl</CurrentURI><CurrentURIMetaData>${escapeXml(didl)}</CurrentURIMetaData></u:SetAVTransportURI>"""
            )
            sendSoap(
                dev.controlUrl,
                "Play",
                """<u:Play xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID><Speed>1</Speed></u:Play>"""
            )
            if (positionSecs > 2.0) {
                runCatching {
                    val hms = DlnaDiscoveryParser.formatHms(positionSecs)
                    sendSoap(
                        dev.controlUrl,
                        "Seek",
                        """<u:Seek xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>$hms</Target></u:Seek>"""
                    )
                }
            }
            activeProtocol = "dlna"
            activeDeviceId = deviceId
            activeDeviceName = dev.friendlyName
            activeTitle = title
            activePaused = false
            activePositionSecs = positionSecs
            JSONObject().put("ok", true)
        } catch (e: Throwable) {
            lastError = e.message ?: "DLNA playback failed"
            JSONObject().put("ok", false).put("error", lastError)
        }
    }

    private fun launchExternalCastApp(
        context: Context,
        appId: String,
        url: String,
        title: String,
        mimeType: String
    ): JSONObject {
        val pkg = when (appId) {
            "web_video_caster" -> "com.instantbits.cast.webvideo"
            "bubble_upnp" -> "com.bubblesoft.android.bubbleupnp"
            "localcast" -> "de.stefanpledl.localcast"
            "vlc" -> "org.videolan.vlc"
            else -> null
        }
        return try {
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(Uri.parse(url), if (mimeType.startsWith("video/")) mimeType else "video/*")
                if (title.isNotBlank()) putExtra("title", title)
                if (pkg != null) setPackage(pkg)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val target = if (pkg == null) Intent.createChooser(intent, "Cast video with") else intent
            target.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(target)
            JSONObject().put("ok", true)
        } catch (e: Throwable) {
            JSONObject().put("ok", false).put("error", e.message ?: "Failed to launch external cast app")
        }
    }

    fun command(action: String, value: Any?): JSONObject {
        val proto = activeProtocol ?: return JSONObject().put("ok", false).put("error", "Not casting")
        return when (proto) {
            "chromecast" -> {
                val remote = currentCastSession()?.remoteMediaClient
                mainHandler.post {
                    when (action) {
                        "play" -> {
                            remote?.play()
                            activePaused = false
                        }
                        "pause" -> {
                            remote?.pause()
                            activePaused = true
                        }
                        "seek" -> {
                            val secs = (value as? Number)?.toDouble() ?: return@post
                            remote?.seek(
                                MediaSeekOptions.Builder()
                                    .setPosition((secs.coerceAtLeast(0.0) * 1000.0).toLong())
                                    .build()
                            )
                            activePositionSecs = secs
                        }
                        "stop", "disconnect" -> {
                            remote?.stop()
                            castContext?.sessionManager?.endCurrentSession(true)
                            clearActiveState()
                        }
                    }
                }
                JSONObject().put("ok", true)
            }
            "dlna" -> {
                val dev = activeDeviceId?.removePrefix("dlna:")?.let { dlnaDevices[it] }
                    ?: return JSONObject().put("ok", false).put("error", "DLNA device disconnected")
                try {
                    when (action) {
                        "play" -> {
                            sendSoap(dev.controlUrl, "Play", """<u:Play xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID><Speed>1</Speed></u:Play>""")
                            activePaused = false
                        }
                        "pause" -> {
                            sendSoap(dev.controlUrl, "Pause", """<u:Pause xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID></u:Pause>""")
                            activePaused = true
                        }
                        "seek" -> {
                            val secs = (value as? Number)?.toDouble() ?: 0.0
                            val hms = DlnaDiscoveryParser.formatHms(secs)
                            sendSoap(dev.controlUrl, "Seek", """<u:Seek xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>$hms</Target></u:Seek>""")
                            activePositionSecs = secs
                        }
                        "stop", "disconnect" -> {
                            runCatching {
                                sendSoap(dev.controlUrl, "Stop", """<u:Stop xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID></u:Stop>""")
                            }
                            clearActiveState()
                        }
                    }
                    JSONObject().put("ok", true)
                } catch (e: Throwable) {
                    JSONObject().put("ok", false).put("error", e.message ?: "DLNA command failed")
                }
            }
            else -> JSONObject().put("ok", false)
        }
    }

    private fun clearActiveState() {
        activeProtocol = null
        activeDeviceId = null
        activeDeviceName = null
        activeTitle = null
        activePaused = false
        activePositionSecs = 0.0
        activeDurationSecs = 0.0
    }

    private fun currentCastSession(): CastSession? {
        var session: CastSession? = null
        val latch = CountDownLatch(1)
        mainHandler.post {
            try {
                session = castContext?.sessionManager?.currentCastSession
            } catch (_: Throwable) {
            } finally {
                latch.countDown()
            }
        }
        latch.await(1500, TimeUnit.MILLISECONDS)
        return session
    }

    private fun sendSoap(controlUrl: String, action: String, bodyInner: String): String {
        val envelope = """<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>$bodyInner</s:Body></s:Envelope>"""
        val req = Request.Builder()
            .url(controlUrl)
            .header("SOAPACTION", "\"urn:schemas-upnp-org:service:AVTransport:1#$action\"")
            .post(envelope.toRequestBody("text/xml; charset=utf-8".toMediaType()))
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("SOAP $action HTTP ${resp.code}")
            }
            return text
        }
    }

    private fun escapeXml(input: String): String {
        return input
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&apos;")
    }
}
