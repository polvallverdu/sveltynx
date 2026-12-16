package dev.sveltynx.localauthentication

import android.app.Activity
import android.app.KeyguardManager
import android.os.Build
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import dev.sveltynx.Module
import dev.sveltynx.Options
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers

private typealias Result = Map<String, Any?>

/** The number of an error and its text, or null if the user proved who they are. */
private typealias Failure = Pair<Int, String>?

class LocalAuthenticationModule : Module() {
	private val biometrics by lazy { BiometricManager.from(context) }
	private val keyguard by lazy { context.getSystemService(KeyguardManager::class.java) }
	private var running: CompletableDeferred<Failure>? = null

	init {
		asyncFunction("hasHardware") { hasHardware() }
		asyncFunction("types") {
			val features = mapOf(
				"android.hardware.fingerprint" to 1,
				"android.hardware.biometrics.face" to 2,
				"com.samsung.android.bio.face" to 2,
				"android.hardware.biometrics.iris" to 3,
			)
			if (!hasHardware()) return@asyncFunction emptyList<Int>()
			features.filterKeys(context.packageManager::hasSystemFeature).values.distinct()
		}
		asyncFunction("isEnrolled") { isEnrolled(BIOMETRIC_WEAK) }
		asyncFunction("level") {
			when {
				isEnrolled(BIOMETRIC_STRONG) -> 3
				isEnrolled(BIOMETRIC_WEAK) -> 2
				keyguard.isDeviceSecure -> 1
				else -> 0
			}
		}
		asyncFunction("authenticate", Dispatchers.Main) { args -> authenticate(args.options(0)) }
		asyncFunction("cancel", Dispatchers.Main) {
			running?.complete(BiometricPrompt.ERROR_CANCELED to "")
		}
	}

	private fun hasHardware() =
		biometrics.canAuthenticate(BIOMETRIC_WEAK) != BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE

	private fun isEnrolled(level: Int) = biometrics.canAuthenticate(level) == BiometricManager.BIOMETRIC_SUCCESS

	private fun failed(error: String, warning: String): Result =
		mapOf("success" to false, "error" to error) + if (warning.isEmpty()) emptyMap() else mapOf("warning" to warning)

	private suspend fun authenticate(options: Options): Result {
		if (!keyguard.isDeviceSecure) {
			return failed("not_enrolled", "KeyguardManager#isDeviceSecure() returned false")
		}
		if (running != null) return failed("app_cancel", "The phone is asking already")
		val level = if (options.stringOrNull("biometricsSecurityLevel") == "strong") BIOMETRIC_STRONG else BIOMETRIC_WEAK
		val takesCode = options.booleanOrNull("disableDeviceFallback") != true
		// Android 9 and 10 cannot ask for a strong one and the code at once.
		val both = takesCode && (level == BIOMETRIC_WEAK || Build.VERSION.SDK_INT >= 30)
		var failure = ask(options, if (both) level or DEVICE_CREDENTIAL else level)
		if (takesCode && failure != null && failure.first in NO_BIOMETRICS) {
			failure = if (Build.VERSION.SDK_INT >= 30) ask(options, DEVICE_CREDENTIAL) else askCode(options)
		}
		return if (failure == null) mapOf("success" to true) else failed(name(failure.first), failure.second)
	}

	private suspend fun ask(options: Options, authenticators: Int): Failure {
		// The prompt would not open, and nobody would hear of it.
		if (activity.supportFragmentManager.isStateSaved) {
			return BiometricPrompt.ERROR_CANCELED to "The app is not on the screen"
		}
		val answer = CompletableDeferred<Failure>().also { running = it }
		val prompt = BiometricPrompt(activity, object : BiometricPrompt.AuthenticationCallback() {
			override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
				answer.complete(null)
			}

			override fun onAuthenticationError(code: Int, message: CharSequence) {
				answer.complete(code to message.toString())
			}
		})
		val info = BiometricPrompt.PromptInfo.Builder()
			.setTitle(options.string("promptMessage"))
			.setSubtitle(options.stringOrNull("promptSubtitle"))
			.setDescription(options.stringOrNull("promptDescription"))
			.setConfirmationRequired(options.booleanOrNull("requireConfirmation") ?: true)
			.setAllowedAuthenticators(authenticators)
			.apply {
				if (authenticators and DEVICE_CREDENTIAL == 0) setNegativeButtonText(options.string("cancelLabel"))
			}
			.build()
		try {
			prompt.authenticate(info)
			return answer.await()
		} finally {
			// Also when JavaScript canceled, or its page is gone. After an answer it does nothing.
			prompt.cancelAuthentication()
			running = null
		}
	}

	@Suppress("DEPRECATION")
	private suspend fun askCode(options: Options): Failure {
		val canceled = BiometricPrompt.ERROR_USER_CANCELED to "Device Credentials canceled"
		val question = keyguard.createConfirmDeviceCredentialIntent(
			options.string("promptMessage"), options.stringOrNull("promptDescription"),
		) ?: return BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL to ""
		return if (launch(StartActivityForResult(), question).resultCode == Activity.RESULT_OK) null else canceled
	}

	private fun name(code: Int) = when (code) {
		BiometricPrompt.ERROR_CANCELED,
		BiometricPrompt.ERROR_NEGATIVE_BUTTON,
		BiometricPrompt.ERROR_USER_CANCELED -> "user_cancel"
		BiometricPrompt.ERROR_HW_NOT_PRESENT,
		BiometricPrompt.ERROR_HW_UNAVAILABLE,
		BiometricPrompt.ERROR_NO_BIOMETRICS,
		BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL -> "not_available"
		BiometricPrompt.ERROR_LOCKOUT, BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "lockout"
		BiometricPrompt.ERROR_NO_SPACE -> "no_space"
		BiometricPrompt.ERROR_TIMEOUT -> "timeout"
		BiometricPrompt.ERROR_UNABLE_TO_PROCESS -> "unable_to_process"
		else -> "unknown"
	}

	private companion object {
		/** What the phone says when only the code is left to ask for. */
		val NO_BIOMETRICS = setOf(
			BiometricPrompt.ERROR_HW_NOT_PRESENT,
			BiometricPrompt.ERROR_HW_UNAVAILABLE,
			BiometricPrompt.ERROR_NO_BIOMETRICS,
			BiometricPrompt.ERROR_UNABLE_TO_PROCESS,
			BiometricPrompt.ERROR_NO_SPACE,
		)
	}
}
