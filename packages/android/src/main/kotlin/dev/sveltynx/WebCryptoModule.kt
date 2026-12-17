package dev.sveltynx

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import kotlinx.coroutines.Dispatchers

/** The other half of the `crypto` global. */
internal class WebCryptoModule : Module() {
	private val random = SecureRandom()

	init {
		function("random") { args -> ByteArray(args.int(0)).also(random::nextBytes) }
		function("uuid") { UUID.randomUUID().toString() }
		asyncFunction("digest", Dispatchers.Default) { args ->
			MessageDigest.getInstance(args.string(0)).digest(args.bytes(1))
		}
	}
}
