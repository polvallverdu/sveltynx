package dev.sveltynx.speech

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import java.util.IllformedLocaleException
import java.util.Locale
import java.util.MissingResourceException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers

class SpeechModule : Module() {
	private val lock = Any()
	private var tts: TextToSpeech? = null
	private val ready = CompletableDeferred<TextToSpeech?>()

	init {
		function("maxSpeechInputLength") { TextToSpeech.getMaxSpeechInputLength() }
		// The engine tells the main thread when it is ready, so these cannot wait on it.
		asyncFunction("speak", Dispatchers.Main) { args -> speak(args.string(0), args.string(1), args.options(2)) }
		asyncFunction("getVoices", Dispatchers.Main) { engine()?.let { voices(it) } ?: emptyList<Any>() }
		asyncFunction("isSpeaking", Dispatchers.Main) { tts?.isSpeaking ?: false }
		asyncFunction("stop", Dispatchers.Main) { tts?.stop(); Unit }
	}

	private suspend fun speak(id: String, text: String, options: Options) {
		if (text.length > TextToSpeech.getMaxSpeechInputLength()) {
			throw ModuleError(
				"ERR_SPEECH_INPUT_LENGTH",
				"Speech input text is too long! Limit of input length is: ${TextToSpeech.getMaxSpeechInputLength()}",
			)
		}
		val engine = engine()
		if (engine == null) {
			emit("event", mapOf("type" to "error", "id" to id))
			return
		}
		options.doubleOrNull("pitch")?.let { engine.setPitch(it.toFloat()) }
		options.doubleOrNull("rate")?.let { engine.setSpeechRate(it.toFloat()) }
		engine.language = options.stringOrNull("language")?.let(::locale) ?: Locale.getDefault()
		options.stringOrNull("voice")?.let { name ->
			engine.voices.firstOrNull { it.name == name }?.let(engine::setVoice)
		}
		val params = Bundle().apply {
			options.doubleOrNull("volume")?.let {
				putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, it.toFloat().coerceIn(0f, 1f))
			}
		}
		// A text that comes while another is read waits for it.
		engine.speak(text, TextToSpeech.QUEUE_ADD, params, id)
	}

	/** The language, if the engine has it. Otherwise that of the phone. */
	private fun locale(language: String): Locale = try {
		val locale = Locale.Builder().setLanguage(language).build()
		val has = tts?.isLanguageAvailable(locale)
		if (has != TextToSpeech.LANG_MISSING_DATA && has != TextToSpeech.LANG_NOT_SUPPORTED) locale
		else Locale.getDefault()
	} catch (_: IllformedLocaleException) {
		Locale.getDefault()
	}

	/** Starts the engine, the first time. It is ready some time after, or never. */
	private suspend fun engine(): TextToSpeech? {
		synchronized(lock) {
			if (tts == null) {
				// The engine can call back before the constructor is done.
				tts = TextToSpeech(context) { status ->
					synchronized(lock) {
						val engine = tts
						if (status == TextToSpeech.SUCCESS && engine != null) {
							engine.setOnUtteranceProgressListener(progress())
							ready.complete(engine)
						} else {
							ready.complete(null)
						}
					}
				}
			}
		}
		return ready.await()
	}

	private fun voices(engine: TextToSpeech): List<Map<String, String>> {
		val all = try {
			engine.voices.toList()
		} catch (error: Exception) {
			throw ModuleError("ERR_SPEECH_VOICES", "Unable to get voices. Please check if TTS is initialized correctly.", error)
		}
		return all.map {
			mapOf(
				"identifier" to it.name,
				"name" to it.name,
				"quality" to if (it.quality > Voice.QUALITY_NORMAL) "Enhanced" else "Default",
				"language" to iso(it.locale),
			)
		}
	}

	private fun progress() = object : UtteranceProgressListener() {
		override fun onStart(utteranceId: String) = tell("started", utteranceId)

		override fun onRangeStart(utteranceId: String, start: Int, end: Int, frame: Int) =
			tell("boundary", utteranceId, "charIndex" to start, "charLength" to end - start)

		override fun onDone(utteranceId: String) = tell("done", utteranceId)

		override fun onStop(utteranceId: String, interrupted: Boolean) = tell("stopped", utteranceId)

		@Deprecated("The version with a code is the one Android 8 calls.")
		override fun onError(utteranceId: String) = tell("error", utteranceId)
	}

	private fun tell(type: String, id: String, vararg more: Pair<String, Any?>) =
		emit("event", mapOf("type" to type, "id" to id) + more)

	override fun onDestroy() {
		tts?.shutdown()
		tts = null
	}
}

private val languages: Map<String, String> by lazy {
	Locale.getISOLanguages().associateBy { Locale.Builder().setLanguage(it).build().isO3Language }
}
private val countries: Map<String, String> by lazy {
	Locale.getISOCountries().associateBy { Locale.Builder().setRegion(it).build().isO3Country.uppercase() }
}

/** A voice's language as Expo names it, such as `en-US`, also if the engine says `eng-USA`. */
private fun iso(locale: Locale): String {
	val language = try {
		languages[locale.isO3Language]
	} catch (_: MissingResourceException) {
		null
	} ?: locale.language
	val country = try {
		locale.isO3Country.takeIf { it.isNotEmpty() }?.let { countries[it.uppercase()] }
	} catch (_: MissingResourceException) {
		null
	} ?: locale.country
	return if (country.isNotEmpty()) "$language-$country" else language
}
