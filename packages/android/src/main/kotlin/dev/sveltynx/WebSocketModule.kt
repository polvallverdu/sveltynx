package dev.sveltynx

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString

/** OkHttp closes a socket that has more than this waiting. */
private const val MOST_WAITING = 16L * 1024 * 1024

private val client by lazy {
	OkHttpClient.Builder()
		.connectTimeout(15, TimeUnit.SECONDS)
		.readTimeout(0, TimeUnit.SECONDS)
		// As in a browser. It also keeps the cookies from another server.
		.followRedirects(false)
		.build()
}

/** The other half of the `WebSocket` global, which numbers its sockets. */
internal class WebSocketModule : Module() {
	private val sockets = ConcurrentHashMap<Int, WebSocket>()

	init {
		function("open") { args -> open(args.int(0), args.string(1), args.list(2), args.options(3)) }
		function("send") { args -> sockets[args.int(0)]?.let { send(it, args[1]) } }
		function("close") { args -> sockets[args.int(0)]?.close(args.int(1), args.string(2)) }
		function("cancel") { args -> sockets[args.int(0)]?.cancel() }
		function("waiting") { args -> sockets[args.int(0)]?.queueSize() ?: 0L }
	}

	private fun open(id: Int, address: String, protocols: Args, headers: Options) {
		val http = Http.of(context)
		val request = Request.Builder().url(address).apply {
			val uri = build().url.toUri()
			// Servers look at it, and the app has no address of its own.
			header("origin", "${uri.scheme}://${uri.rawAuthority.substringAfterLast('@')}")
			http.cookies(uri)?.let { header("cookie", it) }
			if (protocols.size > 0) {
				header("sec-websocket-protocol", List(protocols.size, protocols::string).joinToString(", "))
			}
			for (name in headers.keys) header(name, headers.string(name))
		}.build()
		sockets[id] = client.newWebSocket(request, object : WebSocketListener() {
			override fun onOpen(webSocket: WebSocket, response: Response) {
				http.keepCookies(request.url.toUri(), response.headers.toMultimap())
				tell(
					"open",
					"protocol" to response.header("sec-websocket-protocol").orEmpty(),
					"extensions" to response.header("sec-websocket-extensions").orEmpty(),
				)
			}

			override fun onMessage(webSocket: WebSocket, text: String) = tell("message", "data" to text)

			override fun onMessage(webSocket: WebSocket, bytes: ByteString) =
				tell("message", "data" to bytes.toByteArray())

			override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
				tell("closing")
				// 1005 says that the server gave no code, and cannot be sent.
				webSocket.close(if (code == 1005) 1000 else code, null)
			}

			override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
				sockets.remove(id)
				tell("close", "code" to code, "reason" to reason)
			}

			override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
				sockets.remove(id)
				val message = if (response == null || response.code == 101) t.message ?: t.toString()
				else "The server answered with ${response.code}"
				tell("fail", "message" to message)
			}

			private fun tell(type: String, vararg data: Pair<String, Any?>) =
				emit("event", mapOf("id" to id, "type" to type, *data))
		})
	}

	private fun send(socket: WebSocket, data: Any?) {
		val (sent, size) = when (data) {
			is String -> socket.send(data) to data.length
			is ByteArray -> socket.send(data.toByteString()) to data.size
			else -> throw ModuleError("ERR_INVALID_ARGUMENT", "A WebSocket sends text or bytes")
		}
		// Otherwise it was closing, and nothing goes out any more.
		if (!sent && socket.queueSize() + size > MOST_WAITING) socket.cancel()
	}

	override fun onDestroy() {
		for (socket in sockets.values) socket.close(1001, null)
		sockets.clear()
	}
}
