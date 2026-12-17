package dev.sveltynx.echo

import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay

/** Gives back what it gets. The app's checks of the bridge use it. */
class EchoModule : Module() {
	init {
		function("echo") { args -> copy(args[0]) }
		asyncFunction("echo") { args -> copy(args[0]) }
		function("string") { args -> args.string(0) }
		function("fail") { throw ModuleError("ERR_ECHO", "It failed") }
		function("crash") { error("It broke") }
		asyncFunction("fail") { throw ModuleError("ERR_ECHO", "It failed later") }
		asyncFunction("wait") { args -> delay(args.long(0)); args.long(0) }
		function("tick") { args -> for (at in 0 until args.int(0)) emit("tick", mapOf("at" to at, "bytes" to byteArrayOf(at.toByte()))) }
		asyncFunction("paint", Dispatchers.Main) { args -> element<BoxElement>(args.int(0)).paint(args.string(1)) }
		asyncFunction("look", Dispatchers.Main) { args -> element<BoxElement>(args.int(0)).look() }
	}

	private fun copy(value: Any?): Any? = when (value) {
		is Args -> List(value.size) { copy(value[it]) }
		is Options -> value.keys.associateWith { copy(value[it]) }
		else -> value
	}
}
