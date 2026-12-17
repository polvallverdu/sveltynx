package dev.sveltynx.crypto

import android.util.Base64
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.NoSuchAlgorithmException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.Dispatchers

class CryptoModule : Module() {
	init {
		asyncFunction("digest", Dispatchers.Default) { args -> digest(args.string(0), args.bytes(1)) }
		asyncFunction("digestString", Dispatchers.Default) { args ->
			val hash = digest(args.string(0), args.string(1).toByteArray())
			if (args.string(2) == "base64") Base64.encodeToString(hash, Base64.NO_WRAP)
			else hash.joinToString("") { "%02x".format(it) }
		}
		asyncFunction("seal", Dispatchers.Default) { args -> aes(Cipher.ENCRYPT_MODE, args) }
		asyncFunction("open", Dispatchers.Default) { args -> aes(Cipher.DECRYPT_MODE, args) }
	}

	private fun digest(algorithm: String, data: ByteArray) = try {
		MessageDigest.getInstance(algorithm).digest(data)
	} catch (missing: NoSuchAlgorithmException) {
		throw ModuleError("ERR_CRYPTO_UNAVAILABLE", "Android does not have $algorithm", missing)
	}

	/** The arguments are the key, the nonce, the data, the bytes of the tag, and the additional data. */
	private fun aes(mode: Int, args: Args) = try {
		Cipher.getInstance("AES/GCM/NoPadding").run {
			init(
				mode,
				SecretKeySpec(args.bytes(0), "AES"),
				GCMParameterSpec(args.int(3) * 8, args.bytes(1)),
			)
			args.bytesOrNull(4)?.let(::updateAAD)
			doFinal(args.bytes(2))
		}
	} catch (refused: GeneralSecurityException) {
		val what = if (mode == Cipher.ENCRYPT_MODE) "encrypted" else "decrypted"
		throw ModuleError("ERR_AES", "The data was not $what: ${refused.message ?: refused}", refused)
	}
}
