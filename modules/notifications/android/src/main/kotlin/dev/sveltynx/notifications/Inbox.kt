package dev.sveltynx.notifications

import android.content.Context
import android.os.Handler
import android.os.Looper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** How long JavaScript can think about a notification. Then it shows. */
private const val PATIENCE = 3000L

/**
 * What came for the app. It lives as long as the app's process, so a tap that started the app is
 * still here when its page is, and when the page loads again. Everything is on the main thread.
 */
internal object Inbox {
	private class Question(val request: Request, val date: Long, val giveUp: Runnable)

	private val main = Handler(Looper.getMainLooper())
	private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
	private val questions = mutableMapOf<String, Question>()
	private val unheard = mutableListOf<Map<String, Any?>>()

	var module: NotificationsModule? = null
	var last: Map<String, Any?>? = null
		private set

	/** A notification's time is now. With the app open, its handler says what to do with it. */
	fun arrive(context: Context, request: Request): Job? {
		val date = System.currentTimeMillis()
		val module = module
		module?.emit("received", describe(request, date))
		if (module == null || !module.isOpen) return show(context, request, date, Behavior.ALL)
		if (!module.hasHandler) return null
		val giveUp = Runnable {
			val question = questions.remove(request.id) ?: return@Runnable
			module.emit("handleTimeout", event(question))
			show(context, request, date, Behavior.ALL)
		}
		// Another one with its name takes its place, also while it waits.
		questions.remove(request.id)?.let { main.removeCallbacks(it.giveUp) }
		questions[request.id] = Question(request, date, giveUp)
		main.postDelayed(giveUp, PATIENCE)
		module.emit("handle", event(questions.getValue(request.id)))
		return null
	}

	/** What the handler said. Returns false if it was too late. */
	fun decide(context: Context, id: String, behavior: Behavior): Boolean {
		val question = questions.remove(id) ?: return false
		main.removeCallbacks(question.giveUp)
		show(context, question.request, question.date, behavior)
		return true
	}

	/** The page is gone, and nobody answers any more. */
	fun leave(context: Context, gone: NotificationsModule) {
		if (module === gone) module = null
		for (id in questions.keys.toList()) decide(context, id, Behavior.ALL)
	}

	private fun event(question: Question) =
		mapOf("id" to question.request.id, "notification" to describe(question.request, question.date))

	private fun show(context: Context, request: Request, date: Long, behavior: Behavior) =
		scope.launch { Presenter(context.applicationContext).show(request, date, behavior) }

	/** The user tapped a notification or one of its buttons. */
	fun respond(response: Map<String, Any?>) {
		last = response
		val module = module
		if (module?.hearsResponses == true) module.emit("response", response) else unheard.add(response)
	}

	/** The first listener gets what came before it. */
	fun takeUnheard(): List<Map<String, Any?>> = unheard.toList().also { unheard.clear() }

	fun clear() {
		last = null
		unheard.clear()
	}

	fun describe(request: Request, date: Long) = mapOf("request" to request.toMap(), "date" to date)
}
