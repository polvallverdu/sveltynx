package dev.sveltynx.camera

import android.Manifest
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import java.io.IOException
import kotlinx.coroutines.Dispatchers

class CameraModule : Module() {
	init {
		asyncFunction("getPermissions") { permissions(Manifest.permission.CAMERA) }
		asyncFunction("requestPermissions") { requestPermissions(Manifest.permission.CAMERA) }

		asyncFunction("getMicrophonePermissions") { permissions(Manifest.permission.RECORD_AUDIO) }
		asyncFunction("requestMicrophonePermissions") { requestPermissions(Manifest.permission.RECORD_AUDIO) }

		asyncFunction("takePicture", on = Dispatchers.Main) { args ->
			val options = args.options(1)
			element<CameraElement>(args.int(0)).view.takePicture(
				options.doubleOrNull("quality") ?: 1.0,
				options.doubleOrNull("maxSize"),
				options.booleanOrNull("base64") ?: false,
				options.booleanOrNull("mirror") ?: false,
			)
		}
		asyncFunction("record", on = Dispatchers.Main) { args ->
			val options = args.options(1)
			element<CameraElement>(args.int(0)).view.record(
				options.doubleOrNull("maxDuration"),
				options.doubleOrNull("maxFileSize")?.toLong(),
			)
		}
		asyncFunction("stopRecording", on = Dispatchers.Main) { args ->
			element<CameraElement>(args.int(0)).view.stopRecording()
		}
		asyncFunction("focus", on = Dispatchers.Main) { args ->
			element<CameraElement>(args.int(0)).view.focus(args.double(1), args.double(2))
		}

		asyncFunction("scanFromURL") { args ->
			val types = args.list(1).let { list -> List(list.size) { list.string(it) } }
			val scanner = createScanner(context, types.toSet()) ?: throw ModuleError("ERR_NO_SCANNER", NO_SCANNER)
			scanner.use {
				val picture = try {
					context.readPicture(args.string(0))
				} catch (error: IOException) {
					throw ModuleError("ERR_PICTURE", "${args.string(0)} could not be read: ${error.message}", error)
				}
				val codes = try {
					it.read(picture.bitmap)
				} catch (early: NotReady) {
					throw ModuleError("ERR_SCANNER_NOT_READY", early.message ?: "The scanner is not ready", early)
				}
				codes.map { code -> code.copy(corners = code.corners.map(picture::original)).toMap() }
			}
		}
	}
}

internal const val NO_SCANNER =
	"The app was built without a scanner. \"media.scanner\" in sveltynx.config.js turns it on"
