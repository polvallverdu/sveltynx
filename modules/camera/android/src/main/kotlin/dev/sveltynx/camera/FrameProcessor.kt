package dev.sveltynx.camera

import android.content.Context
import android.content.pm.PackageManager
import androidx.camera.core.ImageProxy
import dev.sveltynx.ModuleError

/**
 * An app's own look at each picture of the camera, in Kotlin. `<CameraView frameProcessor="name">`
 * makes one when the camera starts and closes it when the camera stops. It gets the frames on a
 * thread of its own; frames that come while it is busy are dropped. What it returns, unless null,
 * goes to `onframeresult`: return null for most frames, as each result wakes JavaScript.
 *
 * The app names it in the manifest of its module:
 *
 * ```xml
 * <meta-data android:name="dev.sveltynx.camera.processor.brightness" android:value="com.example.Brightness" />
 * ```
 *
 * The class has a constructor without arguments, or one that takes a [Context].
 */
interface FrameProcessor : AutoCloseable {
	/** The frame is closed after this returns, so keep nothing of it. */
	fun process(frame: ImageProxy): Map<String, Any?>?

	override fun close() {}
}

private const val PREFIX = "dev.sveltynx.camera.processor."

internal fun Context.frameProcessor(name: String): FrameProcessor {
	val names = packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA).metaData
	val found = names?.getString(PREFIX + name) ?: throw ModuleError(
		"ERR_NO_FRAME_PROCESSOR",
		"The app has no frame processor \"$name\". A module names it with <meta-data android:name=\"$PREFIX$name\">",
	)
	val type = Class.forName(found)
	val made = runCatching { type.getConstructor(Context::class.java).newInstance(applicationContext) }
		.recoverCatching { if (it is NoSuchMethodException) type.getConstructor().newInstance() else throw it }
		.getOrThrow()
	return made as? FrameProcessor ?: throw ModuleError("ERR_NO_FRAME_PROCESSOR", "$found is not a FrameProcessor")
}
