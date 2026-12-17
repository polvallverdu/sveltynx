package dev.sveltynx.echo

import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.SharedObject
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

		function("counters") { args -> List(args.int(0)) { Counter(it) } }
		function("countOf") { args -> args.sharedObject<Counter>(0).count }
		function("released") { Counter.released }
		sharedClass<Counter>("Counter") {
			constructor { args -> Counter(args.intOrNull(0) ?: 0) }
			function("add") { counter, args -> counter.add(args.int(0)) }
			asyncFunction("addLater") { counter, args ->
				delay(args.long(1))
				counter.count + args.int(0)
			}
			function("addFrom") { counter, args -> counter.add(args.sharedObject<Counter>(0).count) }
			function("self") { counter, _ -> counter }
			function("copy") { counter, _ -> Counter(counter.count) }
			function("tick") { counter, args -> repeat(args.int(0)) { counter.emit("tick", it) } }
			function("watched") { counter, _ -> counter.watched.toList() }
			property("count", { it.count }) { counter, args -> counter.count = args.int(0) }
			property("name", { "counter" })
		}
		asyncFunction("paint", Dispatchers.Main) { args -> element<BoxElement>(args.int(0)).paint(args.string(1)) }
		asyncFunction("look", Dispatchers.Main) { args -> element<BoxElement>(args.int(0)).look() }
	}

	private fun copy(value: Any?): Any? = when (value) {
		is Args -> List(value.size) { copy(value[it]) }
		is Options -> value.keys.associateWith { copy(value[it]) }
		else -> value
	}
}

/** An object for the checks of shared objects. */
class Counter(var count: Int) : SharedObject() {
	val watched = mutableSetOf<String>()

	fun add(by: Int): Int {
		count += by
		emit("change", count)
		return count
	}

	override fun onObserve(event: String, observed: Boolean) {
		if (observed) watched.add(event) else watched.remove(event)
	}

	override fun onRelease() {
		released++
	}

	companion object {
		var released = 0
	}
}
