package com.lagradost.cloudstream3.metaproviders

import com.fasterxml.jackson.annotation.JsonIgnore
import com.fasterxml.jackson.annotation.JsonProperty
import com.lagradost.cloudstream3.Actor
import com.lagradost.cloudstream3.Episode
import com.lagradost.cloudstream3.ErrorLoadingException
import com.lagradost.cloudstream3.HomePageList
import com.lagradost.cloudstream3.HomePageResponse
import com.lagradost.cloudstream3.LoadResponse
import com.lagradost.cloudstream3.LoadResponse.Companion.addActors
import com.lagradost.cloudstream3.LoadResponse.Companion.addImdbId
import com.lagradost.cloudstream3.LoadResponse.Companion.addTMDbId
import com.lagradost.cloudstream3.LoadResponse.Companion.addTrailer
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.MainPageRequest
import com.lagradost.cloudstream3.MovieLoadResponse
import com.lagradost.cloudstream3.MovieSearchResponse
import com.lagradost.cloudstream3.ProviderType
import com.lagradost.cloudstream3.Score
import com.lagradost.cloudstream3.SearchResponseList
import com.lagradost.cloudstream3.TvSeriesLoadResponse
import com.lagradost.cloudstream3.TvSeriesSearchResponse
import com.lagradost.cloudstream3.TvType
import com.lagradost.cloudstream3.app
import com.lagradost.cloudstream3.newEpisode
import com.lagradost.cloudstream3.newHomePageResponse
import com.lagradost.cloudstream3.newMovieLoadResponse
import com.lagradost.cloudstream3.newMovieSearchResponse
import com.lagradost.cloudstream3.newTvSeriesLoadResponse
import com.lagradost.cloudstream3.newTvSeriesSearchResponse
import com.lagradost.cloudstream3.runAllAsync
import com.lagradost.cloudstream3.toNewSearchResponseList
import com.lagradost.cloudstream3.utils.AppUtils.parseJson
import com.lagradost.cloudstream3.utils.AppUtils.toJson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Binary-compatible CloudStream `TmdbLink` payload passed between `TmdbProvider.load()`
 * and movie/TV extensions' `loadLinks()`.
 */
@Serializable
data class TmdbLink(
    @JsonProperty("imdbID") @SerialName("imdbID") val imdbID: String? = null,
    @JsonProperty("tmdbID") @SerialName("tmdbID") val tmdbID: Int? = null,
    @JsonProperty("episode") @SerialName("episode") val episode: Int? = null,
    @JsonProperty("season") @SerialName("season") val season: Int? = null,
    @JsonProperty("movieName") @SerialName("movieName") val movieName: String? = null
)

/**
 * CloudStream-compatible `TmdbProvider` meta-provider base class used by movie & TV plugins
 * (e.g. StreamPlay, CineStream, SoraStream, SuperStream, MultiMovies, VidSrc-based repos).
 */
open class TmdbProvider : MainAPI() {
    open val includeAdult = false
    open val useMetaLoadResponse = false
    open val apiName = "TMDB"
    open val disableSeasonZero = true

    override var hasMainPage: Boolean = true
    override var providerType: ProviderType = ProviderType.MetaProvider

    private val tmdbApiKey = "e6333b32409e02a4a6eba6fb7ff866bb"
    private val tmdbApiUrl = "https://api.themoviedb.org/3"

    @Serializable
    data class TmdbIds(
        @JsonProperty("imdb_id") @SerialName("imdb_id") val imdbId: String? = null,
        @JsonProperty("tvdb_id") @SerialName("tvdb_id") val tvdbId: Int? = null
    )

    @Serializable
    data class TmdbGenre(
        @JsonProperty("id") @SerialName("id") val id: Int? = null,
        @JsonProperty("name") @SerialName("name") val name: String? = null
    )

    @Serializable
    data class TmdbCastMember(
        @JsonProperty("name") @SerialName("name") val name: String? = null,
        @JsonProperty("character") @SerialName("character") val character: String? = null,
        @JsonProperty("profile_path") @SerialName("profile_path") val profilePath: String? = null
    )

    @Serializable
    data class TmdbCredits(
        @JsonProperty("cast") @SerialName("cast") val cast: List<TmdbCastMember>? = null
    )

    @Serializable
    data class TmdbVideo(
        @JsonProperty("key") @SerialName("key") val key: String? = null,
        @JsonProperty("site") @SerialName("site") val site: String? = null,
        @JsonProperty("type") @SerialName("type") val type: String? = null
    )

    @Serializable
    data class TmdbVideos(
        @JsonProperty("results") @SerialName("results") val results: List<TmdbVideo>? = null
    )

    @Serializable
    data class TmdbSearchResult(
        @JsonProperty("id") @SerialName("id") val id: Int? = null,
        @JsonProperty("title") @SerialName("title") val title: String? = null,
        @JsonProperty("original_title") @SerialName("original_title") val originalTitle: String? = null,
        @JsonProperty("name") @SerialName("name") val name: String? = null,
        @JsonProperty("original_name") @SerialName("original_name") val originalName: String? = null,
        @JsonProperty("poster_path") @SerialName("poster_path") val posterPath: String? = null,
        @JsonProperty("vote_average") @SerialName("vote_average") val voteAverage: Double? = null,
        @JsonProperty("release_date") @SerialName("release_date") val releaseDate: String? = null,
        @JsonProperty("first_air_date") @SerialName("first_air_date") val firstAirDate: String? = null,
        @JsonProperty("media_type") @SerialName("media_type") val mediaType: String? = null
    ) {
        @get:JsonIgnore val isTv get() = name != null || mediaType == "tv"
        @get:JsonIgnore val displayTitle get() = title ?: originalTitle ?: name ?: originalName ?: ""
        @get:JsonIgnore val year get() = (releaseDate ?: firstAirDate)?.take(4)?.toIntOrNull()
    }

    @Serializable
    data class TmdbPageResult(
        @JsonProperty("results") @SerialName("results") val results: List<TmdbSearchResult>? = null,
        @JsonProperty("total_pages") @SerialName("total_pages") val totalPages: Int? = null,
        @JsonProperty("total_results") @SerialName("total_results") val totalResults: Int? = null
    )

    @Serializable
    data class TmdbMultiResult(
        @JsonProperty("results") @SerialName("results") val results: List<TmdbSearchResult>? = null
    )

    @Serializable
    data class TmdbEpisode(
        @JsonProperty("id") @SerialName("id") val id: Int? = null,
        @JsonProperty("name") @SerialName("name") val name: String? = null,
        @JsonProperty("overview") @SerialName("overview") val overview: String? = null,
        @JsonProperty("episode_number") @SerialName("episode_number") val episodeNumber: Int? = null,
        @JsonProperty("season_number") @SerialName("season_number") val seasonNumber: Int? = null,
        @JsonProperty("still_path") @SerialName("still_path") val stillPath: String? = null,
        @JsonProperty("air_date") @SerialName("air_date") val airDate: String? = null,
        @JsonProperty("vote_average") @SerialName("vote_average") val voteAverage: Double? = null,
        @JsonProperty("external_ids") @SerialName("external_ids") val externalIds: TmdbIds? = null
    )

    @Serializable
    data class TmdbSeasonDetail(
        @JsonProperty("season_number") @SerialName("season_number") val seasonNumber: Int? = null,
        @JsonProperty("episodes") @SerialName("episodes") val episodes: List<TmdbEpisode>? = null
    )

    @Serializable
    data class TmdbSeasonSummary(
        @JsonProperty("season_number") @SerialName("season_number") val seasonNumber: Int? = null,
        @JsonProperty("episode_count") @SerialName("episode_count") val episodeCount: Int? = null
    )

    @Serializable
    data class TmdbContentRating(
        @JsonProperty("iso_3166_1") @SerialName("iso_3166_1") val country: String? = null,
        @JsonProperty("rating") @SerialName("rating") val rating: String? = null
    )

    @Serializable
    data class TmdbContentRatings(
        @JsonProperty("results") @SerialName("results") val results: List<TmdbContentRating>? = null
    )

    @Serializable
    data class TmdbReleaseDateEntry(
        @JsonProperty("certification") @SerialName("certification") val certification: String? = null,
        @JsonProperty("type") @SerialName("type") val type: Int? = null
    )

    @Serializable
    data class TmdbReleaseDateResult(
        @JsonProperty("iso_3166_1") @SerialName("iso_3166_1") val country: String? = null,
        @JsonProperty("release_dates") @SerialName("release_dates") val releaseDates: List<TmdbReleaseDateEntry>? = null
    )

    @Serializable
    data class TmdbReleaseDates(
        @JsonProperty("results") @SerialName("results") val results: List<TmdbReleaseDateResult>? = null
    )

    @Serializable
    data class TmdbTvDetail(
        @JsonProperty("id") @SerialName("id") val id: Int? = null,
        @JsonProperty("name") @SerialName("name") val name: String? = null,
        @JsonProperty("original_name") @SerialName("original_name") val originalName: String? = null,
        @JsonProperty("overview") @SerialName("overview") val overview: String? = null,
        @JsonProperty("poster_path") @SerialName("poster_path") val posterPath: String? = null,
        @JsonProperty("backdrop_path") @SerialName("backdrop_path") val backdropPath: String? = null,
        @JsonProperty("first_air_date") @SerialName("first_air_date") val firstAirDate: String? = null,
        @JsonProperty("vote_average") @SerialName("vote_average") val voteAverage: Double? = null,
        @JsonProperty("genres") @SerialName("genres") val genres: List<TmdbGenre>? = null,
        @JsonProperty("episode_run_time") @SerialName("episode_run_time") val episodeRunTime: List<Int>? = null,
        @JsonProperty("seasons") @SerialName("seasons") val seasons: List<TmdbSeasonSummary>? = null,
        @JsonProperty("external_ids") @SerialName("external_ids") val externalIds: TmdbIds? = null,
        @JsonProperty("videos") @SerialName("videos") val videos: TmdbVideos? = null,
        @JsonProperty("credits") @SerialName("credits") val credits: TmdbCredits? = null,
        @JsonProperty("recommendations") @SerialName("recommendations") val recommendations: TmdbPageResult? = null,
        @JsonProperty("similar") @SerialName("similar") val similar: TmdbPageResult? = null,
        @JsonProperty("content_ratings") @SerialName("content_ratings") val contentRatings: TmdbContentRatings? = null
    ) {
        @get:JsonIgnore val displayTitle get() = name ?: originalName ?: ""
        @get:JsonIgnore val year get() = firstAirDate?.take(4)?.toIntOrNull()
    }

    @Serializable
    data class TmdbMovieDetail(
        @JsonProperty("id") @SerialName("id") val id: Int? = null,
        @JsonProperty("title") @SerialName("title") val title: String? = null,
        @JsonProperty("original_title") @SerialName("original_title") val originalTitle: String? = null,
        @JsonProperty("overview") @SerialName("overview") val overview: String? = null,
        @JsonProperty("poster_path") @SerialName("poster_path") val posterPath: String? = null,
        @JsonProperty("backdrop_path") @SerialName("backdrop_path") val backdropPath: String? = null,
        @JsonProperty("release_date") @SerialName("release_date") val releaseDate: String? = null,
        @JsonProperty("vote_average") @SerialName("vote_average") val voteAverage: Double? = null,
        @JsonProperty("genres") @SerialName("genres") val genres: List<TmdbGenre>? = null,
        @JsonProperty("runtime") @SerialName("runtime") val runtime: Int? = null,
        @JsonProperty("imdb_id") @SerialName("imdb_id") val imdbId: String? = null,
        @JsonProperty("external_ids") @SerialName("external_ids") val externalIds: TmdbIds? = null,
        @JsonProperty("videos") @SerialName("videos") val videos: TmdbVideos? = null,
        @JsonProperty("credits") @SerialName("credits") val credits: TmdbCredits? = null,
        @JsonProperty("recommendations") @SerialName("recommendations") val recommendations: TmdbPageResult? = null,
        @JsonProperty("similar") @SerialName("similar") val similar: TmdbPageResult? = null,
        @JsonProperty("release_dates") @SerialName("release_dates") val releaseDates: TmdbReleaseDates? = null
    ) {
        @get:JsonIgnore val displayTitle get() = title ?: originalTitle ?: ""
        @get:JsonIgnore val year get() = releaseDate?.take(4)?.toIntOrNull()
    }

    private fun getImageUrl(link: String?, size: String = "w500"): String? {
        link ?: return null
        return if (link.startsWith("/")) "https://image.tmdb.org/t/p/$size$link" else link
    }

    private fun getUrl(id: Int?, tvShow: Boolean): String {
        return if (tvShow) "https://www.themoviedb.org/tv/${id ?: -1}"
        else "https://www.themoviedb.org/movie/${id ?: -1}"
    }

    private suspend fun getApi(path: String, extraParams: Map<String, String> = emptyMap()): String {
        val params = buildMap {
            put("api_key", tmdbApiKey)
            putAll(extraParams)
        }
        return app.get(
            url = "$tmdbApiUrl$path",
            params = params
        ).text
    }

    private fun TmdbSearchResult.toSearchResponse() = if (isTv) {
        newTvSeriesSearchResponse(
            name = displayTitle,
            url = getUrl(id, true),
            type = TvType.TvSeries,
            fix = false
        ) {
            this.id = this@toSearchResponse.id
            this.posterUrl = getImageUrl(posterPath)
            this.score = Score.from10(voteAverage)
            this.year = this@toSearchResponse.year
        }
    } else {
        newMovieSearchResponse(
            name = displayTitle,
            url = getUrl(id, false),
            type = TvType.Movie,
            fix = false
        ) {
            this.id = this@toSearchResponse.id
            this.posterUrl = getImageUrl(posterPath)
            this.score = Score.from10(voteAverage)
            this.year = this@toSearchResponse.year
        }
    }

    private fun List<TmdbCastMember?>?.toActors(): List<Pair<Actor, String?>>? {
        return this?.mapNotNull {
            it ?: return@mapNotNull null
            Pair(
                Actor(it.name ?: return@mapNotNull null, getImageUrl(it.profilePath)),
                it.character
            )
        }
    }

    private fun TmdbVideos?.toTrailers(): List<String>? {
        val skipTypes = setOf("Opening Credits", "Featurette")
        return this?.results
            ?.filter { it.type !in skipTypes }
            ?.sortedBy { it.type }
            ?.mapNotNull {
                when (it.site?.trim()?.lowercase()) {
                    "youtube" -> "https://www.youtube.com/watch?v=${it.key}"
                    else -> null
                }
            }
    }

    open suspend fun fetchContentRating(id: Int?, country: String): String? {
        id ?: return null
        val tvRating = try {
            parseJson<TmdbContentRatings>(getApi("/tv/$id/content_ratings"))
                .results?.firstOrNull { it.country == country }?.rating
        } catch (_: Throwable) {
            null
        }
        if (tvRating != null) return tvRating

        return try {
            parseJson<TmdbReleaseDates>(getApi("/movie/$id/release_dates"))
                .results?.firstOrNull { it.country == country }
                ?.releaseDates?.firstOrNull { !it.certification.isNullOrBlank() }
                ?.certification
        } catch (_: Throwable) {
            null
        }
    }

    private suspend fun TmdbTvDetail.toLoadResponse(): TvSeriesLoadResponse {
        val validSeasons = seasons?.filter { !disableSeasonZero || (it.seasonNumber ?: 0) != 0 }
            ?: emptyList()

        // Fetch all seasons concurrently so multi-season TV shows open fast.
        val seasonResults = coroutineScope {
            validSeasons.map { season ->
                async(Dispatchers.IO) {
                    val seasonNum = season.seasonNumber ?: return@async emptyList<Episode>()
                    try {
                        val fullSeason = parseJson<TmdbSeasonDetail>(
                            getApi(
                                "/tv/$id/season/$seasonNum",
                                mapOf("append_to_response" to "external_ids")
                            )
                        )
                        fullSeason.episodes?.map { episode ->
                            newEpisode(
                                TmdbLink(
                                    episode.externalIds?.imdbId ?: externalIds?.imdbId,
                                    id,
                                    episode.episodeNumber,
                                    episode.seasonNumber,
                                    displayTitle
                                ).toJson()
                            ) {
                                this.name = episode.name
                                this.season = episode.seasonNumber
                                this.episode = episode.episodeNumber
                                this.score = Score.from10(episode.voteAverage)
                                this.description = episode.overview
                                this.posterUrl = getImageUrl(episode.stillPath)
                                this.addDate(episode.airDate)
                            }
                        } ?: emptyList()
                    } catch (_: Throwable) {
                        emptyList()
                    }
                }
            }.awaitAll()
        }

        val episodes = seasonResults.flatten()
        val avgDuration = episodeRunTime?.takeIf { it.isNotEmpty() }?.average()?.toInt()

        return newTvSeriesLoadResponse(
            displayTitle,
            getUrl(id, true),
            TvType.TvSeries,
            episodes
        ) {
            posterUrl = getImageUrl(posterPath)
            backgroundPosterUrl = getImageUrl(backdropPath, "w1280")
            this.year = this@toLoadResponse.year
            plot = overview
            addImdbId(externalIds?.imdbId)
            addTMDbId(id?.toString())
            tags = genres?.mapNotNull { it.name }
            duration = avgDuration
            score = Score.from10(voteAverage)
            addTrailer(videos.toTrailers())
            recommendations = (this@toLoadResponse.recommendations
                ?: this@toLoadResponse.similar)?.results?.map { it.toSearchResponse() }
            addActors(credits?.cast?.toList().toActors())
            contentRating = contentRatings?.results?.firstOrNull { it.country == "US" }?.rating
                ?: fetchContentRating(id, "US")
        }
    }

    private suspend fun TmdbMovieDetail.toLoadResponse(): MovieLoadResponse {
        val resolvedImdb = imdbId ?: externalIds?.imdbId
        return newMovieLoadResponse(
            displayTitle,
            getUrl(id, false),
            TvType.Movie,
            TmdbLink(
                resolvedImdb,
                id,
                null,
                null,
                displayTitle
            ).toJson()
        ) {
            posterUrl = getImageUrl(posterPath)
            backgroundPosterUrl = getImageUrl(backdropPath, "w1280")
            this.year = this@toLoadResponse.year
            plot = overview
            addImdbId(resolvedImdb)
            addTMDbId(id?.toString())
            tags = genres?.mapNotNull { it.name }
            duration = runtime
            score = Score.from10(voteAverage)
            addTrailer(videos.toTrailers())
            recommendations = (this@toLoadResponse.recommendations
                ?: this@toLoadResponse.similar)?.results?.map { it.toSearchResponse() }
            addActors(credits?.cast?.toList().toActors())
            contentRating = releaseDates?.results
                ?.firstOrNull { it.country == "US" }
                ?.releaseDates?.firstOrNull { !it.certification.isNullOrBlank() }
                ?.certification
        }
    }

    override suspend fun getMainPage(page: Int, request: MainPageRequest): HomePageResponse {
        var discoverMovies: List<MovieSearchResponse> = emptyList()
        var discoverSeries: List<TvSeriesSearchResponse> = emptyList()
        var topMovies: List<MovieSearchResponse> = emptyList()
        var topSeries: List<TvSeriesSearchResponse> = emptyList()
        runAllAsync(
            {
                discoverMovies = parseJson<TmdbPageResult>(
                    getApi("/discover/movie", mapOf("page" to "$page"))
                ).results?.map { it.toSearchResponse() as MovieSearchResponse } ?: emptyList()
            },
            {
                discoverSeries = parseJson<TmdbPageResult>(
                    getApi("/discover/tv", mapOf("page" to "$page"))
                ).results?.map { it.toSearchResponse() as TvSeriesSearchResponse } ?: emptyList()
            },
            {
                topMovies = parseJson<TmdbPageResult>(
                    getApi("/movie/top_rated", mapOf("page" to "$page", "language" to "en-US", "region" to "US"))
                ).results?.map { it.toSearchResponse() as MovieSearchResponse } ?: emptyList()
            },
            {
                topSeries = parseJson<TmdbPageResult>(
                    getApi("/tv/top_rated", mapOf("page" to "$page", "language" to "en-US"))
                ).results?.map { it.toSearchResponse() as TvSeriesSearchResponse } ?: emptyList()
            }
        )

        return newHomePageResponse(
            listOf(
                HomePageList("Popular Movies", discoverMovies),
                HomePageList("Popular Series", discoverSeries),
                HomePageList("Top Movies", topMovies),
                HomePageList("Top Series", topSeries)
            )
        )
    }

    open fun loadFromImdb(imdb: String, seasons: List<TmdbSeasonSummary>): LoadResponse? = null
    open fun loadFromTmdb(tmdbId: Int, seasons: List<TmdbSeasonSummary>): LoadResponse? = null
    open fun loadFromImdb(imdb: String): LoadResponse? = null
    open fun loadFromTmdb(tmdbId: Int): LoadResponse? = null

    override suspend fun load(url: String): LoadResponse? {
        val idRegex = Regex("""themoviedb\.org/([^/]+)/(\d+)""")
        val found = idRegex.find(url)
        val isTvSeries = found?.groupValues?.getOrNull(1).equals("tv", ignoreCase = true)
        val id = found?.groupValues?.getOrNull(2)?.toIntOrNull()
            ?: throw ErrorLoadingException("No TMDB id found in $url")

        return if (useMetaLoadResponse) {
            if (isTvSeries) {
                val detail = parseJson<TmdbTvDetail>(
                    getApi(
                        "/tv/$id",
                        mapOf(
                            "language" to "en-US",
                            "append_to_response" to "external_ids,videos,credits,recommendations,similar,content_ratings"
                        )
                    )
                )
                detail.toLoadResponse()
            } else {
                val detail = parseJson<TmdbMovieDetail>(
                    getApi(
                        "/movie/$id",
                        mapOf(
                            "language" to "en-US",
                            "append_to_response" to "external_ids,videos,credits,recommendations,similar,release_dates"
                        )
                    )
                )
                detail.toLoadResponse()
            }
        } else {
            loadFromTmdb(id)?.let { return it }
            if (isTvSeries) {
                val externalIds = parseJson<TmdbIds>(getApi("/tv/$id/external_ids"))
                val imdbId = externalIds.imdbId
                if (imdbId != null) {
                    val fromImdb = loadFromImdb(imdbId)
                    if (fromImdb != null) return fromImdb
                }
                val seasons = parseJson<TmdbTvDetail>(getApi("/tv/$id")).seasons ?: emptyList()
                if (imdbId != null) {
                    loadFromImdb(imdbId, seasons) ?: loadFromTmdb(id, seasons)
                } else {
                    loadFromTmdb(id, seasons)
                }
            } else {
                val imdbId = parseJson<TmdbMovieDetail>(getApi("/movie/$id")).imdbId
                if (imdbId != null) loadFromImdb(imdbId) else null
            }
        }
    }

    override suspend fun search(query: String, page: Int): SearchResponseList? {
        return parseJson<TmdbMultiResult>(
            getApi(
                "/search/multi",
                mapOf(
                    "query" to query,
                    "page" to "$page",
                    "language" to "en-US",
                    "include_adult" to "$includeAdult"
                )
            )
        ).results?.mapNotNull {
            if (it.mediaType == "person") null else it.toSearchResponse()
        }?.toNewSearchResponseList()
    }
}
