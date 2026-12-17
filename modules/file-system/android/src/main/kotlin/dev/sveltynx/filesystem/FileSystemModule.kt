package dev.sveltynx.filesystem

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.StatFs
import android.provider.DocumentsContract
import android.util.Base64
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenMultipleDocuments
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.contentUri
import dev.sveltynx.fileOf
import java.io.IOException
import java.security.MessageDigest

class FileSystemModule : Module() {
	private val files by lazy { Places(context) }
	private val transfers by lazy {
		Transfers(context) { id, done, total -> emit("progress", mapOf("id" to id, "done" to done, "total" to total)) }
	}

	init {
		function("folders") {
			mapOf(
				"document" to "${Uri.fromFile(context.filesDir)}/",
				"cache" to "${Uri.fromFile(context.cacheDir)}/",
				"bundle" to "asset:///",
			)
		}
		both("space") {
			val disk = StatFs(context.filesDir.path)
			mapOf("total" to disk.totalBytes, "available" to disk.availableBytes)
		}

		both("stat") { args -> files.stat(args.string(0), args.boolean(1)) }
		both("list") { args -> files.list(args.string(0)) }
		both("createFile") { args ->
			val options = args.options(1)
			files.createFile(
				args.string(0), options.booleanOrNull("intermediates") == true, options.booleanOrNull("overwrite") == true,
			)
		}
		both("createDirectory") { args ->
			val options = args.options(1)
			files.createDirectory(
				args.string(0),
				options.booleanOrNull("intermediates") == true,
				options.booleanOrNull("overwrite") == true,
				options.booleanOrNull("idempotent") == true,
			)
		}
		both("delete") { args -> files.delete(args.string(0)) }
		both("copy") { args -> files.place(args.string(0), args.string(1), args.boolean(2), isMove = false) }
		both("move") { args -> files.place(args.string(0), args.string(1), args.boolean(2), isMove = true) }

		both("read") { args ->
			val bytes = files.read(args.string(0), args.longOrNull(2) ?: 0, args.longOrNull(3))
			when (args.string(1)) {
				"utf8" -> String(bytes)
				"base64" -> Base64.encodeToString(bytes, Base64.NO_WRAP)
				else -> bytes
			}
		}
		both("write") { args ->
			val content = args[1]
			val bytes = when {
				content is ByteArray -> content
				args.string(2) == "base64" -> decode(args.string(1))
				else -> args.string(1).toByteArray()
			}
			files.write(args.string(0), bytes, args.boolean(3))
		}
		both("digest") { args ->
			val digest = MessageDigest.getInstance(args.string(1))
			files.open(args.string(0)).use { input ->
				val buffer = ByteArray(1 shl 16)
				while (true) {
					val count = input.read(buffer)
					if (count < 0) break
					digest.update(buffer, 0, count)
				}
			}
			digest.digest().joinToString("") { "%02x".format(it) }
		}
		both("contentUri") { args ->
			val uri = args.string(0)
			if (uri.startsWith("content:")) uri else context.contentUri(fileOf(uri)).toString()
		}

		function("open") { args -> told { Handle(context, args.string(0), args.string(1)) } }
		sharedClass<Handle>("FileHandle") {
			function("close") { handle, _ -> handle.close() }
			function("readBytesSync") { handle, args -> told { handle.read(args.int(0)) } }
			asyncFunction("readBytes") { handle, args -> told { handle.read(args.int(0)) } }
			function("writeBytesSync") { handle, args -> told { handle.write(args.bytes(0)) } }
			asyncFunction("writeBytes") { handle, args -> told { handle.write(args.bytes(0)) } }
			// Null once it is closed.
			property("offset", { if (it.isOpen) it.offset else null }) { handle, args -> handle.offset = args.long(0) }
			property("size", { if (it.isOpen) it.size else null })
		}

		function("watch") { args -> Watcher(args.string(0), args.options(1)) }
		sharedClass<Watcher>("Watcher") {}

		asyncFunction("pick") { args ->
			val options = args.options(0)
			val types = options.list("mimeTypes").let { list -> Array(list.size) { list.string(it) } }
			val start = options.stringOrNull("initialUri")?.let(Uri::parse)
			if (options.boolean("multipleFiles")) {
				launch(object : OpenMultipleDocuments() {
					override fun createIntent(context: Context, input: Array<String>) =
						super.createIntent(context, input).from(start)
				}, types).map { it.toString() }
			} else {
				listOfNotNull(launch(object : OpenDocument() {
					override fun createIntent(context: Context, input: Array<String>) =
						super.createIntent(context, input).from(start)
				}, types)?.toString())
			}
		}

		asyncFunction("download") { args -> transfers.download(args.int(0), args.options(1)) }
		asyncFunction("upload") { args -> transfers.upload(args.int(0), args.options(1)) }
		asyncFunction("stop") { args -> transfers.stop(args.int(0), args.boolean(1)) }
		asyncFunction("discard") { args -> transfers.discard(args.string(0)) }
	}

	override fun onDestroy() {
		// Closing a connection is not for the main thread.
		Thread { transfers.stopAll() }.start()
	}

	/** For JavaScript's `textSync` and `text`. */
	private fun both(name: String, body: (Args) -> Any?) {
		function(name) { args -> told { body(args) } }
		asyncFunction(name) { args -> told { body(args) } }
	}

	/** Says what failed in words JavaScript has codes for. */
	private inline fun <Value> told(body: () -> Value): Value = try {
		body()
	} catch (error: IOException) {
		throw ModuleError("ERR_FILE_SYSTEM", error.message ?: "The phone could not do it", error)
	} catch (error: SecurityException) {
		throw ModuleError("ERR_PERMISSION", "The app may not do this: ${error.message}", error)
	}

	private fun decode(text: String) = try {
		Base64.decode(text, Base64.DEFAULT)
	} catch (error: IllegalArgumentException) {
		throw ModuleError("ERR_INVALID_ARGUMENT", "The text is not in Base64", error)
	}
}

private fun Intent.from(start: Uri?) = apply {
	if (start != null) putExtra(DocumentsContract.EXTRA_INITIAL_URI, start)
}
