package com.lagradost.cloudstream3.extractors

import com.lagradost.cloudstream3.SubtitleFile
import com.lagradost.cloudstream3.utils.ExtractorApi
import com.lagradost.cloudstream3.utils.ExtractorLink
import com.lagradost.cloudstream3.utils.GDFlixExtractor
import com.lagradost.cloudstream3.utils.GoFileExtractor
import com.lagradost.cloudstream3.utils.HubCloudExtractor
import com.lagradost.cloudstream3.utils.PackedJsVideoExtractor
import com.lagradost.cloudstream3.utils.PixelDrainExtractor

/**
 * Standard CloudStream `com.lagradost.cloudstream3.extractors.*` open base classes and mirror
 * subclasses so `.cs3` movie/TV/anime extensions that extend upstream extractors resolve cleanly
 * and delegate extraction to OpenStream's built-in extractors.
 */
abstract class DelegatingPackedExtractor : ExtractorApi() {
    override val requiresReferer: Boolean = true

    override suspend fun getUrl(
        url: String,
        referer: String?,
        subtitleCallback: (SubtitleFile) -> Unit,
        callback: (ExtractorLink) -> Unit
    ) {
        PackedJsVideoExtractor(name, mainUrl).getUrl(url, referer, subtitleCallback, callback)
    }
}

// --- Vidmoly ---
open class Vidmoly : DelegatingPackedExtractor() {
    override val name: String = "Vidmoly"
    override val mainUrl: String = "https://vidmoly.to"
}
open class Vidmolyme : Vidmoly() { override val mainUrl: String = "https://vidmoly.me" }
open class Vidmolyto : Vidmoly() { override val mainUrl: String = "https://vidmoly.to" }
open class Vidmolybiz : Vidmoly() { override val mainUrl: String = "https://vidmoly.biz" }

// --- PixelDrain ---
open class PixelDrain : PixelDrainExtractor()
open class PixelDrainDev : PixelDrain() { override val mainUrl: String = "https://pixeldrain.dev" }

// --- StreamWish ---
open class StreamWishExtractor : DelegatingPackedExtractor() {
    override val name: String = "StreamWish"
    override val mainUrl: String = "https://streamwish.to"
}
open class Swdyu : StreamWishExtractor() { override val mainUrl: String = "https://swdyu.com" }
open class Wishfast : StreamWishExtractor() { override val mainUrl: String = "https://wishfast.top" }
open class Mwish : StreamWishExtractor() { override val mainUrl: String = "https://mwish.pro" }
open class Dwish : StreamWishExtractor() { override val mainUrl: String = "https://dwish.pro" }
open class Ewish : StreamWishExtractor() { override val mainUrl: String = "https://embedwish.com" }
open class StreamHLS : StreamWishExtractor() { override val mainUrl: String = "https://streamhls.to" }
open class HlsWish : StreamWishExtractor() { override val mainUrl: String = "https://hlswish.com" }
open class WishembedPro : StreamWishExtractor() { override val mainUrl: String = "https://wishembed.pro" }
open class Playerwish : StreamWishExtractor() { override val mainUrl: String = "https://playerwish.com" }

// --- DoodStream ---
open class DoodLaExtractor : DelegatingPackedExtractor() {
    override val name: String = "DoodStream"
    override val mainUrl: String = "https://dood.la"
}
open class Doodspro : DoodLaExtractor() { override val mainUrl: String = "https://doods.pro" }
open class Dsvplay : DoodLaExtractor() { override val mainUrl: String = "https://dsvplay.com" }
open class Ds2play : DoodLaExtractor() { override val mainUrl: String = "https://ds2play.com" }
open class D000dCom : DoodLaExtractor() { override val mainUrl: String = "https://d000d.com" }
open class DoodstreamCom : DoodLaExtractor() { override val mainUrl: String = "https://doodstream.com" }
open class MyVidPlay : DoodLaExtractor() { override val mainUrl: String = "https://myvidplay.com" }

// --- FileMoon ---
open class FilemoonV2 : DelegatingPackedExtractor() {
    override val name: String = "FileMoon"
    override val mainUrl: String = "https://filemoon.sx"
}
open class FileMoon : FilemoonV2()
open class FileMoonIn : FilemoonV2() { override val mainUrl: String = "https://filemoon.in" }
open class FileMoonSx : FilemoonV2() { override val mainUrl: String = "https://filemoon.sx" }

// --- VidHide ---
open class VidHidePro : DelegatingPackedExtractor() {
    override val name: String = "VidHidePro"
    override val mainUrl: String = "https://vidhidepro.com"
}
open class VidhideExtractor : VidHidePro()
open class VidHideHub : VidHidePro() { override val mainUrl: String = "https://vidhidehub.com" }
open class Dhtpre : VidHidePro() { override val mainUrl: String = "https://dhtpre.com" }
open class Smoothpre : VidHidePro() { override val mainUrl: String = "https://smoothpre.com" }
open class Ryderjet : VidHidePro() { override val mainUrl: String = "https://ryderjet.com" }

// --- Filesim / StreamHide ---
open class Filesim : DelegatingPackedExtractor() {
    override val name: String = "Filesim"
    override val mainUrl: String = "https://filesim.net"
}
open class StreamhideTo : Filesim() { override val mainUrl: String = "https://streamhide.to" }
open class StreamhideCom : Filesim() { override val mainUrl: String = "https://streamhide.com" }
open class Movhide : Filesim() { override val mainUrl: String = "https://movhide.pro" }
open class Ztreamhub : Filesim() { override val mainUrl: String = "https://ztreamhub.com" }
open class Multimoviesshg : Filesim() { override val mainUrl: String = "https://multimoviesshg.com" }

// --- LuluStream ---
open class LuluStream : DelegatingPackedExtractor() {
    override val name: String = "LuluStream"
    override val mainUrl: String = "https://lulustream.com"
}
open class Luluvdoo : LuluStream() { override val mainUrl: String = "https://luluvdo.com" }
open class Lulustream1 : LuluStream()
open class Lulustream2 : LuluStream()

// --- MixDrop ---
open class MixDrop : DelegatingPackedExtractor() {
    override val name: String = "MixDrop"
    override val mainUrl: String = "https://mixdrop.co"
}
open class MixDropAg : MixDrop() { override val mainUrl: String = "https://mixdrop.ag" }
open class MixDropPs : MixDrop() { override val mainUrl: String = "https://mixdrop.ps" }
open class MixDropBz : MixDrop() { override val mainUrl: String = "https://mixdrop.bz" }
open class MixDropCh : MixDrop() { override val mainUrl: String = "https://mixdrop.ch" }
open class MixDropTo : MixDrop() { override val mainUrl: String = "https://mixdrop.to" }
open class MixDropSi : MixDrop() { override val mainUrl: String = "https://mixdrop.si" }

// --- Voe ---
open class Voe : DelegatingPackedExtractor() {
    override val name: String = "Voe"
    override val mainUrl: String = "https://voe.sx"
}
open class Voe1 : Voe()
open class Voe2 : Voe()

// --- StreamTape ---
open class StreamTape : DelegatingPackedExtractor() {
    override val name: String = "StreamTape"
    override val mainUrl: String = "https://streamtape.com"
}
open class StreamTapeNet : StreamTape() { override val mainUrl: String = "https://streamtape.net" }
open class StreamTapeXyz : StreamTape() { override val mainUrl: String = "https://streamtape.xyz" }
open class ShaveTape : StreamTape() { override val mainUrl: String = "https://shavetape.cash" }

// --- Cloud / Direct Hosters ---
open class Gofile : GoFileExtractor()
open class HubCloud : HubCloudExtractor()
open class GDMirrorbot : GDFlixExtractor()

// --- Additional upstream extractor base classes ---
open class StreamSB : DelegatingPackedExtractor() { override val name = "StreamSB"; override val mainUrl = "https://streamsb.net" }
open class WatchSB : StreamSB() { override val mainUrl = "https://watchsb.com" }
open class SBPlay : StreamSB() { override val mainUrl = "https://sbplay.one" }
open class Mp4Upload : DelegatingPackedExtractor() { override val name = "Mp4Upload"; override val mainUrl = "https://mp4upload.com" }
open class UpstreamExtractor : DelegatingPackedExtractor() { override val name = "Upstream"; override val mainUrl = "https://upstream.to" }
open class Uqload : DelegatingPackedExtractor() { override val name = "Uqload"; override val mainUrl = "https://uqload.to" }
open class Sendvid : DelegatingPackedExtractor() { override val name = "Sendvid"; override val mainUrl = "https://sendvid.com" }
open class GoodstreamExtractor : DelegatingPackedExtractor() { override val name = "Goodstream"; override val mainUrl = "https://goodstream.one" }
open class JWPlayer : DelegatingPackedExtractor() { override val name = "JWPlayer"; override val mainUrl = "https://jwplayer.com" }
open class GenericM3U8 : DelegatingPackedExtractor() { override val name = "GenericM3U8"; override val mainUrl = "" }
open class VidStack : DelegatingPackedExtractor() { override val name = "VidStack"; override val mainUrl = "https://vidstack.io" }
open class Vido : DelegatingPackedExtractor() { override val name = "Vido"; override val mainUrl = "https://vido.lol" }
open class Vidoza : DelegatingPackedExtractor() { override val name = "Vidoza"; override val mainUrl = "https://vidoza.net" }
open class Supervideo : DelegatingPackedExtractor() { override val name = "Supervideo"; override val mainUrl = "https://supervideo.cc" }
open class Streamhub : DelegatingPackedExtractor() { override val name = "Streamhub"; override val mainUrl = "https://streamhub.to" }
open class Streamlare : DelegatingPackedExtractor() { override val name = "Streamlare"; override val mainUrl = "https://streamlare.com" }
open class StreamSilk : DelegatingPackedExtractor() { override val name = "StreamSilk"; override val mainUrl = "https://streamsilk.com" }
open class Streamplay : DelegatingPackedExtractor() { override val name = "Streamplay"; override val mainUrl = "https://streamplay.to" }
open class ByseSX : DelegatingPackedExtractor() { override val name = "ByseSX"; override val mainUrl = "https://byse.sx" }
open class Acefile : DelegatingPackedExtractor() { override val name = "Acefile"; override val mainUrl = "https://acefile.co" }
open class Krakenfiles : DelegatingPackedExtractor() { override val name = "Krakenfiles"; override val mainUrl = "https://krakenfiles.com" }
open class Mediafire : DelegatingPackedExtractor() { override val name = "Mediafire"; override val mainUrl = "https://mediafire.com" }
open class XStreamCdn : DelegatingPackedExtractor() { override val name = "XStreamCdn"; override val mainUrl = "https://embedsito.com" }
open class YourUpload : DelegatingPackedExtractor() { override val name = "YourUpload"; override val mainUrl = "https://yourupload.com" }
open class YoutubeExtractor : DelegatingPackedExtractor() { override val name = "YouTube"; override val mainUrl = "https://youtube.com" }
open class EmturbovidExtractor : DelegatingPackedExtractor() { override val name = "Emturbovid"; override val mainUrl = "https://emturbovid.com" }
