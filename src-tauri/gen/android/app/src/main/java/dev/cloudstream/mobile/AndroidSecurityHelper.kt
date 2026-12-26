package dev.cloudstream.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Native Android security & system settings helper:
 * - BiometricPrompt app lock (Fingerprint / Face / Device PIN / Pattern / Password)
 * - Battery optimization exemption status & system settings request
 */
object AndroidSecurityHelper {
    private val mainHandler = Handler(Looper.getMainLooper())
    private const val ALLOWED_AUTHENTICATORS =
        BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.BIOMETRIC_WEAK or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL

    fun getBiometricStatusJson(context: Context): String {
        val manager = BiometricManager.from(context)
        val result = manager.canAuthenticate(ALLOWED_AUTHENTICATORS)
        val (available, reason) = when (result) {
            BiometricManager.BIOMETRIC_SUCCESS -> true to "Ready"
            BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> false to "No biometric hardware"
            BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> false to "Biometric hardware unavailable"
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> false to "No biometric or device lock enrolled"
            BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> false to "Security update required"
            else -> false to "Biometric authentication unavailable"
        }
        return JSONObject()
            .put("available", available)
            .put("reason", reason)
            .toString()
    }

    fun authenticate(
        activity: FragmentActivity?,
        title: String,
        subtitle: String
    ): JSONObject {
        if (activity == null) {
            return JSONObject()
                .put("authenticated", false)
                .put("error", "Activity unavailable")
        }
        val status = BiometricManager.from(activity).canAuthenticate(ALLOWED_AUTHENTICATORS)
        if (status != BiometricManager.BIOMETRIC_SUCCESS) {
            return JSONObject()
                .put("authenticated", false)
                .put("error", "Biometric or device credential lock is not set up on this device")
        }

        val latch = CountDownLatch(1)
        val ok = AtomicBoolean(false)
        val errMsg = AtomicReference<String?>(null)

        mainHandler.post {
            try {
                val executor = ContextCompat.getMainExecutor(activity)
                val prompt = BiometricPrompt(
                    activity,
                    executor,
                    object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                            ok.set(true)
                            latch.countDown()
                        }

                        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                            errMsg.set(errString.toString())
                            latch.countDown()
                        }
                    }
                )
                val info = BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title.ifBlank { "Unlock CloudStream" })
                    .setSubtitle(subtitle.ifBlank { "Verify your identity to continue" })
                    .setAllowedAuthenticators(ALLOWED_AUTHENTICATORS)
                    .build()
                prompt.authenticate(info)
            } catch (e: Throwable) {
                errMsg.set(e.message ?: "Failed to open biometric prompt")
                latch.countDown()
            }
        }

        latch.await(60, TimeUnit.SECONDS)
        return JSONObject()
            .put("authenticated", ok.get())
            .put("error", errMsg.get() ?: JSONObject.NULL)
    }

    fun getBatteryOptimizationStatusJson(context: Context): String {
        val ignoring = try {
            val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false
        } catch (_: Throwable) {
            false
        }
        return JSONObject().put("ignoring", ignoring).toString()
    }

    fun requestIgnoreBatteryOptimization(context: Context): Boolean {
        return try {
            val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(direct)
            true
        } catch (_: Throwable) {
            try {
                val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(fallback)
                true
            } catch (_: Throwable) {
                false
            }
        }
    }
}
