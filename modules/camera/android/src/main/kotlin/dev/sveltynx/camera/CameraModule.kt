package dev.sveltynx.camera

import android.Manifest
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import java.io.IOException

class CameraModule : Module() {
	init {
		asyncFunction("getPermissions") { permissions(Manifest.permission.CAMERA) }
		asyncFunction("requestPermissions") { requestPermissions(Manifest.permission.CAMERA) }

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
