package dev.openstream.mobile

import android.content.Context
import android.util.Log
import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.CloudStreamApp
import com.lagradost.cloudstream3.CommonActivity
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.plugins.BasePlugin
import com.lagradost.cloudstream3.plugins.CloudstreamPlugin
import com.lagradost.cloudstream3.plugins.Plugin
import com.lagradost.cloudstream3.utils.ExtractorApi
import dalvik.system.DexFile
import dalvik.system.PathClassLoader
import dev.cloudstream.desktop.runtime.LoadPluginResultDto
import dev.cloudstream.desktop.runtime.PluginRuntimeLoader
import dev.cloudstream.desktop.runtime.PluginSettingEntryDto
import dev.cloudstream.desktop.runtime.PluginSettingsDto
import dev.cloudstream.desktop.runtime.PluginProviderDomainDto
import dev.cloudstream.desktop.runtime.ProviderInfoDto
import dev.cloudstream.desktop.runtime.toProviderInfo
import java.io.File
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Modifier
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.zip.ZipFile

private data class AndroidCs3Manifest(
    val name: String? = null,
    val pluginClassName: String? = null,
    val version: Int? = null,
    val requiresResources: Boolean? = null
)

private data class AndroidStoredPluginSettings(
    val domainOverrides: MutableMap<String, String> = mutableMapOf(),
    val entries: MutableMap<String, String> = mutableMapOf()
)

/**
 * Native Android `.cs3` extension loader using ART `PathClassLoader`.
 * Enforces API 34+ read-only DEX staging so extensions run directly at native speed
 * without `dex2jar` or a bundled JRE.
 */
class AndroidCs3Loader(
    private val appContext: Context,
    private val dataDir: Path,
    private val cacheDir: Path
) : PluginRuntimeLoader {

    private data class LoadedPlugin(
        val id: String,
        val pluginName: String,
        val classLoader: PathClassLoader,
        val instance: Any,
        val providers: List<MainAPI>,
        val extractors: List<ExtractorApi>,
        val defaultMainUrls: Map<String, String>
    )

    private val mapper = jacksonObjectMapper()
        .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
    private val loadedPlugins = ConcurrentHashMap<String, LoadedPlugin>()

    init {
        Files.createDirectories(dataDir)
        Files.createDirectories(cacheDir)
        CloudStreamApp.context = appContext.applicationContext
    }

    @Synchronized
    override fun loadPlugin(id: String, pluginPath: Path): LoadPluginResultDto {
        val absPath = pluginPath.toAbsolutePath().normalize()
        require(Files.isRegularFile(absPath)) { "Plugin file does not exist: $absPath" }

        if (loadedPlugins.containsKey(id)) {
            unloadPlugin(id)
        }

        val safeId = id.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val pluginCacheDir = cacheDir.resolve("plugins").resolve(safeId)
        val assetsDir = pluginCacheDir.resolve("assets")
        Files.createDirectories(pluginCacheDir)

        val sha = computeSha256(absPath)
        val stagedDexZip = pluginCacheDir.resolve("$sha.cs3").toFile()

        // Stage an immutable copy for Android 14+ (API 34+) dynamic code loading requirements.
        if (!stagedDexZip.isFile || stagedDexZip.length() == 0L) {
            val tmpFile = File(pluginCacheDir.toFile(), "$sha.tmp-${System.nanoTime()}")
            absPath.toFile().copyTo(tmpFile, overwrite = true)
            tmpFile.setWritable(false, false)
            tmpFile.setReadOnly()
            if (stagedDexZip.exists()) {
                stagedDexZip.setWritable(true, true)
                stagedDexZip.delete()
            }
            if (!tmpFile.renameTo(stagedDexZip)) {
                tmpFile.copyTo(stagedDexZip, overwrite = true)
                tmpFile.delete()
            }
        }
        // Guarantee read-only permissions even if cached from an earlier run.
        stagedDexZip.setWritable(false, false)
        stagedDexZip.setReadOnly()

        var manifest: AndroidCs3Manifest? = null
        ZipFile(stagedDexZip).use { zip ->
            val entries = zip.entries()
            while (entries.hasMoreElements()) {
                val entry = entries.nextElement()
                if (entry.isDirectory) continue
                when {
                    entry.name == "manifest.json" -> {
                        val json = zip.getInputStream(entry).bufferedReader(Charsets.UTF_8).readText()
                        manifest = mapper.readValue(json, AndroidCs3Manifest::class.java)
                    }
                    entry.name.startsWith("assets/") -> {
                        val rel = entry.name.removePrefix("assets/")
                        if (rel.isNotEmpty() && !rel.contains("..")) {
                            val outFile = assetsDir.resolve(rel)
                            Files.createDirectories(outFile.parent)
                            zip.getInputStream(entry).use { input ->
                                Files.copy(input, outFile, StandardCopyOption.REPLACE_EXISTING)
                            }
                        }
                    }
                }
            }
        }

        val classLoader = PathClassLoader(
            stagedDexZip.absolutePath,
            appContext.classLoader
        )

        var initialized = false
        try {
            val pluginClassName = manifest?.pluginClassName?.takeIf { it.isNotBlank() }
                ?: discoverPluginClassName(stagedDexZip, classLoader)
                ?: throw IllegalStateException("Could not find a @CloudstreamPlugin or Plugin class in $id")

            val pluginClass = classLoader.loadClass(pluginClassName)
            val ctor = pluginClass.getDeclaredConstructor().apply { isAccessible = true }
            val instance = ctor.newInstance()

            val trackedProviders = mutableListOf<MainAPI>()
            val trackedExtractors = mutableListOf<ExtractorApi>()
            val defaultMainUrls = mutableMapOf<String, String>()

            val beforeProviders = APIHolder.allProviders.toSet()
            val beforeExtractors = APIHolder.allExtractors.toSet()
            val pluginCtx: Context = CommonActivity.activity ?: appContext
            var loadError: Throwable? = null

            APIHolder.currentPluginScope.set(id)
            try {
                invokePluginLoad(pluginClass, instance, pluginCtx)
            } catch (t: Throwable) {
                loadError = unwrapException(t)
                Log.w(
                    "AndroidCs3Loader",
                    "Plugin '$id' load() threw ${loadError::class.java.simpleName}: ${loadError.message}",
                    loadError
                )
            } finally {
                APIHolder.currentPluginScope.remove()
            }

            for (api in APIHolder.allProviders) {
                if (api !in beforeProviders) {
                    api.sourcePlugin = id
                    trackedProviders.add(api)
                    defaultMainUrls[api.name] = api.mainUrl
                }
            }
            for (ext in APIHolder.allExtractors) {
                if (ext !in beforeExtractors) {
                    trackedExtractors.add(ext)
                }
            }

            if (loadError != null && trackedProviders.isEmpty() && trackedExtractors.isEmpty()) {
                val fallbackProviders = discoverAndRegisterFallbackProviders(stagedDexZip, classLoader, id)
                for (api in fallbackProviders) {
                    trackedProviders.add(api)
                    defaultMainUrls[api.name] = api.mainUrl
                }
                if (trackedProviders.isEmpty() && trackedExtractors.isEmpty()) {
                    val rootMsg = loadError.message?.takeIf { it.isNotBlank() }
                        ?: loadError::class.java.simpleName
                    throw IllegalStateException("Failed to initialize plugin '$id': $rootMsg", loadError)
                }
            }

            applyStoredPluginSettings(id, trackedProviders)

            val pluginName = manifest?.name?.takeIf { it.isNotBlank() } ?: id
            loadedPlugins[id] = LoadedPlugin(
                id = id,
                pluginName = pluginName,
                classLoader = classLoader,
                instance = instance,
                providers = trackedProviders,
                extractors = trackedExtractors,
                defaultMainUrls = defaultMainUrls
            )
            initialized = true

            if (loadError != null) {
                Log.w(
                    "AndroidCs3Loader",
                    "Loaded plugin '$pluginName' ($id) with ${trackedProviders.size} providers (recovered after ${loadError::class.java.simpleName})"
                )
            } else {
                Log.i("AndroidCs3Loader", "Loaded plugin '$pluginName' ($id) with ${trackedProviders.size} providers")
            }
            return LoadPluginResultDto(
                pluginName = pluginName,
                providers = trackedProviders.map { it.toProviderInfo(id) },
                extractors = trackedExtractors.map { it.name.ifBlank { it::class.java.simpleName } }
            )
        } finally {
            if (!initialized) {
                APIHolder.unregisterPlugin(id)
            }
        }
    }

    @Synchronized
    override fun unloadPlugin(id: String): Boolean {
        val loaded = loadedPlugins.remove(id) ?: run {
            APIHolder.unregisterPlugin(id)
            return false
        }
        try {
            if (loaded.instance is BasePlugin) {
                loaded.instance.beforeUnload()
            }
        } catch (t: Throwable) {
            Log.w("AndroidCs3Loader", "Error in beforeUnload for '$id': ${t.message}")
        }
        APIHolder.unregisterPlugin(id)
        return true
    }

    @Synchronized
    override fun unloadAll() {
        for (id in loadedPlugins.keys.toList()) {
            unloadPlugin(id)
        }
    }

    override fun loadedCount(): Int = loadedPlugins.size

    override fun listProviders(): List<ProviderInfoDto> {
        return APIHolder.allProviders.map { api ->
            api.toProviderInfo(api.sourcePlugin ?: "unknown")
        }
    }

    private fun pluginSettingsFile(pluginId: String): Path {
        val safeId = pluginId.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val dir = dataDir.resolve("plugin_settings")
        Files.createDirectories(dir)
        return dir.resolve("$safeId.json")
    }

    private fun readStoredPluginSettings(pluginId: String): AndroidStoredPluginSettings {
        val file = pluginSettingsFile(pluginId)
        if (!Files.isRegularFile(file)) return AndroidStoredPluginSettings()
        return try {
            mapper.readValue(file.toFile(), AndroidStoredPluginSettings::class.java)
        } catch (_: Throwable) {
            AndroidStoredPluginSettings()
        }
    }

    private fun writeStoredPluginSettings(pluginId: String, settings: AndroidStoredPluginSettings) {
        val file = pluginSettingsFile(pluginId)
        mapper.writerWithDefaultPrettyPrinter().writeValue(file.toFile(), settings)
    }

    private fun applyStoredPluginSettings(pluginId: String, providers: List<MainAPI>) {
        val stored = readStoredPluginSettings(pluginId)
        for (api in providers) {
            val overrideUrl = stored.domainOverrides[api.name]?.trim()
            if (!overrideUrl.isNullOrEmpty()) {
                api.mainUrl = overrideUrl
            }
        }
        if (stored.entries.isNotEmpty()) {
            val prefs = appContext.getSharedPreferences(CloudStreamApp.PREF_NAME, Context.MODE_PRIVATE)
            val editor = prefs.edit()
            for ((k, v) in stored.entries) {
                if (k.isNotBlank()) {
                    CloudStreamApp.setKey(k, v)
                    editor.putString(k, v)
                }
            }
            editor.apply()
        }
    }

    @Synchronized
    override fun getPluginSettings(pluginId: String): PluginSettingsDto {
        val loaded = loadedPlugins[pluginId]
        val stored = readStoredPluginSettings(pluginId)
        val hasCustomSettings = (loaded?.instance as? Plugin)?.openSettings != null
        val providers = loaded?.providers?.map { api ->
            PluginProviderDomainDto(
                name = api.name,
                mainUrl = api.mainUrl,
                defaultMainUrl = loaded.defaultMainUrls[api.name] ?: api.mainUrl,
                lang = api.lang
            )
        } ?: emptyList()

        val entries = stored.entries.entries
            .sortedBy { it.key }
            .map { (k, v) -> PluginSettingEntryDto(key = k, value = v) }

        return PluginSettingsDto(
            pluginId = pluginId,
            hasCustomSettings = hasCustomSettings,
            providers = providers,
            entries = entries
        )
    }

    @Synchronized
    override fun savePluginSettings(
        pluginId: String,
        domainOverrides: Map<String, String>,
        entries: Map<String, String>
    ): PluginSettingsDto {
        val loaded = loadedPlugins[pluginId]
        val normalizedDomains = mutableMapOf<String, String>()
        for ((apiName, rawUrl) in domainOverrides) {
            val trimmed = rawUrl.trim()
            if (trimmed.isNotEmpty()) normalizedDomains[apiName] = trimmed
        }
        val normalizedEntries = mutableMapOf<String, String>()
        for ((k, v) in entries) {
            val cleanKey = k.trim()
            if (cleanKey.isNotEmpty()) normalizedEntries[cleanKey] = v
        }

        val updated = AndroidStoredPluginSettings(
            domainOverrides = normalizedDomains,
            entries = normalizedEntries
        )
        writeStoredPluginSettings(pluginId, updated)

        if (loaded != null) {
            for (api in loaded.providers) {
                val nextUrl = normalizedDomains[api.name]
                api.mainUrl = nextUrl ?: (loaded.defaultMainUrls[api.name] ?: api.mainUrl)
            }
            applyStoredPluginSettings(pluginId, loaded.providers)
        }

        return getPluginSettings(pluginId)
    }

    private fun unwrapException(t: Throwable): Throwable {
        var cur: Throwable = t
        var depth = 0
        while (cur is InvocationTargetException && depth < 6) {
            val target = cur.targetException ?: cur.cause ?: break
            cur = target
            depth++
        }
        return cur
    }

    @Suppress("DEPRECATION")
    private fun discoverAndRegisterFallbackProviders(
        cs3File: File,
        classLoader: PathClassLoader,
        pluginId: String
    ): List<MainAPI> {
        val registered = mutableListOf<MainAPI>()
        try {
            val dex = DexFile(cs3File)
            val entries = dex.entries()
            while (entries.hasMoreElements()) {
                val clsName = entries.nextElement()
                if (clsName.contains('$')) continue
                try {
                    val cls = Class.forName(clsName, false, classLoader)
                    if (!MainAPI::class.java.isAssignableFrom(cls)) continue
                    if (cls.isInterface || Modifier.isAbstract(cls.modifiers)) continue
                    val ctor = try {
                        cls.getConstructor()
                    } catch (_: NoSuchMethodException) {
                        continue
                    }
                    val api = ctor.newInstance() as? MainAPI ?: continue
                    if (api.name.isBlank()) continue
                    APIHolder.registerProvider(api, pluginId)
                    registered.add(api)
                } catch (_: Throwable) {
                }
            }
        } catch (_: Throwable) {
        }
        return registered
    }

    private fun invokePluginLoad(pluginClass: Class<*>, instance: Any, context: Context) {
        val overridesLoadWithCtx = try {
            val m = pluginClass.getMethod("load", Context::class.java)
            m.declaringClass != BasePlugin::class.java && m.declaringClass != Plugin::class.java
        } catch (_: NoSuchMethodException) {
            false
        }
        val overridesLoadNoArg = try {
            val m = pluginClass.getMethod("load")
            m.declaringClass != BasePlugin::class.java && m.declaringClass != Plugin::class.java
        } catch (_: NoSuchMethodException) {
            false
        }

        when {
            overridesLoadWithCtx -> pluginClass.getMethod("load", Context::class.java).invoke(instance, context)
            overridesLoadNoArg -> pluginClass.getMethod("load").invoke(instance)
            instance is BasePlugin -> instance.load(context)
            else -> {
                val mCtx = pluginClass.methods.firstOrNull {
                    it.name == "load" && it.parameterCount == 1 && Context::class.java.isAssignableFrom(it.parameterTypes[0])
                }
                if (mCtx != null) {
                    mCtx.invoke(instance, context)
                } else {
                    pluginClass.methods.firstOrNull { it.name == "load" && it.parameterCount == 0 }?.invoke(instance)
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun discoverPluginClassName(cs3File: File, classLoader: PathClassLoader): String? {
        return try {
            val dex = DexFile(cs3File)
            val entries = dex.entries()
            while (entries.hasMoreElements()) {
                val clsName = entries.nextElement()
                if (clsName.contains('$')) continue
                try {
                    val cls = Class.forName(clsName, false, classLoader)
                    if (cls.isAnnotationPresent(CloudstreamPlugin::class.java) ||
                        Plugin::class.java.isAssignableFrom(cls) ||
                        BasePlugin::class.java.isAssignableFrom(cls)
                    ) {
                        return clsName
                    }
                } catch (_: Throwable) {
                }
            }
            null
        } catch (_: Throwable) {
            null
        }
    }

    private fun computeSha256(path: Path): String {
        val digest = MessageDigest.getInstance("SHA-256")
        Files.newInputStream(path).use { input ->
            val buf = ByteArray(8192)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
