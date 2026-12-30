package dev.openstream.mobile

import android.app.Activity
import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.graphics.drawable.Icon
import android.media.AudioManager
import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.util.Rational
import android.view.View
import android.view.WindowManager
import android.webkit.WebView
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import okhttp3.OkHttpClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.lang.ref.WeakReference
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.abs
import kotlin.math.roundToInt

/** Pure helper for clamping PiP aspect ratios to Android's valid range [100/239, 239/100]. */
object PipRatioHelper {
    private const val MIN_RATIO = 100.0 / 239.0
    private const val MAX_RATIO = 239.0 / 100.0

    fun clamp(width: Int, height: Int): Pair<Int, Int> {
        if (width <= 0 || height <= 0) return 16 to 9
        val ratio = width.toDouble() / height.toDouble()
        return when {
            !ratio.isFinite() || ratio <= 0.0 -> 16 to 9
            ratio < MIN_RATIO -> 100 to 239
            ratio > MAX_RATIO -> 239 to 100
            else -> width to height
        }
    }
}

/**
 * Singleton Media3 ExoPlayer controller mounted behind Tauri's transparent WebView.
 * Provides hardware 4K/HDR decoding with fallback, HLS/DASH/progressive streaming via cs-proxy,
 * track switching, external subtitles, lazy 5-band Equalizer, LoudnessEnhancer Night Mode, and PiP.
 */
@UnstableApi
object AndroidNativePlayer {
    const val ACTION_PIP_CONTROL = "dev.openstream.mobile.PIP_CONTROL"
    const val EXTRA_CONTROL_TYPE = "control_type"
    const val PIP_REWIND = 1
    const val PIP_PLAY_PAUSE = 2
    const val PIP_FORWARD = 3

    private const val SNAPSHOT_INTERVAL_MS = 150L
    private val mainHandler = Handler(Looper.getMainLooper())
    private val sessionGen = AtomicLong(0)
    private var activityRef: WeakReference<Activity>? = null
    private var webViewRef: WeakReference<WebView>? = null
    private var playerView: PlayerView? = null
    private var exoPlayer: ExoPlayer? = null
    private var equalizer: Equalizer? = null
    private var loudnessEnhancer: LoudnessEnhancer? = null

    @Volatile
    private var active: Boolean = false
    @Volatile
    private var minimizedInApp: Boolean = false
    @Volatile
    var autoPipEnabled: Boolean = true
        private set
    @Volatile
    private var videoWidth: Int = 16
    @Volatile
    private var videoHeight: Int = 9
    @Volatile
    private var enteringPip: Boolean = false
    @Volatile
    private var lastError: String? = null
    @Volatile
    private var eofReached: Boolean = false
    @Volatile
    private var videoReady: Boolean = false
    @Volatile
    private var cachedSnapshotJson: String = emptySnapshot()

    private var currentHeaders: Map<String, String> = emptyMap()
    private var externalSubCount: Int = 0
    private var currentAudioDelayMs: Int = 0
    private var currentSubDelayMs: Int = 0
    private var currentNightMode: Boolean = false
    private var currentVolumeBoostPercent: Int = 100
    @Volatile
    private var keepPlayingInBackground: Boolean = false
    private var currentEqBands: List<Double> = emptyList()
    private var lastVolume: Float = 1.0f
    private var currentAudioSessionId: Int = C.AUDIO_SESSION_ID_UNSET
    private var brightnessOverridePct: Double? = null

    private val trackIdMap = mutableMapOf<Long, Pair<Int, Int>>() // trackId -> (groupIndex, trackIndex)
    private var audioTracksJson = JSONArray()
    private var subTracksJson = JSONArray()
    private var videoTracksJson = JSONArray()
    private var selectedAid: Long? = null
    private var selectedSid: Long? = null
    private var selectedVid: Long? = null
    private var videoCodec: String? = null

    private val snapshotTicker = object : Runnable {
        override fun run() {
            if (!active || exoPlayer == null) return
            updateSnapshotOnMain()
            mainHandler.postDelayed(this, SNAPSHOT_INTERVAL_MS)
        }
    }

    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .followRedirects(true)
            .followSslRedirects(true)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build()
    }

    fun attach(activity: Activity, view: PlayerView, webView: WebView?) {
        activityRef = WeakReference(activity)
        playerView = view
        webViewRef = webView?.let { WeakReference(it) }
        webView?.setBackgroundColor(Color.TRANSPARENT)
        if (!active) {
            view.visibility = View.GONE
        }
        view.useController = false
        view.setKeepContentOnPlayerReset(false)
        view.setShutterBackgroundColor(Color.BLACK)
    }

    fun getActivity(): Activity? = activityRef?.get()

    fun open(req: JSONObject) {
        val url = req.optString("url", "").trim()
        if (url.isEmpty()) throw IllegalArgumentException("Stream URL is empty")

        val startSecs = req.optDouble("startSecs", 0.0).takeIf { it.isFinite() && it > 0.5 } ?: 0.0
        val volume = req.optDouble("volume", 100.0).takeIf { it.isFinite() } ?: 100.0
        val muted = req.optBoolean("muted", false)
        val speed = req.optDouble("playbackRate", 1.0).takeIf { it.isFinite() } ?: 1.0
        val resizeMode = req.optString("resizeMode", "contain")
        val softwareDecoding = req.optBoolean("softwareDecoding", false)
        val autoRotateVideo = req.optBoolean("autoRotateVideo", false)
        val bufferLengthSecs = req.optInt("videoBufferLengthSecs", 45).coerceIn(15, 180)
        val bufferRamMb = req.optInt("videoBufferRamMb", 64).coerceIn(0, 256)
        currentAudioDelayMs = req.optInt("audioDelayMs", 0)
        currentNightMode = req.optBoolean("audioNightMode", false)
        currentVolumeBoostPercent = req.optInt("volumeBoostPercent", 100).coerceIn(100, 300)
        keepPlayingInBackground = req.optBoolean("keepPlayingInBackground", false)
        currentEqBands = parseEqBands(req.optJSONArray("audioEqBands"))

        val headersMap = mutableMapOf<String, String>()
        req.optJSONObject("headers")?.let { hdrObj ->
            val keys = hdrObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val v = hdrObj.optString(k, "")
                if (v.isNotEmpty()) headersMap[k] = v
            }
        }
        val referer = req.optString("referer", "").trim()
        if (referer.isNotEmpty() && headersMap.keys.none { it.equals("referer", true) }) {
            headersMap["Referer"] = referer
        }
        currentHeaders = headersMap

        val subConfigs = mutableListOf<MediaItem.SubtitleConfiguration>()
        req.optJSONArray("subtitles")?.let { subsArr ->
            for (i in 0 until subsArr.length()) {
                val s = subsArr.optJSONObject(i) ?: continue
                val subUrl = s.optString("url", "").trim()
                if (subUrl.isEmpty()) continue
                val lang = s.optString("lang", "en").ifBlank { "en" }
                val label = s.optString("title", lang).ifBlank { lang }
                val selected = s.optBoolean("selected", false)
                val mime = when {
                    subUrl.contains(".vtt", true) || subUrl.contains("/subtitle/", true) -> MimeTypes.TEXT_VTT
                    subUrl.contains(".srt", true) -> MimeTypes.APPLICATION_SUBRIP
                    subUrl.contains(".ass", true) || subUrl.contains(".ssa", true) -> MimeTypes.TEXT_SSA
                    else -> MimeTypes.TEXT_VTT
                }
                val builder = MediaItem.SubtitleConfiguration.Builder(Uri.parse(subUrl))
                    .setMimeType(mime)
                    .setLanguage(lang)
                    .setLabel(label)
                if (selected) {
                    builder.setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                }
                subConfigs.add(builder.build())
            }
        }
        externalSubCount = subConfigs.size

        // Synchronously mark active & seed snapshot so the Rust poll thread never exits on tick #1
        val gen = sessionGen.incrementAndGet()
        active = true
        minimizedInApp = false
        lastError = null
        eofReached = false
        videoReady = false
        lastVolume = (volume / 100.0).coerceIn(0.0, 1.5).toFloat()
        cachedSnapshotJson = initialActiveSnapshot(startSecs, volume, muted, speed)

        mainHandler.post {
            if (sessionGen.get() != gen) return@post
            try {
                releaseInternal()
                val act = activityRef?.get() ?: return@post
                (act as? MainActivity)?.ensureMedia3UnderlayAttached()
                val pv = playerView ?: return@post

                val okHttpFactory = OkHttpDataSource.Factory(httpClient)
                if (currentHeaders.isNotEmpty()) {
                    okHttpFactory.setDefaultRequestProperties(currentHeaders)
                }
                val dsFactory = DefaultDataSource.Factory(act, okHttpFactory)
                val isLocalFile =
                    url.startsWith("/") || url.startsWith("file://", ignoreCase = true)
                val extractorsFactory = if (isLocalFile) {
                    val baseExtractorsFactory = DefaultExtractorsFactory()
                        .setConstantBitrateSeekingEnabled(true)
                        .setConstantBitrateSeekingAlwaysEnabled(true)
                        .setTsExtractorTimestampSearchBytes(2_000_000)
                        .setTsExtractorFlags(
                            DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES or
                                DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS
                        )
                    MatroskaSeekExtractorsFactory(dsFactory, baseExtractorsFactory)
                } else {
                    DefaultExtractorsFactory()
                        .setConstantBitrateSeekingEnabled(true)
                }
                val renderersFactory = DefaultRenderersFactory(act)
                    .setEnableDecoderFallback(true)
                    .setExtensionRendererMode(
                        if (softwareDecoding) DefaultRenderersFactory.EXTENSION_RENDERER_MODE_OFF
                        else DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
                    )
                val maxBufMs = (bufferLengthSecs * 1000).coerceIn(15_000, 180_000)
                val minBufMs = (maxBufMs / 4).coerceIn(3_500, 15_000)
                val loadControlBuilder = DefaultLoadControl.Builder()
                    .setBufferDurationsMs(minBufMs, maxBufMs, 250, 900)
                if (bufferRamMb > 0) {
                    loadControlBuilder.setTargetBufferBytes(bufferRamMb * 1024 * 1024)
                }
                val loadControl = loadControlBuilder.build()
                val audioAttrs = AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                    .build()
                val player = ExoPlayer.Builder(act, renderersFactory)
                    .setMediaSourceFactory(DefaultMediaSourceFactory(dsFactory, extractorsFactory))
                    .setLoadControl(loadControl)
                    .setAudioAttributes(audioAttrs, true)
                    .build()

                exoPlayer = player
                player.setSeekParameters(SeekParameters.CLOSEST_SYNC)
                pv.setKeepContentOnPlayerReset(false)
                pv.setShutterBackgroundColor(Color.BLACK)
                pv.player = player
                pv.visibility = View.VISIBLE
                applyResizeMode(pv, resizeMode)

                // Reveal native video layer behind Tauri WebView
                webViewRef?.get()?.setBackgroundColor(Color.TRANSPARENT)
                act.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                Log.i(
                    "AndroidNativePlayer",
                    "Opening ExoPlayer url=$url startSecs=$startSecs " +
                        "pvAttached=${pv.isAttachedToWindow} pvSize=${pv.width}x${pv.height} " +
                        "webView=${webViewRef?.get() != null}"
                )

                active = true
                lastError = null
                eofReached = false
                videoReady = false
                videoCodec = null
                currentAudioSessionId = player.audioSessionId

                player.addListener(object : Player.Listener {
                    override fun onRenderedFirstFrame() {
                        videoReady = true
                        Log.i(
                            "AndroidNativePlayer",
                            "First video frame rendered! duration=${player.duration}ms"
                        )
                        updateSnapshotOnMain()
                    }

                    override fun onTracksChanged(tracks: Tracks) {
                        logTracksSummary(tracks, player.isCurrentMediaItemSeekable)
                        rebuildTrackLists(tracks)
                        updateSnapshotOnMain()
                    }

                    override fun onIsPlayingChanged(isPlaying: Boolean) {
                        Log.i(
                            "AndroidNativePlayer",
                            "isPlaying=$isPlaying state=${player.playbackState} pos=${player.currentPosition}ms"
                        )
                        updatePipParams()
                        updateSnapshotOnMain()
                    }

                    override fun onPlaybackStateChanged(playbackState: Int) {
                        Log.i(
                            "AndroidNativePlayer",
                            "Playback state=$playbackState duration=${player.duration}ms " +
                                "pos=${player.currentPosition}ms isSeekable=${player.isCurrentMediaItemSeekable}"
                        )
                        if (playbackState == Player.STATE_ENDED) {
                            eofReached = true
                        } else if (playbackState == Player.STATE_READY) {
                            eofReached = false
                        }
                        updatePipParams()
                        updateSnapshotOnMain()
                    }

                    override fun onVideoSizeChanged(videoSize: VideoSize) {
                        if (videoSize.width > 0 && videoSize.height > 0) {
                            videoReady = true
                            videoWidth = videoSize.width
                            videoHeight = videoSize.height
                            if (autoRotateVideo) {
                                val nextMode = if (videoSize.height > videoSize.width) "portrait" else "landscape"
                                setOrientationMode(nextMode)
                            }
                            Log.i(
                                "AndroidNativePlayer",
                                "Video size=${videoSize.width}x${videoSize.height}"
                            )
                            updatePipParams()
                            updateSnapshotOnMain()
                        }
                    }

                    override fun onAudioSessionIdChanged(audioSessionId: Int) {
                        currentAudioSessionId = audioSessionId
                        if (needsAudioFx()) {
                            attachAndApplyAudioFx(audioSessionId)
                        }
                    }

                    override fun onPlayerError(error: PlaybackException) {
                        lastError = error.localizedMessage ?: error.errorCodeName
                        Log.e("AndroidNativePlayer", "ExoPlayer error: $lastError", error)
                        updateSnapshotOnMain()
                    }
                })

                val mediaUri = when {
                    url.startsWith("/") -> Uri.fromFile(File(url))
                    url.startsWith("file://", ignoreCase = true) -> Uri.parse(url)
                    else -> Uri.parse(url)
                }
                val mediaItemBuilder = MediaItem.Builder()
                    .setUri(mediaUri)
                    .setSubtitleConfigurations(subConfigs)
                if (!url.startsWith("/") && !url.startsWith("file://", ignoreCase = true)) {
                    if (url.contains(".m3u8", true) || url.contains("playlist", true)) {
                        mediaItemBuilder.setMimeType(MimeTypes.APPLICATION_M3U8)
                    } else if (url.contains(".mpd", true)) {
                        mediaItemBuilder.setMimeType(MimeTypes.APPLICATION_MPD)
                    }
                }

                player.setMediaItem(mediaItemBuilder.build(), (startSecs * 1000.0).toLong())
                player.volume = if (muted) 0f else lastVolume
                player.playbackParameters = PlaybackParameters(speed.coerceIn(0.25, 4.0).toFloat())
                player.playWhenReady = true
                player.prepare()
                if (needsAudioFx()) {
                    attachAndApplyAudioFx(player.audioSessionId)
                }
                updatePipParams()
                updateSnapshotOnMain()
                mainHandler.removeCallbacks(snapshotTicker)
                mainHandler.postDelayed(snapshotTicker, SNAPSHOT_INTERVAL_MS)
            } catch (t: Throwable) {
                lastError = t.message ?: "Failed to start ExoPlayer"
                Log.e("AndroidNativePlayer", "Open error", t)
                updateSnapshotOnMain()
            }
        }
    }

    fun command(action: String, value: Any?) {
        Log.i("AndroidNativePlayer", "Command action=$action value=$value")
        mainHandler.post {
            val player = exoPlayer ?: return@post
            when (action) {
                "play" -> player.playWhenReady = true
                "pause" -> player.playWhenReady = false
                "toggle_pause" -> player.playWhenReady = !player.playWhenReady
                "seek" -> {
                    val secs = toDouble(value) ?: return@post
                    val targetMs = (secs.coerceAtLeast(0.0) * 1000.0).toLong()
                    Log.i(
                        "AndroidNativePlayer",
                        "Seeking to ${targetMs}ms (isSeekable=${player.isCurrentMediaItemSeekable}, duration=${player.duration}ms, cur=${player.currentPosition}ms)"
                    )
                    player.seekTo(targetMs)
                }
                "seek_relative" -> {
                    val delta = toDouble(value) ?: return@post
                    val target = (player.currentPosition + (delta * 1000.0).toLong()).coerceAtLeast(0L)
                    Log.i(
                        "AndroidNativePlayer",
                        "Relative seek delta=${delta}s -> ${target}ms (isSeekable=${player.isCurrentMediaItemSeekable}, duration=${player.duration}ms)"
                    )
                    player.seekTo(target)
                }
                "set_volume" -> {
                    val vol = toDouble(value) ?: return@post
                    lastVolume = (vol / 100.0).coerceIn(0.0, 1.5).toFloat()
                    player.volume = lastVolume
                }
                "set_system_volume" -> {
                    val pct = (toDouble(value) ?: return@post).coerceIn(0.0, 100.0)
                    val act = activityRef?.get() ?: return@post
                    try {
                        val am = act.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                        if (am != null) {
                            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
                            val target = ((pct / 100.0) * max).roundToInt().coerceIn(0, max)
                            am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
                        }
                    } catch (e: Throwable) {
                        Log.w("AndroidNativePlayer", "set_system_volume failed: ${e.message}")
                    }
                }
                "set_brightness" -> {
                    val pct = (toDouble(value) ?: return@post).coerceIn(0.0, 100.0)
                    brightnessOverridePct = pct
                    val act = activityRef?.get() ?: return@post
                    try {
                        val level = (0.02f + (pct / 100.0).toFloat() * 0.98f).coerceIn(0.02f, 1.0f)
                        act.window.attributes = act.window.attributes.apply {
                            screenBrightness = level
                        }
                    } catch (e: Throwable) {
                        Log.w("AndroidNativePlayer", "set_brightness failed: ${e.message}")
                    }
                }
                "set_mute", "set_muted" -> {
                    val muted = value as? Boolean ?: false
                    player.volume = if (muted) 0f else lastVolume
                }
                "set_speed" -> {
                    val speed = toDouble(value) ?: return@post
                    player.playbackParameters = PlaybackParameters(speed.coerceIn(0.25, 4.0).toFloat())
                }
                "set_resize_mode" -> {
                    val mode = value?.toString() ?: "contain"
                    playerView?.let { applyResizeMode(it, mode) }
                }
                "set_audio_track" -> selectTrack(player, C.TRACK_TYPE_AUDIO, value)
                "set_subtitle_track" -> selectTrack(player, C.TRACK_TYPE_TEXT, value)
                "set_video_track" -> selectTrack(player, C.TRACK_TYPE_VIDEO, value)
                "set_sub_delay" -> {
                    currentSubDelayMs = ((toDouble(value) ?: 0.0) * 1000.0).roundToInt()
                }
                "add_subtitle" -> {
                    val obj = value as? JSONObject
                    Log.i(
                        "AndroidNativePlayer",
                        "add_subtitle noted (lang=${obj?.optString("lang")})"
                    )
                }
                "set_audio_delay" -> {
                    currentAudioDelayMs = ((toDouble(value) ?: 0.0) * 1000.0).roundToInt()
                }
                "set_audio_filters" -> {
                    val obj = value as? JSONObject
                    if (obj != null) {
                        currentNightMode = obj.optBoolean("nightMode", currentNightMode)
                        currentEqBands = parseEqBands(obj.optJSONArray("eqBands"))
                        applyAudioFx()
                    }
                }
                "set_volume_boost" -> {
                    val pct = (toDouble(value) ?: 100.0).roundToInt().coerceIn(100, 300)
                    currentVolumeBoostPercent = pct
                    applyAudioFx()
                }
                "set_background_playback" -> {
                    keepPlayingInBackground = (value as? Boolean) == true
                }
                "set_minimized" -> {
                    val mini = (value as? Boolean) == true
                    minimizedInApp = mini
                    playerView?.visibility = if (mini) View.INVISIBLE else View.VISIBLE
                    updatePipParams()
                }
            }
            updateSnapshotOnMain()
        }
    }

    fun pauseIfBackgrounded() {
        if (keepPlayingInBackground) return
        mainHandler.post {
            if (active && !enteringPip && !keepPlayingInBackground) {
                exoPlayer?.playWhenReady = false
                updatePipParams()
                updateSnapshotOnMain()
            }
        }
    }

    fun isActive(): Boolean = active

    fun isActiveAndPlaying(): Boolean = active && (exoPlayer?.playWhenReady == true) && !eofReached

    fun shouldAutoEnterPip(): Boolean = autoPipEnabled && active && !eofReached && !minimizedInApp

    fun isEnteringPip(): Boolean = enteringPip

    fun onPipModeChanged(inPip: Boolean) {
        enteringPip = false
        if (inPip) {
            updatePipParams()
        }
    }

    fun setAutoPipEnabled(enabled: Boolean) {
        autoPipEnabled = enabled
        updatePipParams()
    }

    fun setOrientationMode(mode: String) {
        val act = activityRef?.get() ?: return
        mainHandler.post {
            act.requestedOrientation = when (mode.lowercase()) {
                "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
        }
    }

    fun close() {
        sessionGen.incrementAndGet()
        active = false
        minimizedInApp = false
        enteringPip = false
        videoWidth = 16
        videoHeight = 9
        cachedSnapshotJson = emptySnapshot()
        mainHandler.post {
            mainHandler.removeCallbacks(snapshotTicker)
            releaseInternal()
            updatePipParams()
        }
    }

    fun getStateSnapshot(): String = cachedSnapshotJson

    fun setFullscreen(enabled: Boolean) {
        val act = activityRef?.get() ?: return
        mainHandler.post {
            val controller = WindowInsetsControllerCompat(act.window, act.window.decorView)
            if (enabled) {
                act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                controller.systemBarsBehavior =
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                controller.hide(WindowInsetsCompat.Type.systemBars())
            } else {
                act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                controller.show(WindowInsetsCompat.Type.systemBars())
                (act as? MainActivity)?.reapplySafeAreaInsets()
            }
        }
    }

    fun buildPipParams(context: Context): PictureInPictureParams {
        val (rw, rh) = PipRatioHelper.clamp(videoWidth, videoHeight)
        val isPlaying = exoPlayer?.playWhenReady == true && !eofReached

        val actions = ArrayList<RemoteAction>(3)
        actions.add(
            buildPipAction(
                context,
                R.drawable.ic_pip_rewind,
                "Rewind 10s",
                "Rewind 10 seconds",
                PIP_REWIND
            )
        )
        actions.add(
            buildPipAction(
                context,
                if (isPlaying) R.drawable.ic_pip_pause else R.drawable.ic_pip_play,
                if (isPlaying) "Pause" else "Play",
                if (isPlaying) "Pause playback" else "Resume playback",
                PIP_PLAY_PAUSE
            )
        )
        actions.add(
            buildPipAction(
                context,
                R.drawable.ic_pip_forward,
                "Forward 10s",
                "Forward 10 seconds",
                PIP_FORWARD
            )
        )

        val builder = PictureInPictureParams.Builder()
            .setAspectRatio(Rational(rw, rh))
            .setActions(actions)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setAutoEnterEnabled(shouldAutoEnterPip() && isPlaying)
            builder.setSeamlessResizeEnabled(true)
        }
        return builder.build()
    }

    private fun buildPipAction(
        context: Context,
        iconRes: Int,
        title: String,
        contentDescription: String,
        controlType: Int
    ): RemoteAction {
        val intent = Intent(ACTION_PIP_CONTROL).apply {
            setPackage(context.packageName)
            putExtra(EXTRA_CONTROL_TYPE, controlType)
        }
        val pi = PendingIntent.getBroadcast(
            context,
            controlType,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return RemoteAction(Icon.createWithResource(context, iconRes), title, contentDescription, pi)
    }

    fun updatePipParams() {
        val act = activityRef?.get() ?: return
        mainHandler.post {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    act.setPictureInPictureParams(buildPipParams(act))
                }
            } catch (e: Throwable) {
                Log.w("AndroidNativePlayer", "updatePipParams failed: ${e.message}")
            }
        }
    }

    fun enterPip(): Boolean {
        val act = activityRef?.get() ?: return false
        return try {
            enteringPip = true
            val params = buildPipParams(act)
            act.runOnUiThread {
                try {
                    val ok = act.enterPictureInPictureMode(params)
                    if (!ok) enteringPip = false
                } catch (e: Throwable) {
                    enteringPip = false
                    Log.w("AndroidNativePlayer", "PiP failed: ${e.message}")
                }
            }
            mainHandler.postDelayed({ enteringPip = false }, 1500L)
            true
        } catch (_: Throwable) {
            enteringPip = false
            false
        }
    }

    private fun needsAudioFx(): Boolean =
        currentNightMode || currentVolumeBoostPercent > 100 || currentEqBands.any { abs(it) >= 0.05 }

    private fun releaseInternal() {
        mainHandler.removeCallbacks(snapshotTicker)
        releaseAudioFx()
        exoPlayer?.release()
        exoPlayer = null
        playerView?.let { pv ->
            pv.setKeepContentOnPlayerReset(false)
            pv.setShutterBackgroundColor(Color.BLACK)
            pv.player = null
            pv.visibility = View.GONE
        }
        brightnessOverridePct = null
        activityRef?.get()?.let { act ->
            act.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            try {
                act.window.attributes = act.window.attributes.apply {
                    screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
                }
            } catch (_: Throwable) {
            }
        }
        webViewRef?.get()?.setBackgroundColor(Color.TRANSPARENT)
        trackIdMap.clear()
        audioTracksJson = JSONArray()
        subTracksJson = JSONArray()
        videoTracksJson = JSONArray()
        selectedAid = null
        selectedSid = null
        selectedVid = null
        currentAudioSessionId = C.AUDIO_SESSION_ID_UNSET
    }

    private fun releaseAudioFx() {
        try {
            equalizer?.release()
        } catch (_: Throwable) {
        }
        equalizer = null
        try {
            loudnessEnhancer?.release()
        } catch (_: Throwable) {
        }
        loudnessEnhancer = null
    }

    private fun attachAndApplyAudioFx(audioSessionId: Int) {
        if (audioSessionId == C.AUDIO_SESSION_ID_UNSET || audioSessionId == 0) return
        if ((currentNightMode || currentVolumeBoostPercent > 100) && loudnessEnhancer == null) {
            try {
                loudnessEnhancer = LoudnessEnhancer(audioSessionId)
            } catch (_: Throwable) {
                loudnessEnhancer = null
            }
        }
        if (currentEqBands.any { abs(it) >= 0.05 } && equalizer == null) {
            try {
                equalizer = Equalizer(0, audioSessionId).apply { enabled = true }
            } catch (_: Throwable) {
                equalizer = null
            }
        }
        applyAudioFxValues()
    }

    private fun applyAudioFx() {
        if (!needsAudioFx()) {
            releaseAudioFx()
            return
        }
        val sid = exoPlayer?.audioSessionId ?: currentAudioSessionId
        attachAndApplyAudioFx(sid)
    }

    private fun applyAudioFxValues() {
        try {
            loudnessEnhancer?.let { le ->
                val boostMb = ((currentVolumeBoostPercent - 100) * 12).coerceIn(0, 2400)
                val nightMb = if (currentNightMode) 650 else 0
                val totalGain = maxOf(boostMb, nightMb)
                le.setTargetGain(totalGain)
                le.enabled = totalGain > 0
            }
        } catch (_: Throwable) {
        }
        try {
            equalizer?.let { eq ->
                val numBands = eq.numberOfBands.toInt()
                val range = eq.bandLevelRange
                if (numBands > 0 && currentEqBands.isNotEmpty()) {
                    for (b in 0 until numBands) {
                        val srcIdx = ((b.toDouble() / numBands.coerceAtLeast(1)) * currentEqBands.size)
                            .toInt()
                            .coerceIn(0, currentEqBands.lastIndex)
                        val db = currentEqBands[srcIdx]
                        val mb = (db * 100.0).roundToInt().coerceIn(range[0].toInt(), range[1].toInt()).toShort()
                        eq.setBandLevel(b.toShort(), mb)
                    }
                }
            }
        } catch (_: Throwable) {
        }
    }

    private fun selectTrack(player: ExoPlayer, type: Int, value: Any?) {
        val rawStr = value?.toString()?.trim()?.lowercase()
        val builder = player.trackSelectionParameters.buildUpon()
        if (value == null || rawStr == "null" || rawStr == "off" || rawStr == "no" || rawStr == "0") {
            builder.setTrackTypeDisabled(type, type == C.TRACK_TYPE_TEXT)
            builder.clearOverridesOfType(type)
            player.trackSelectionParameters = builder.build()
            return
        }
        if (rawStr == "auto") {
            builder.setTrackTypeDisabled(type, false)
            builder.clearOverridesOfType(type)
            player.trackSelectionParameters = builder.build()
            return
        }
        val targetId = toDouble(value)?.toLong() ?: return
        val pair = trackIdMap[targetId] ?: return
        val groups = player.currentTracks.groups
        if (pair.first in groups.indices) {
            val group = groups[pair.first]
            builder.setTrackTypeDisabled(type, false)
            builder.setOverrideForType(
                androidx.media3.common.TrackSelectionOverride(group.mediaTrackGroup, pair.second)
            )
            player.trackSelectionParameters = builder.build()
        }
    }

    private fun logTracksSummary(tracks: Tracks, isSeekable: Boolean) {
        val summary = buildString {
            append("Tracks (seekable=$isSeekable, groups=${tracks.groups.size}): ")
            for (group in tracks.groups) {
                val typeName = when (group.type) {
                    C.TRACK_TYPE_VIDEO -> "V"
                    C.TRACK_TYPE_AUDIO -> "A"
                    C.TRACK_TYPE_TEXT -> "T"
                    else -> "O"
                }
                for (i in 0 until group.length) {
                    val fmt = group.getTrackFormat(i)
                    val mime = fmt.sampleMimeType ?: fmt.codecs ?: "?"
                    val dim = if (fmt.width > 0) " ${fmt.width}x${fmt.height}" else ""
                    append("[$typeName:$mime$dim sup=${group.isTrackSupported(i)} sel=${group.isTrackSelected(i)}] ")
                }
            }
        }
        Log.i("AndroidNativePlayer", summary)
    }

    private fun rebuildTrackLists(tracks: Tracks) {
        trackIdMap.clear()
        val aArr = JSONArray()
        val sArr = JSONArray()
        val vArr = JSONArray()
        var nextId = 1L
        selectedAid = null
        selectedSid = null
        selectedVid = null
        videoCodec = null

        for ((gIdx, group) in tracks.groups.withIndex()) {
            val type = group.type
            for (tIdx in 0 until group.length) {
                val fmt = group.getTrackFormat(tIdx)
                val selected = group.isTrackSelected(tIdx)
                val id = nextId++
                trackIdMap[id] = gIdx to tIdx

                val obj = JSONObject()
                obj.put("id", id)
                obj.put("title", fmt.label ?: JSONObject.NULL)
                obj.put("lang", fmt.language ?: JSONObject.NULL)
                obj.put("codec", fmt.codecs ?: fmt.sampleMimeType ?: JSONObject.NULL)
                obj.put("channels", if (fmt.channelCount > 0) fmt.channelCount else JSONObject.NULL)
                obj.put("width", if (fmt.width > 0) fmt.width else JSONObject.NULL)
                obj.put("height", if (fmt.height > 0) fmt.height else JSONObject.NULL)
                obj.put("selected", selected)
                obj.put("external", false)

                when (type) {
                    C.TRACK_TYPE_AUDIO -> {
                        obj.put("trackType", "audio")
                        aArr.put(obj)
                        if (selected) selectedAid = id
                    }
                    C.TRACK_TYPE_TEXT -> {
                        obj.put("trackType", "sub")
                        sArr.put(obj)
                        if (selected) selectedSid = id
                    }
                    C.TRACK_TYPE_VIDEO -> {
                        obj.put("trackType", "video")
                        vArr.put(obj)
                        if (selected) {
                            selectedVid = id
                            videoCodec = fmt.sampleMimeType ?: fmt.codecs
                        }
                    }
                }
            }
        }
        audioTracksJson = aArr
        subTracksJson = sArr
        videoTracksJson = vArr
    }

    private fun applyResizeMode(pv: PlayerView, mode: String) {
        pv.resizeMode = when (mode.lowercase()) {
            "cover" -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
            "fill" -> AspectRatioFrameLayout.RESIZE_MODE_FILL
            else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
        }
    }

    private fun updateSnapshotOnMain() {
        val player = exoPlayer
        if (player == null || !active) {
            cachedSnapshotJson = emptySnapshot()
            return
        }
        val posSecs = (player.currentPosition.coerceAtLeast(0L)) / 1000.0
        val durMs = player.duration
        val durSecs = if (durMs != C.TIME_UNSET && durMs > 0) durMs / 1000.0 else 0.0
        val bufSecs = (player.bufferedPosition.coerceAtLeast(0L)) / 1000.0
        val buffering = player.playbackState == Player.STATE_BUFFERING
        val obj = JSONObject()
        obj.put("active", true)
        obj.put("paused", !player.playWhenReady)
        obj.put("pausedForCache", buffering)
        obj.put("bufferingPercent", player.bufferedPercentage.toDouble())
        obj.put("timePos", posSecs)
        obj.put("duration", durSecs)
        obj.put("bufferedEnd", bufSecs)
        obj.put("volume", (player.volume * 100.0))
        obj.put("muted", player.volume <= 0.001f)
        obj.put("speed", player.playbackParameters.speed.toDouble())
        obj.put("eofReached", eofReached)
        obj.put("audioTracks", audioTracksJson)
        obj.put("subtitleTracks", subTracksJson)
        obj.put("videoTracks", videoTracksJson)
        obj.put("chapters", JSONArray())
        obj.put("selectedAid", selectedAid ?: JSONObject.NULL)
        obj.put("selectedSid", selectedSid ?: JSONObject.NULL)
        obj.put("selectedVid", selectedVid ?: JSONObject.NULL)
        obj.put("videoReady", videoReady)
        obj.put("videoCodec", videoCodec ?: JSONObject.NULL)
        obj.put("hwdecCurrent", "mediacodec")
        obj.put("videoPixelFormat", JSONObject.NULL)
        obj.put("demuxerCacheBytes", ((bufSecs - posSecs).coerceAtLeast(0.0) * 512_000.0).toLong())
        obj.put("systemVolume", readSystemVolumePct())
        obj.put("screenBrightness", readScreenBrightnessPct())
        obj.put("error", lastError ?: JSONObject.NULL)
        cachedSnapshotJson = obj.toString()
    }

    private fun readSystemVolumePct(): Double {
        val act = activityRef?.get() ?: return 50.0
        return try {
            val am = act.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return 50.0
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val cur = am.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, max)
            (cur.toDouble() / max.toDouble()) * 100.0
        } catch (_: Throwable) {
            50.0
        }
    }

    private fun readScreenBrightnessPct(): Double {
        brightnessOverridePct?.let { return it }
        val act = activityRef?.get() ?: return 50.0
        return try {
            val raw = Settings.System.getInt(act.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128)
            (raw.toDouble() / 255.0 * 100.0).coerceIn(0.0, 100.0)
        } catch (_: Throwable) {
            50.0
        }
    }

    private fun initialActiveSnapshot(
        startSecs: Double,
        volume: Double,
        muted: Boolean,
        speed: Double
    ): String {
        val obj = JSONObject()
        obj.put("active", true)
        obj.put("paused", false)
        obj.put("pausedForCache", true)
        obj.put("bufferingPercent", 0.0)
        obj.put("timePos", startSecs)
        obj.put("duration", 0.0)
        obj.put("bufferedEnd", 0.0)
        obj.put("volume", volume)
        obj.put("muted", muted)
        obj.put("speed", speed)
        obj.put("eofReached", false)
        obj.put("audioTracks", JSONArray())
        obj.put("subtitleTracks", JSONArray())
        obj.put("videoTracks", JSONArray())
        obj.put("chapters", JSONArray())
        obj.put("selectedAid", JSONObject.NULL)
        obj.put("selectedSid", JSONObject.NULL)
        obj.put("selectedVid", JSONObject.NULL)
        obj.put("videoReady", false)
        obj.put("videoCodec", JSONObject.NULL)
        obj.put("hwdecCurrent", "mediacodec")
        obj.put("videoPixelFormat", JSONObject.NULL)
        obj.put("demuxerCacheBytes", 0L)
        obj.put("systemVolume", readSystemVolumePct())
        obj.put("screenBrightness", readScreenBrightnessPct())
        obj.put("error", JSONObject.NULL)
        return obj.toString()
    }

    private fun parseEqBands(arr: JSONArray?): List<Double> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).map { arr.optDouble(it, 0.0) }
    }

    private fun toDouble(value: Any?): Double? = when (value) {
        is Number -> value.toDouble()
        is String -> value.toDoubleOrNull()
        else -> null
    }

    private fun emptySnapshot(): String {
        return """{"active":false,"paused":true,"pausedForCache":false,"bufferingPercent":0,"timePos":0,"duration":0,"bufferedEnd":0,"volume":100,"muted":false,"speed":1,"eofReached":false,"audioTracks":[],"subtitleTracks":[],"videoTracks":[],"chapters":[],"selectedAid":null,"selectedSid":null,"selectedVid":null,"videoReady":false,"videoCodec":null,"hwdecCurrent":null,"videoPixelFormat":null,"demuxerCacheBytes":null,"systemVolume":null,"screenBrightness":null,"error":null}"""
    }
}
