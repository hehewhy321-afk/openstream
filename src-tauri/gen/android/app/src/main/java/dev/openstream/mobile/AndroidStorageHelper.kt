package dev.openstream.mobile

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.io.File
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Pure helper converting Android SAF document tree URIs into real filesystem paths
 * for direct Rust/DownloadManager file writes.
 */
object SafPathResolver {
    fun treeUriToPath(uriString: String): String? {
        val raw = uriString.trim()
        if (raw.isEmpty()) return null
        val treePrefix = "content://com.android.externalstorage.documents/tree/"
        if (!raw.startsWith(treePrefix, ignoreCase = true)) {
            return null
        }
        val encodedDocId = raw.substring(treePrefix.length)
            .substringBefore("/document/")
            .substringBefore("?")
            .substringBefore("#")
        if (encodedDocId.isBlank()) return null

        val docId = try {
            URLDecoder.decode(encodedDocId, StandardCharsets.UTF_8.name())
        } catch (_: Throwable) {
            encodedDocId
        }

        val colonIdx = docId.indexOf(':')
        if (colonIdx < 0) return null
        val volume = docId.substring(0, colonIdx)
        val relPath = docId.substring(colonIdx + 1).trimStart('/')

        return when {
            volume.equals("primary", ignoreCase = true) -> {
                if (relPath.isEmpty()) "/storage/emulated/0"
                else "/storage/emulated/0/$relPath"
            }
            volume.equals("home", ignoreCase = true) -> {
                if (relPath.isEmpty()) "/storage/emulated/0/Documents"
                else "/storage/emulated/0/Documents/$relPath"
            }
            volume.isNotBlank() -> {
                if (relPath.isEmpty()) "/storage/$volume"
                else "/storage/$volume/$relPath"
            }
            else -> null
        }
    }
}

/**
 * Scoped-Storage-friendly Android storage & download folder picker helper.
 * Avoids MANAGE_EXTERNAL_STORAGE so OpenStream follows Play Protect best practices.
 */
object AndroidStorageHelper {
    private val mainHandler = Handler(Looper.getMainLooper())

    fun canWriteDirectory(path: String): Boolean {
        if (path.isBlank()) return false
        return try {
            val dir = File(path)
            if (!dir.exists() && !dir.mkdirs()) return false
            if (!dir.isDirectory) return false
            val probe = File(dir, ".openstream_probe")
            probe.writeText("ok")
            val ok = probe.exists()
            probe.delete()
            ok
        } catch (_: Throwable) {
            false
        }
    }

    fun getStorageDirectoriesJson(context: Context): String {
        val internalDownloads = File(context.filesDir, "downloads").absolutePath
        val externalDownloads = (context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
            ?: File(context.filesDir, "downloads")).absolutePath
        val externalMovies = (context.getExternalFilesDir(Environment.DIRECTORY_MOVIES)
            ?: externalDownloads.let { File(it) }).absolutePath

        return JSONObject()
            .put("internalDownloads", internalDownloads)
            .put("externalDownloads", externalDownloads)
            .put("externalMovies", externalMovies)
            .put("scopedStorageOnly", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
            .toString()
    }

    fun pickDownloadDirectory(activity: MainActivity?): JSONObject {
        if (activity == null) {
            return JSONObject()
                .put("cancelled", true)
                .put("error", "Activity unavailable")
        }

        val latch = CountDownLatch(1)
        val resultRef = AtomicReference<JSONObject>(JSONObject().put("cancelled", true))

        mainHandler.post {
            try {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                    addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or
                            Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                            Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                    )
                }
                activity.launchActivityForResult(intent) { res ->
                    try {
                        val dataUri: Uri? = res?.data?.data
                        if (res == null || res.resultCode != Activity.RESULT_OK || dataUri == null) {
                            resultRef.set(JSONObject().put("cancelled", true))
                            return@launchActivityForResult
                        }

                        // Persist URI grant (fail-soft if provider doesn't support it)
                        try {
                            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            activity.contentResolver.takePersistableUriPermission(dataUri, flags)
                        } catch (_: Throwable) {
                        }

                        val uriStr = dataUri.toString()
                        val resolvedPath = SafPathResolver.treeUriToPath(uriStr)
                        if (resolvedPath.isNullOrBlank()) {
                            resultRef.set(
                                JSONObject()
                                    .put("cancelled", false)
                                    .put("uri", uriStr)
                                    .put("path", JSONObject.NULL)
                                    .put("writable", false)
                                    .put("error", "Could not resolve a filesystem path for that folder. Choose App External Downloads or App External Movies.")
                            )
                            return@launchActivityForResult
                        }

                        val writable = canWriteDirectory(resolvedPath)
                        resultRef.set(
                            JSONObject()
                                .put("cancelled", false)
                                .put("path", resolvedPath)
                                .put("uri", uriStr)
                                .put("writable", writable)
                                .put(
                                    "error",
                                    if (writable) JSONObject.NULL
                                    else "Android Scoped Storage blocks direct writes to that shared folder. Pick App External Downloads or App External Movies instead."
                                )
                        )
                    } catch (e: Throwable) {
                        resultRef.set(
                            JSONObject()
                                .put("cancelled", true)
                                .put("error", e.message ?: "Failed reading selected folder")
                        )
                    } finally {
                        latch.countDown()
                    }
                }
            } catch (e: Throwable) {
                resultRef.set(
                    JSONObject()
                        .put("cancelled", true)
                        .put("error", e.message ?: "Failed launching folder picker")
                )
                latch.countDown()
            }
        }

        latch.await(120, TimeUnit.SECONDS)
        return resultRef.get()
    }

    fun requestAllFilesAccess(context: Context): Boolean {
        // MANAGE_EXTERNAL_STORAGE removed to align with Play Protect best practices.
        return false
    }
}
