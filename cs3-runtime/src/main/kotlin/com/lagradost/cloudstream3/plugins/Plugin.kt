package com.lagradost.cloudstream3.plugins

import android.content.Context
import com.fasterxml.jackson.annotation.JsonProperty
import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.utils.ExtractorApi
import com.lagradost.cloudstream3.utils.extractorApis
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
annotation class CloudstreamPlugin

abstract class BasePlugin {
    var openSettings: ((Context) -> Unit)? = null
    var filename: String? = null
    var __filename: String?
        get() = filename
        set(value) {
            filename = value
        }

    internal val registeredApis = mutableListOf<MainAPI>()
    internal val registeredExtractors = mutableListOf<ExtractorApi>()

    fun registerMainAPI(element: MainAPI) {
        element.sourcePlugin = filename ?: APIHolder.currentPluginScope.get()
        registeredApis.add(element)
        APIHolder.registerProvider(element, element.sourcePlugin)
    }

    fun registerExtractorAPI(element: ExtractorApi) {
        registeredExtractors.add(element)
        if (!extractorApis.contains(element)) {
            extractorApis.add(element)
        }
        APIHolder.registerExtractor(element, filename ?: APIHolder.currentPluginScope.get())
    }

    @Throws(Throwable::class)
    open fun load(context: Context) {}

    @Throws(Throwable::class)
    open fun load() {}

    @Throws(Throwable::class)
    open fun beforeUnload() {}

    fun reload() {
        // Reload is managed by the host runtime loader.
    }

    @Serializable
    class Manifest {
        @JsonProperty("name") @SerialName("name")
        var name: String? = null

        @JsonProperty("pluginClassName") @SerialName("pluginClassName")
        var pluginClassName: String? = null

        @JsonProperty("requiresResources") @SerialName("requiresResources")
        var requiresResources: Boolean = false

        @JsonProperty("version") @SerialName("version")
        var version: Int? = null
    }
}

abstract class Plugin : BasePlugin()
