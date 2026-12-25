package dev.cloudstream.desktop.runtime

import java.nio.file.Path

/**
 * Shared contract between Desktop (`Cs3Loader` via dex2jar + URLClassLoader)
 * and Android (`AndroidCs3Loader` via native ART `PathClassLoader`).
 */
interface PluginRuntimeLoader {
    fun loadPlugin(id: String, pluginPath: Path): LoadPluginResultDto
    fun unloadPlugin(id: String): Boolean
    fun unloadAll()
    fun loadedCount(): Int
    fun listProviders(): List<ProviderInfoDto>
    fun getPluginSettings(pluginId: String): PluginSettingsDto
    fun savePluginSettings(
        pluginId: String,
        domainOverrides: Map<String, String>,
        entries: Map<String, String>
    ): PluginSettingsDto
}
