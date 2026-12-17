package dev.sveltynx.securestore

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.edit
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val CIPHER = "AES/GCM/NoPadding"
private const val KEYSTORE = "AndroidKeyStore"

/**
 * Values are in the app's preferences, encrypted with a key that never leaves the phone's Keystore.
 * An entry is `locked|open:iv:secret`.
 */
class SecureStoreModule : Module() {
	private val entries by lazy { context.getSharedPreferences("sveltynx-secure-store", Context.MODE_PRIVATE) }
	private val keys by lazy { KeyStore.getInstance(KEYSTORE).apply { load(null) } }

	init {
		function("canUseBiometrics") {
			BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS
		}
		function("get") { args -> read(args.string(0), args.options(1)) { _, _ -> throw needsAsync() } }
		asyncFunction("get") { args -> read(args.string(0), args.options(1)) { cipher, options -> unlock(cipher, options) } }
		function("set") { args ->
			write(args.string(0), args.string(1), args.options(2)) { _, _ -> throw needsAsync() }
		}
		asyncFunction("set") { args -> write(args.string(0), args.string(1), args.options(2)) { cipher, options -> unlock(cipher, options) } }
		function("delete") { args -> entries.edit { remove(place(args.string(0), args.options(1))) } }
	}

	private fun needsAsync() = ModuleError(
		"ERR_AUTHENTICATION",
		"The phone cannot ask for a fingerprint while the app waits. Use getItemAsync and setItemAsync",
	)

	private fun service(options: Options) = options.stringOrNull("keychainService") ?: "default"

	private fun place(key: String, options: Options) = "${service(options)}/$key"

	private inline fun read(key: String, options: Options, unlock: (Cipher, Options) -> Cipher): String? {
		val place = place(key, options)
		val (lock, iv, secret) = entries.getString(place, null)?.split(":") ?: return null
		val locked = lock == "locked"
		return try {
			val secretKey = keys.getKey(alias(options, locked), null) as? SecretKey ?: return null
			val cipher = Cipher.getInstance(CIPHER)
			cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
			String((if (locked) unlock(cipher, options) else cipher).doFinal(Base64.decode(secret, Base64.NO_WRAP)))
		} catch (gone: KeyPermanentlyInvalidatedException) {
			// The user changed the fingerprints, so nobody can read it any more.
			entries.edit { remove(place) }
			null
		} catch (broken: GeneralSecurityException) {
			throw ModuleError("ERR_DECRYPT", "The value of $key cannot be read: ${broken.message}", broken)
		}
	}

	private inline fun write(key: String, value: String, options: Options, unlock: (Cipher, Options) -> Cipher) {
		val locked = options.booleanOrNull("requireAuthentication") == true
		val fresh = Cipher.getInstance(CIPHER)
		try {
			fresh.init(Cipher.ENCRYPT_MODE, encryptionKey(options, locked))
		} catch (gone: KeyPermanentlyInvalidatedException) {
			keys.deleteEntry(alias(options, locked))
			fresh.init(Cipher.ENCRYPT_MODE, encryptionKey(options, locked))
		}
		val cipher = if (locked) unlock(fresh, options) else fresh
		val secret = cipher.doFinal(value.toByteArray())
		val entry = listOf(
			if (locked) "locked" else "open",
			Base64.encodeToString(cipher.iv, Base64.NO_WRAP),
			Base64.encodeToString(secret, Base64.NO_WRAP),
		)
		entries.edit { putString(place(key, options), entry.joinToString(":")) }
	}

	private fun alias(options: Options, locked: Boolean) =
		"sveltynx-secure-store/${service(options)}/${if (locked) "locked" else "open"}"

	@Synchronized
	private fun encryptionKey(options: Options, locked: Boolean): SecretKey {
		val alias = alias(options, locked)
		(keys.getKey(alias, null) as? SecretKey)?.let { return it }
		val purposes = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
		val spec = KeyGenParameterSpec.Builder(alias, purposes)
			.setKeySize(256)
			.setBlockModes(KeyProperties.BLOCK_MODE_GCM)
			.setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
			.apply {
				if (!locked) return@apply
				setUserAuthenticationRequired(true)
				if (Build.VERSION.SDK_INT >= 30) {
					setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
				}
			}
			.build()
		return try {
			KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).run {
				init(spec)
				generateKey()
			}
		} catch (refused: GeneralSecurityException) {
			throw ModuleError("ERR_AUTHENTICATION", "The phone has no fingerprint or face set up", refused)
		}
	}

	/** Asks for the fingerprint or the face that the key wants. */
	private suspend fun unlock(cipher: Cipher, options: Options): Cipher = withContext(Dispatchers.Main) {
		val unlocked = CompletableDeferred<Cipher>()
		val prompt = BiometricPrompt(activity, object : BiometricPrompt.AuthenticationCallback() {
			override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
				unlocked.complete(result.cryptoObject?.cipher ?: cipher)
			}

			override fun onAuthenticationError(code: Int, message: CharSequence) {
				unlocked.completeExceptionally(ModuleError("ERR_AUTHENTICATION", message.toString()))
			}
		})
		prompt.authenticate(
			BiometricPrompt.PromptInfo.Builder()
				.setTitle(options.stringOrNull("authenticationPrompt") ?: " ")
				.setNegativeButtonText(context.getString(android.R.string.cancel))
				.setConfirmationRequired(options.booleanOrNull("requireConfirmation") ?: true)
				.setAllowedAuthenticators(BIOMETRIC_STRONG)
				.build(),
			BiometricPrompt.CryptoObject(cipher),
		)
		unlocked.await()
	}
}
