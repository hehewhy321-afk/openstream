package dev.cloudstream.mobile

import android.content.Context
import android.util.Log
import dev.cloudstream.desktop.runtime.RpcDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Loopback NDJSON JSON-RPC 2.0 server running inside the Android app process (ART).
 * Rust `cs-bridge` connects via `SidecarBridge::connect_tcp("127.0.0.1:<port>")`.
 */
class AndroidCs3RuntimeServer(context: Context) {
    private val loader = AndroidCs3Loader(
        appContext = context.applicationContext,
        dataDir = context.filesDir.toPath(),
        cacheDir = context.cacheDir.toPath()
    )
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null

    @Volatile
    var port: Int = 0
        private set

    fun start(): Int {
        if (running.getAndSet(true)) return port
        val socket = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        serverSocket = socket
        port = socket.localPort
        Log.i("AndroidCs3Rpc", "Listening on 127.0.0.1:$port")

        Thread({
            while (running.get()) {
                try {
                    val client = socket.accept()
                    client.tcpNoDelay = true
                    Thread({ handleClient(client) }, "cs3-rpc-client").apply {
                        isDaemon = true
                        start()
                    }
                } catch (e: Throwable) {
                    if (running.get()) {
                        Log.w("AndroidCs3Rpc", "Accept error: ${e.message}")
                    }
                }
            }
        }, "cs3-rpc-accept").apply {
            isDaemon = true
            start()
        }
        return port
    }

    private fun handleClient(socket: Socket) {
        val outLock = Any()
        val writer = BufferedWriter(OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8))

        fun sendLine(json: String) {
            synchronized(outLock) {
                try {
                    writer.write(json)
                    writer.write("\n")
                    writer.flush()
                } catch (_: Throwable) {
                }
            }
        }

        val dispatcher = RpcDispatcher(
            loader = loader,
            emitNotification = ::sendLine,
            onShutdown = {
                try {
                    socket.close()
                } catch (_: Throwable) {
                }
            }
        )

        try {
            val reader = BufferedReader(InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8))
            while (running.get() && !socket.isClosed) {
                val line = reader.readLine() ?: break
                if (line.isBlank()) continue
                scope.launch {
                    val resp = dispatcher.handleLine(line)
                    if (resp != null) sendLine(resp)
                }
            }
        } catch (e: Throwable) {
            Log.d("AndroidCs3Rpc", "Client disconnected: ${e.message}")
        } finally {
            try {
                socket.close()
            } catch (_: Throwable) {
            }
        }
    }
}
