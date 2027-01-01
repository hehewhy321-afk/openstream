package dev.openstream.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.display.DisplayManager
import android.os.Bundle
import android.util.Log
import android.view.Display
import android.view.Surface
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import com.lagradost.cloudstream3.CommonActivity

@UnstableApi
class MainActivity : TauriActivity(), SensorEventListener {
    private var attachedPlayerView: PlayerView? = null
    private var trackedWebView: WebView? = null
    private var portraitInsetTopDp: Int = 38
    private var portraitInsetBottomDp: Int = 18
    private var insetsBoundFor: WebView? = null
    private var pipReceiverRegistered = false

    // Lightweight native gravity-tilt sensor driving CSS vars (--cs-tilt-x, --cs-tilt-y)
    private var sensorManager: SensorManager? = null
    private var tiltSensor: Sensor? = null
    private var tiltResting = false
    private var restTiltX = 0f
    private var restTiltY = 0f
    private var tiltX = 0f
    private var tiltY = 0f
    private var lastTiltPushMs = 0L

    private val pipControlReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != AndroidNativePlayer.ACTION_PIP_CONTROL) return
            when (intent.getIntExtra(AndroidNativePlayer.EXTRA_CONTROL_TYPE, 0)) {
                AndroidNativePlayer.PIP_REWIND -> AndroidNativePlayer.command("seek_relative", -10.0)
                AndroidNativePlayer.PIP_PLAY_PAUSE -> AndroidNativePlayer.command("toggle_pause", null)
                AndroidNativePlayer.PIP_FORWARD -> AndroidNativePlayer.command("seek_relative", 10.0)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        CommonActivity.activity = this
        window.setBackgroundDrawable(ColorDrawable(Color.BLACK))
        captureDeepLink(intent)

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        tiltSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_GRAVITY)
            ?: sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        if (!pipReceiverRegistered) {
            ContextCompat.registerReceiver(
                this,
                pipControlReceiver,
                IntentFilter(AndroidNativePlayer.ACTION_PIP_CONTROL),
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
            pipReceiverRegistered = true
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val webView = trackedWebView ?: findWebView(window.decorView)
                if (webView == null) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                    return
                }
                webView.evaluateJavascript(
                    "(window.__csAndroidBack ? window.__csAndroidBack() : false)"
                ) { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })
    }

    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        trackedWebView = webView
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.settings.apply {
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
        }
        webView.post {
            attachMedia3Underlay(webView)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        captureDeepLink(intent)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        attachedPlayerView?.requestLayout()
        if (AndroidNativePlayer.isActive()) {
            AndroidNativePlayer.reapplyWindowBrightness()
        }
        trackedWebView?.let { wv ->
            wv.post {
                ViewCompat.requestApplyInsets(wv)
                pushInsetsToWebView(wv)
            }
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!isInPictureInPictureMode &&
            AndroidNativePlayer.shouldAutoEnterPip() &&
            AndroidNativePlayer.isActiveAndPlaying()
        ) {
            AndroidNativePlayer.enterPip()
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        AndroidNativePlayer.onPipModeChanged(isInPictureInPictureMode)
        trackedWebView?.evaluateJavascript(
            "window.__csPipChanged && window.__csPipChanged($isInPictureInPictureMode)",
            null
        )
    }

    override fun onStop() {
        super.onStop()
        if (!isInPictureInPictureMode && !AndroidNativePlayer.isEnteringPip()) {
            AndroidNativePlayer.pauseIfBackgrounded()
        }
    }

    override fun onResume() {
        super.onResume()
        if (AndroidNativePlayer.isActive()) {
            AndroidNativePlayer.reapplyWindowBrightness()
        }
        tiltSensor?.let { sensor ->
            tiltResting = false
            sensorManager?.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && AndroidNativePlayer.isActive()) {
            AndroidNativePlayer.reapplyWindowBrightness()
        }
    }

    override fun onPause() {
        sensorManager?.unregisterListener(this)
        tiltResting = false
        tiltX = 0f
        tiltY = 0f
        pushTiltToWebView(0f, 0f)
        super.onPause()
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (AndroidNativePlayer.isActive()) return
        val wv = trackedWebView ?: return
        val now = System.currentTimeMillis()
        if (now - lastTiltPushMs < 65L) return
        val sideways = event.values[0] / SensorManager.GRAVITY_EARTH
        val upright = event.values[1] / SensorManager.GRAVITY_EARTH
        val display = (getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager)?.getDisplay(Display.DEFAULT_DISPLAY)
        val (across, down) = when (display?.rotation) {
            Surface.ROTATION_90 -> upright to -sideways
            Surface.ROTATION_180 -> sideways to upright
            Surface.ROTATION_270 -> -upright to sideways
            else -> -sideways to -upright
        }
        if (!tiltResting) {
            tiltResting = true
            restTiltX = across
            restTiltY = down
        }
        restTiltX += (across - restTiltX) * 0.02f
        restTiltY += (down - restTiltY) * 0.02f
        val nextX = ((across - restTiltX) * 3f).coerceIn(-1f, 1f)
        val nextY = ((down - restTiltY) * 3f).coerceIn(-1f, 1f)
        if (kotlin.math.abs(nextX - tiltX) < 0.025f && kotlin.math.abs(nextY - tiltY) < 0.025f) return
        tiltX += (nextX - tiltX) * 0.16f
        tiltY += (nextY - tiltY) * 0.16f
        lastTiltPushMs = now
        val sx = String.format(java.util.Locale.US, "%.3f", tiltX)
        val sy = String.format(java.util.Locale.US, "%.3f", tiltY)
        wv.evaluateJavascript(
            "document.documentElement.style.setProperty('--cs-tilt-x','$sx');" +
                "document.documentElement.style.setProperty('--cs-tilt-y','$sy');",
            null
        )
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun pushTiltToWebView(x: Float, y: Float) {
        val wv = trackedWebView ?: return
        val sx = String.format(java.util.Locale.US, "%.3f", x)
        val sy = String.format(java.util.Locale.US, "%.3f", y)
        wv.evaluateJavascript(
            "document.documentElement.style.setProperty('--cs-tilt-x','$sx');" +
                "document.documentElement.style.setProperty('--cs-tilt-y','$sy');",
            null
        )
    }

    override fun onDestroy() {
        sensorManager?.unregisterListener(this)
        if (pipReceiverRegistered) {
            try {
                unregisterReceiver(pipControlReceiver)
            } catch (_: Throwable) {
            }
            pipReceiverRegistered = false
        }
        super.onDestroy()
    }

    private fun captureDeepLink(intent: Intent?) {
        val data = intent?.dataString?.trim() ?: return
        val lower = data.lowercase()
        if (lower.startsWith("openstreamrepo://") || lower.startsWith("cloudstreamrepo://") || lower.startsWith("cs3repo://")) {
            CloudStreamApplication.bridgeServer?.setPendingDeepLink(data)
        }
    }

    private fun pushInsetsToWebView(webView: WebView) {
        val js = "document.documentElement.style.setProperty('--cs-inset-top','${portraitInsetTopDp}px');" +
            "document.documentElement.style.setProperty('--cs-inset-bottom','${portraitInsetBottomDp}px');"
        webView.evaluateJavascript(js, null)
    }

    fun reapplySafeAreaInsets() {
        val webView = trackedWebView ?: findWebView(window.decorView) ?: return
        trackedWebView = webView
        webView.post {
            ViewCompat.requestApplyInsets(webView)
            pushInsetsToWebView(webView)
        }
        webView.postDelayed({
            ViewCompat.requestApplyInsets(webView)
            pushInsetsToWebView(webView)
        }, 250L)
    }

    fun ensureMedia3UnderlayAttached() {
        val webView = trackedWebView ?: findWebView(window.decorView)
        if (webView != null) {
            trackedWebView = webView
        }
        attachMedia3Underlay(webView)
    }

    private fun attachMedia3Underlay(webView: WebView?) {
        val container = (webView?.parent as? ViewGroup)
            ?: findViewById<ViewGroup>(android.R.id.content)
            ?: return

        window.setBackgroundDrawable(ColorDrawable(Color.BLACK))
        container.setBackgroundColor(Color.BLACK)

        if (webView != null) {
            webView.setBackgroundColor(Color.TRANSPARENT)
            if (insetsBoundFor !== webView) {
                insetsBoundFor = webView
                ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
                    val topBars = insets.getInsetsIgnoringVisibility(
                        WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout()
                    )
                    val navBars = insets.getInsetsIgnoringVisibility(
                        WindowInsetsCompat.Type.navigationBars()
                    )
                    val density = v.resources.displayMetrics.density.coerceAtLeast(1f)
                    val topDp = (topBars.top / density).toInt()
                    val bottomDp = (navBars.bottom / density).toInt()
                    val isPortrait = v.resources.configuration.orientation == Configuration.ORIENTATION_PORTRAIT
                    if (isPortrait || topDp > 0) {
                        portraitInsetTopDp = topDp.coerceAtLeast(36)
                    }
                    if (isPortrait || bottomDp > 0) {
                        portraitInsetBottomDp = bottomDp.coerceAtLeast(16)
                    }
                    pushInsetsToWebView(webView)
                    insets
                }
                ViewCompat.requestApplyInsets(webView)
                webView.postDelayed({ pushInsetsToWebView(webView) }, 700L)
                webView.postDelayed({ pushInsetsToWebView(webView) }, 1600L)
            }
        }

        val pv = attachedPlayerView
            ?: (layoutInflater.inflate(R.layout.cs_player_view, container, false) as PlayerView).also {
                attachedPlayerView = it
            }

        if (pv.parent !== container) {
            (pv.parent as? ViewGroup)?.removeView(pv)
            container.addView(
                pv,
                0,
                ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
        }
        pv.isClickable = false
        pv.isFocusable = false
        pv.setBackgroundColor(Color.BLACK)

        if (webView != null && container.indexOfChild(webView) < container.indexOfChild(pv)) {
            webView.bringToFront()
        }

        AndroidNativePlayer.attach(this, pv, webView)
        Log.i(
            "MainActivity",
            "Attached PlayerView underlay: container=${container.javaClass.simpleName} " +
                "children=${container.childCount} pvIdx=${container.indexOfChild(pv)} " +
                "wvIdx=${webView?.let { container.indexOfChild(it) }} " +
                "size=${container.width}x${container.height} insets=${portraitInsetTopDp}/${portraitInsetBottomDp}dp"
        )
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findWebView(view.getChildAt(i))
                if (found != null) return found
            }
        }
        return null
    }
}
