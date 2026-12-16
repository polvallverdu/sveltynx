package dev.sveltynx

import android.content.Context
import androidx.core.content.edit
import com.lynx.jsbridge.network.HttpRequest
import com.lynx.jsbridge.network.HttpResponse
import com.lynx.jsbridge.network.HttpStreamingDelegate
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.tasm.service.ILynxHttpService
import com.lynx.tasm.service.LynxHttpRequestCallback
import java.io.File
import java.io.IOException
import java.net.CookieManager
import java.net.CookiePolicy
import java.net.HttpCookie
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

/** Marks a request whose last answer may be used without a connection, and such an answer. */
private const val OFFLINE = "x-sveltynx-offline"

/**
 * `fetch`'s other half. It keeps cookies, as a browser does, so a login on the app's own server
 * works and outlives a restart.
 */
internal class Http(context: Context) : ILynxHttpService {
	private val threads = Executors.newCachedThreadPool()
	private val cookies = Cookies(context)
	private val answers = File(context.cacheDir, "sveltynx-answers")

	override fun request(request: HttpRequest, callback: LynxHttpRequestCallback) =
		threads.execute { callback.invoke(answer(request)) }

	override fun requestStreaming(
		request: HttpRequest,
		callback: LynxHttpRequestCallback,
		delegate: HttpStreamingDelegate,
	) = request(request, callback)

	private fun answer(request: HttpRequest): HttpResponse {
		val headers = request.httpHeaders?.asHashMap().orEmpty().mapValues { it.value.toString() }
		val mayUseOld = headers.keys.any { it.equals(OFFLINE, ignoreCase = true) }
		val file = File(answers, hash(request.url))
		return try {
			val response = send(request, headers.filterKeys { !it.equals(OFFLINE, ignoreCase = true) })
			if (mayUseOld && response.statusCode == 200) {
				answers.mkdirs()
				file.writeBytes(response.httpBody)
			}
			response
		} catch (error: IOException) {
			if (mayUseOld && file.exists()) {
				response(200, "OK", request.url, file.readBytes(), JavaOnlyMap().apply {
					putString("content-type", "application/json")
					putString(OFFLINE, "1")
				})
			} else {
				// Status 0 is what `fetch` turns into a rejection.
				response(0, error.message ?: "No connection", request.url, ByteArray(0), JavaOnlyMap())
			}
		}
	}

	private fun send(request: HttpRequest, headers: Map<String, String>): HttpResponse {
		var url = URL(request.url)
		var method = request.httpMethod ?: "GET"
		var body = request.httpBody
		// Followed here, because each step may set a cookie and the last one's address is needed.
		repeat(20) {
			val connection = url.openConnection() as HttpURLConnection
			try {
				connection.connectTimeout = 15_000
				connection.readTimeout = 60_000
				connection.instanceFollowRedirects = false
				connection.requestMethod = method
				for ((name, value) in headers) connection.setRequestProperty(name, value)
				cookies.header(url.toURI())?.let { connection.setRequestProperty("cookie", it) }
				if (body != null && body!!.isNotEmpty() && method != "GET" && method != "HEAD") {
					connection.doOutput = true
					connection.outputStream.use { it.write(body) }
				}
				val status = connection.responseCode
				// The answers may hold what only the one who was signed in should see.
				if (cookies.store(url.toURI(), connection.headerFields)) answers.deleteRecursively()
				val location = connection.getHeaderField("location")
				if (status in 300..399 && status != 304 && location != null) {
					url = URL(url, location)
					if (status == 303 || (status < 303 && method == "POST")) {
						method = "GET"
						body = null
					}
					return@repeat
				}
				val stream = if (status >= 400) connection.errorStream else connection.inputStream
				val answered = JavaOnlyMap()
				for ((name, values) in connection.headerFields) {
					if (name != null) answered.putString(name.lowercase(), values.joinToString(", "))
				}
				return response(
					status,
					connection.responseMessage ?: "",
					url.toString(),
					stream?.use { it.readBytes() } ?: ByteArray(0),
					answered,
				)
			} finally {
				connection.disconnect()
			}
		}
		throw IOException("Too many redirects")
	}

	private fun response(
		status: Int,
		text: String,
		url: String,
		body: ByteArray,
		headers: JavaOnlyMap,
	) = HttpResponse().apply {
		statusCode = status
		statusText = text
		this.url = url
		httpBody = body
		httpHeaders = headers
	}

	private fun hash(text: String) =
		MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
}

/** Java's cookie rules, kept in the app's private storage. */
private class Cookies(context: Context) {
	private val saved = context.getSharedPreferences("sveltynx-cookies", Context.MODE_PRIVATE)
	private val manager = CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER)

	init {
		for ((key, value) in saved.all) {
			val uri = URI(key)
			val list = JSONArray(value as String)
			for (index in 0 until list.length()) {
				val item = list.getJSONObject(index)
				val expires = item.getLong("expires")
				if (expires != -1L && expires < System.currentTimeMillis()) continue
				manager.cookieStore.add(uri, HttpCookie(item.getString("name"), item.getString("value")).apply {
					version = 0
					domain = item.getString("domain")
					path = item.getString("path")
					secure = item.getBoolean("secure")
					isHttpOnly = item.getBoolean("httpOnly")
					maxAge = if (expires == -1L) -1 else (expires - System.currentTimeMillis()) / 1000
				})
			}
		}
	}

	@Synchronized
	fun header(uri: URI): String? =
		manager.get(uri, emptyMap())["Cookie"]?.joinToString("; ")?.ifEmpty { null }

	/** Returns whether a cookie changed, which is what signing in or out does. */
	@Synchronized
	fun store(uri: URI, headers: Map<String?, List<String>>): Boolean {
		val fresh = headers.filterKeys { it.equals("set-cookie", ignoreCase = true) }
		if (fresh.isEmpty()) return false
		val before = header(uri)
		manager.put(uri, fresh.entries.associate { "Set-Cookie" to it.value })
		// With `Max-Age` Java takes it for an old kind of cookie, which it sends back in a form that no
		// server reads today.
		for (cookie in manager.cookieStore.cookies) cookie.version = 0
		saved.edit {
			clear()
			for (origin in manager.cookieStore.urIs) {
				val list = JSONArray()
				for (cookie in manager.cookieStore.get(origin)) {
					list.put(JSONObject().apply {
						put("name", cookie.name)
						put("value", cookie.value)
						put("domain", cookie.domain ?: origin.host)
						put("path", cookie.path ?: "/")
						put("secure", cookie.secure)
						put("httpOnly", cookie.isHttpOnly)
						put(
							"expires",
							if (cookie.maxAge == -1L) -1L else System.currentTimeMillis() + cookie.maxAge * 1000,
						)
					})
				}
				putString(origin.toString(), list.toString())
			}
		}
		return header(uri) != before
	}
}
