package dev.cloudstream.mobile

import android.app.Application
import android.system.Os
import android.util.Log
import androidx.media3.common.util.UnstableApi
import com.lagradost.cloudstream3.CloudStreamApp

@UnstableApi
class CloudStreamApplication : Application() {
    companion object {
        @Volatile
        var rpcServer: AndroidCs3RuntimeServer? = null
            private set

        @Volatile
        var bridgeServer: AndroidBridgeServer? = null
            private set
    }

    override fun onCreate() {
        super.onCreate()
        CloudStreamApp.context = applicationContext

        try {
            val rpc = AndroidCs3RuntimeServer(applicationContext)
            val rpcPort = rpc.start()
            rpcServer = rpc
            Os.setenv("CS_ANDROID_RPC_PORT", rpcPort.toString(), true)

            val bridge = AndroidBridgeServer(applicationContext)
            val bridgePort = bridge.start()
            bridgeServer = bridge
            Os.setenv("CS_ANDROID_BRIDGE_PORT", bridgePort.toString(), true)

            Log.i("CloudStreamApp", "Android runtime ready (rpc=$rpcPort, bridge=$bridgePort)")
        } catch (t: Throwable) {
            Log.e("CloudStreamApp", "Failed starting Android runtime servers", t)
        }
    }
}
