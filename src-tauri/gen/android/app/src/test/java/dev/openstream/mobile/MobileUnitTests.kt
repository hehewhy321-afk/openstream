package dev.openstream.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class MobileUnitTests {
    @Test
    fun testPipRatioClamping() {
        assertEquals(16 to 9, PipRatioHelper.clamp(16, 9))
        assertEquals(1920 to 1080, PipRatioHelper.clamp(1920, 1080))
        // Ultrawide exceeds 239:100 -> clamped
        assertEquals(239 to 100, PipRatioHelper.clamp(4000, 1000))
        // Ultra-tall below 100:239 -> clamped
        assertEquals(100 to 239, PipRatioHelper.clamp(1000, 4000))
        // Invalid dimensions fall back safely to 16:9
        assertEquals(16 to 9, PipRatioHelper.clamp(0, 0))
        assertEquals(16 to 9, PipRatioHelper.clamp(-10, 100))
    }

    @Test
    fun testDlnaDiscoveryParser() {
        val ssdp = "HTTP/1.1 200 OK\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\nLOCATION: http://192.168.1.50:8080/desc.xml\r\n\r\n"
        assertEquals("http://192.168.1.50:8080/desc.xml", DlnaDiscoveryParser.extractLocation(ssdp))
        assertNull(DlnaDiscoveryParser.extractLocation("HTTP/1.1 200 OK\r\nSERVER: Test\r\n"))

        val xml = """
            <root xmlns="urn:schemas-upnp-org:device-1-0">
              <device>
                <friendlyName>Living Room TV</friendlyName>
                <modelName>OLED C3</modelName>
                <serviceList>
                  <service>
                    <serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>
                    <controlURL>/upnp/control/AVTransport1</controlURL>
                  </service>
                </serviceList>
              </device>
            </root>
        """.trimIndent()
        val info = DlnaDiscoveryParser.parseDeviceDescription("http://192.168.1.50:8080/desc.xml", xml)
        assertNotNull(info)
        assertEquals("Living Room TV", info?.friendlyName)
        assertEquals("OLED C3", info?.modelName)
        assertEquals("http://192.168.1.50:8080/upnp/control/AVTransport1", info?.controlUrl)

        assertEquals("01:02:05", DlnaDiscoveryParser.formatHms(3725.0))
        assertEquals("00:00:00", DlnaDiscoveryParser.formatHms(-10.0))

        val posXml = "<u:GetPositionInfoResponse><TrackDuration>01:30:00</TrackDuration><RelTime>00:12:34</RelTime></u:GetPositionInfoResponse>"
        val (pos, dur) = DlnaDiscoveryParser.parsePositionResponseSecs(posXml)
        assertEquals(754.0, pos, 0.01)
        assertEquals(5400.0, dur, 0.01)
    }

    @Test
    fun testSafPathResolver() {
        assertEquals(
            "/storage/emulated/0/Download/OpenStream",
            SafPathResolver.treeUriToPath(
                "content://com.android.externalstorage.documents/tree/primary%3ADownload%2FOpenStream"
            )
        )
        assertEquals(
            "/storage/emulated/0",
            SafPathResolver.treeUriToPath(
                "content://com.android.externalstorage.documents/tree/primary%3A"
            )
        )
        assertEquals(
            "/storage/emulated/0/Movies/My Shows",
            SafPathResolver.treeUriToPath(
                "content://com.android.externalstorage.documents/tree/primary%3AMovies%2FMy%20Shows"
            )
        )
        assertEquals(
            "/storage/emulated/0/Documents/OpenStream",
            SafPathResolver.treeUriToPath(
                "content://com.android.externalstorage.documents/tree/home%3AOpenStream"
            )
        )
        assertEquals(
            "/storage/1A2B-3C4D/Videos",
            SafPathResolver.treeUriToPath(
                "content://com.android.externalstorage.documents/tree/1A2B-3C4D%3AVideos"
            )
        )
        assertNull(SafPathResolver.treeUriToPath("https://example.com/folder"))
        assertNull(SafPathResolver.treeUriToPath(""))
    }
}
