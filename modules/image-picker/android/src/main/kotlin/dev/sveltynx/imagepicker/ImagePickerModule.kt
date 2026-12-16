package dev.sveltynx.imagepicker

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.activity.result.contract.ActivityResultContracts.OpenMultipleDocuments
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.contentUri
import java.util.concurrent.atomic.AtomicBoolean

class ImagePickerModule : Module() {
	private val isOpen = AtomicBoolean()

	init {
		asyncFunction("openLibrary") { args ->
			val options = args.options(0)
			refuseEditing(options)
			val picked = alone { if (options.booleanOrNull("legacy") == true) pickOldWay(options) else pick(options) }
			picked.orEmpty().map { uri ->
				Media(context, options).copy(uri, nameOf(uri)) + ("assetId" to assetIdOf(uri))
			}
		}

		asyncFunction("openCamera") { args ->
			val options = args.options(0)
			refuseEditing(options)
			if (requestPermissions(Manifest.permission.CAMERA)["granted"] != true) {
				throw ModuleError("ERR_MISSING_CAMERA_PERMISSION", "The user did not let the app use the camera")
			}
			val isVideo = "images" !in kinds(options)
			val file = newFile(context, if (isVideo) "mp4" else "jpg")
			val isDone = try {
				alone { launch(Camera(isVideo, options), context.contentUri(file)) } ?: false
			} catch (error: ActivityNotFoundException) {
				throw ModuleError("ERR_NO_CAMERA", "The phone has no camera app", error)
			} finally {
				if (file.length() == 0L) file.delete()
			}
			if (!isDone || !file.exists()) {
				file.delete()
				return@asyncFunction null
			}
			listOf(Media(context, options).keep(file, file.name, if (isVideo) "video/mp4" else "image/jpeg"))
		}

		asyncFunction("getCameraPermissions") { permissions(Manifest.permission.CAMERA) }
		asyncFunction("requestCameraPermissions") { requestPermissions(Manifest.permission.CAMERA) }
		// Android's picker gives what the user chose, and asks for nothing.
		for (name in listOf("getLibraryPermissions", "requestLibraryPermissions")) asyncFunction(name) {
			permissionResponse("granted", true) + ("accessPrivileges" to "all")
		}
	}

	/** Null if a picker is open already, as after a second tap. */
	private suspend fun <Result> alone(open: suspend () -> Result): Result? {
		if (!isOpen.compareAndSet(false, true)) return null
		return try { open() } finally { isOpen.set(false) }
	}

	private fun refuseEditing(options: Options) {
		if (options.booleanOrNull("allowsEditing") == true) {
			throw ModuleError("ERR_UNAVAILABLE", "Android has no screen to crop a picture, so allowsEditing works only on iOS")
		}
	}

	private fun kinds(options: Options) = options.list("mediaTypes").let { list -> List(list.size) { list.string(it) } }

	private suspend fun pick(options: Options): List<Uri> {
		val kinds = kinds(options)
		val type = when {
			"videos" !in kinds -> PickVisualMedia.ImageOnly
			"images" !in kinds -> PickVisualMedia.VideoOnly
			else -> PickVisualMedia.ImageAndVideo
		}
		val tab = if (options.stringOrNull("defaultTab") == "albums") PickVisualMedia.DefaultTab.AlbumsTab
			else PickVisualMedia.DefaultTab.PhotosTab
		val limit = options.int("selectionLimit")
		if (options.booleanOrNull("allowsMultipleSelection") != true || limit == 1) {
			return listOfNotNull(launch(PickVisualMedia(), PickVisualMediaRequest(mediaType = type, defaultTab = tab)))
		}
		val ordered = options.booleanOrNull("orderedSelection") == true
		if (limit == 0) {
			return launch(
				PickMultipleVisualMedia(),
				PickVisualMediaRequest(mediaType = type, isOrderedSelection = ordered, defaultTab = tab),
			)
		}
		// Android refuses a limit above its own, and old versions may not keep to it.
		val most = if (hasLimit()) MediaStore.getPickImagesMaxLimit() else Int.MAX_VALUE
		return launch(
			PickMultipleVisualMedia(limit.coerceAtMost(most)),
			PickVisualMediaRequest(
				mediaType = type, maxItems = limit.coerceAtMost(most), isOrderedSelection = ordered, defaultTab = tab,
			),
		).take(limit)
	}

	private suspend fun pickOldWay(options: Options): List<Uri> {
		val types = kinds(options).map { if (it == "images") "image/*" else "video/*" }.toTypedArray()
		val limit = options.int("selectionLimit")
		if (options.booleanOrNull("allowsMultipleSelection") != true || limit == 1) {
			return listOfNotNull(launch(OpenDocument(), types))
		}
		return launch(OpenMultipleDocuments(), types).let { if (limit == 0) it else it.take(limit) }
	}

	private fun nameOf(uri: Uri): String? =
		context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
			if (it.moveToFirst() && !it.isNull(0)) it.getString(0) else null
		}

	/** Only the old picker tells, and only for what is in the phone's library. */
	private fun assetIdOf(uri: Uri): String? {
		if (uri.authority != "com.android.providers.media.documents") return null
		return DocumentsContract.getDocumentId(uri).substringAfter(':')
	}
}

private fun hasLimit() = android.os.Build.VERSION.SDK_INT >= 33

/** The phone's camera app. It writes in the given file. */
private class Camera(private val isVideo: Boolean, private val options: Options) :
	ActivityResultContract<Uri, Boolean>() {
	override fun createIntent(context: Context, input: Uri) =
		Intent(if (isVideo) MediaStore.ACTION_VIDEO_CAPTURE else MediaStore.ACTION_IMAGE_CAPTURE).apply {
			putExtra(MediaStore.EXTRA_OUTPUT, input)
			addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
			val seconds = options.int("videoMaxDuration")
			if (isVideo && seconds > 0) putExtra(MediaStore.EXTRA_DURATION_LIMIT, seconds)
			// Nothing official, so each maker's camera looks for another one, or for none.
			val isFront = options.stringOrNull("cameraType") == "front"
			putExtra(if (isFront) "android.intent.extras.LENS_FACING_FRONT" else "android.intent.extras.LENS_FACING_BACK", 1)
			putExtra("android.intent.extras.CAMERA_FACING", if (isFront) 1 else 0)
			putExtra("android.intent.extra.USE_FRONT_CAMERA", isFront)
		}

	override fun parseResult(resultCode: Int, intent: Intent?) = resultCode == Activity.RESULT_OK
}
