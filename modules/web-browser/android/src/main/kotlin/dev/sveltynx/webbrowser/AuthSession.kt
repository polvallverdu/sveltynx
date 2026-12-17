package dev.sveltynx.webbrowser

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.AtomicFile
import dev.sveltynx.LinkHandler
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import org.json.JSONObject

/** How a login ended. [url] is the address the browser came back to, or what went wrong. */
internal class Answer(val type: String, val url: String? = null)

/**
 * The login that the browser is open for. A file keeps it, as Android may close the app meanwhile. All of
 * this runs on the main thread.
 */
internal object AuthSession {
	/** Nobody needs an older one: what the address has in it is only good for some minutes. */
	private const val LIFE = 60 * 60 * 1000L
	private var waiting: CompletableDeferred<Answer>? = null

	/** Whether JavaScript waits for the answer. It does not if the app or its page started again. */
	val isAwaited get() = waiting?.isActive == true

	// Not in a backup, and no other app can read it.
	private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "sveltynx-auth-session"))

	private fun read(context: Context): JSONObject? {
		val state = runCatching { JSONObject(file(context).readFully().decodeToString()) }.getOrNull()
		val age = System.currentTimeMillis() - (state?.optLong("startedAt") ?: 0)
		return state?.takeIf { age in 0..LIFE }
	}

	private fun write(context: Context, state: JSONObject) = file(context).run {
		val stream = startWrite()
		stream.write(state.toString().toByteArray())
		finishWrite(stream)
	}

	/** [redirect] is the start of the address that ends it, or null for any with the app's scheme. */
	fun start(context: Context, redirect: String?): String {
		val id = UUID.randomUUID().toString()
		write(context, JSONObject().put("id", id).put("redirect", redirect).put("startedAt", System.currentTimeMillis()))
		return id
	}

	fun isPending(context: Context) = read(context)?.has("type") == false

	/** The login that is open, if this is the address it waits for. */
	fun isAnswer(context: Context, link: Uri): Boolean {
		val state = read(context)?.takeUnless { it.has("type") } ?: return false
		return matches(link, state.optString("redirect").ifEmpty { "${context.appScheme()}:" })
	}

	/** Only the first answer counts. [id] is missing if it cannot be from an older login. */
	fun finish(context: Context, answer: Answer, id: String? = null) {
		val state = read(context)?.takeUnless { it.has("type") } ?: return
		if (id != null && state.getString("id") != id) return
		if (isAwaited) {
			file(context).delete()
			waiting?.complete(answer)
		} else {
			write(context, state.put("type", answer.type).put("url", answer.url))
		}
	}

	suspend fun await(): Answer {
		val mine = CompletableDeferred<Answer>().also { waiting = it }
		try {
			return mine.await()
		} finally {
			mine.cancel()
			if (waiting === mine) waiting = null
		}
	}

	/** The answer that came while JavaScript was not there to hear it. */
	fun take(context: Context): Answer? {
		val state = read(context)?.takeIf { it.has("type") } ?: return null
		file(context).delete()
		return Answer(state.getString("type"), state.optString("url").ifEmpty { null })
	}

	fun forget(context: Context) = file(context).delete()
}

/** Whether a browser that had to come back to [redirect] came back with [link]. */
internal fun matches(link: Uri, redirect: String): Boolean {
	val wanted = Uri.parse(redirect)
	if (!link.scheme.equals(wanted.scheme, ignoreCase = true)) return false
	// Only a scheme, so any of its addresses will do.
	if (wanted.isOpaque || redirect.substringAfter(':').trim('/').isEmpty()) return true
	fun Uri.place() = authority.orEmpty().lowercase() to path.orEmpty().trimEnd('/')
	return link.place() == wanted.place()
}

/** Takes the address that ends a login, which is not a screen of the app. */
class AuthRedirect : LinkHandler {
	override fun handle(context: Context, intent: Intent): Boolean {
		val link = intent.data ?: return false
		if (!AuthSession.isAnswer(context, link)) return false
		AuthSession.finish(context, Answer("success", link.toString()))
		context.browserTask()?.finishAndRemoveTask()
		return true
	}
}
