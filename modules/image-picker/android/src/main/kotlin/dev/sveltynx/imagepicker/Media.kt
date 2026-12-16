package dev.sveltynx.imagepicker

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.util.Base64
import android.webkit.MimeTypeMap
import androidx.exifinterface.media.ExifInterface
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.openFile
import java.io.File
import java.io.IOException
import java.util.UUID

internal fun newFile(context: Context, ending: String) =
	File(File(context.cacheDir, "ImagePicker").apply { mkdirs() }, "${UUID.randomUUID()}.$ending")

/** Makes an `ImagePickerAsset` of a file. */
internal class Media(private val context: Context, options: Options) {
	private val quality = options.double("quality")
	private val wantsBase64 = options.booleanOrNull("base64") == true
	private val wantsExif = options.booleanOrNull("exif") == true

	/** The app may read what was picked only for now, so it gets a copy. */
	fun copy(uri: Uri, name: String?): Map<String, Any?> {
		val type = context.contentResolver.getType(uri) ?: "image/jpeg"
		val file = newFile(context, MimeTypeMap.getSingleton().getExtensionFromMimeType(type) ?: "bin")
		try {
			context.openFile(uri.toString()).use { input -> file.outputStream().use(input::copyTo) }
			return keep(file, name ?: file.name, type)
		} catch (error: IOException) {
			file.delete()
			throw ModuleError("ERR_FAILED_TO_READ", "What was picked could not be read: ${error.message}", error)
		}
	}

	fun keep(file: File, name: String, type: String): Map<String, Any?> =
		if (type.startsWith("video/")) video(file, name, type) else image(file, name, type)

	private fun video(file: File, name: String, type: String): Map<String, Any?> {
		val reader = MediaMetadataRetriever()
		try {
			reader.setDataSource(file.path)
			fun number(key: Int) = reader.extractMetadata(key)?.toIntOrNull() ?: 0
			val width = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
			val height = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
			val isTurned = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION) % 180 != 0
			return asset(file, name, type, if (isTurned) height to width else width to height) + mapOf(
				"type" to "video",
				"duration" to number(MediaMetadataRetriever.METADATA_KEY_DURATION),
			)
		} catch (error: RuntimeException) {
			throw ModuleError("ERR_FAILED_TO_READ", "Android could not read the video", error)
		} finally {
			reader.release()
		}
	}

	private fun image(original: File, name: String, type: String): Map<String, Any?> {
		val exif = try { ExifInterface(original) } catch (_: IOException) { null }
		// PNG has no quality to lose, and GIF would stop moving.
		val isRaw = quality >= 1 || type == "image/png" || type == "image/gif"
		val file = if (isRaw) original else compress(original, exif)
		val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
		BitmapFactory.decodeFile(file.path, size)
		val isTurned = isRaw && exif != null && exif.rotationDegrees % 180 != 0
		return asset(
			file,
			if (isRaw) name else "${name.substringBeforeLast('.')}.jpg",
			if (isRaw) type else "image/jpeg",
			if (isTurned) size.outHeight to size.outWidth else size.outWidth to size.outHeight,
		) + buildMap {
			put("type", "image")
			if (wantsBase64) put("base64", Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
			if (wantsExif) put("exif", exif?.let(::describe))
		}
	}

	private fun asset(file: File, name: String, type: String, size: Pair<Int, Int>) = mapOf<String, Any?>(
		"uri" to Uri.fromFile(file).toString(),
		"width" to size.first.coerceAtLeast(0),
		"height" to size.second.coerceAtLeast(0),
		"fileName" to name,
		"fileSize" to file.length(),
		"mimeType" to type,
	)

	private fun compress(original: File, exif: ExifInterface?): File {
		val picture = BitmapFactory.decodeFile(original.path)
			?: throw ModuleError("ERR_FAILED_TO_READ", "Android does not know this kind of picture")
		val matrix = Matrix().apply {
			if (exif?.isFlipped == true) postScale(-1f, 1f)
			postRotate((exif?.rotationDegrees ?: 0).toFloat())
		}
		val upright = if (matrix.isIdentity) picture
			else Bitmap.createBitmap(picture, 0, 0, picture.width, picture.height, matrix, true)
		val file = newFile(context, "jpg")
		file.outputStream().use { upright.compress(Bitmap.CompressFormat.JPEG, (quality * 100).toInt(), it) }
		if (exif != null) {
			ExifInterface(file).apply {
				for (tag in TEXTS + DECIMALS + (NUMBERS - ABOUT_THE_FILE)) {
					exif.getAttribute(tag)?.let { setAttribute(tag, it) }
				}
				saveAttributes()
			}
		}
		original.delete()
		return file
	}

	private fun describe(exif: ExifInterface): Map<String, Any?> = buildMap {
		for (tag in TEXTS) exif.getAttribute(tag)?.let { put(tag, it) }
		for (tag in DECIMALS) if (exif.hasAttribute(tag)) put(tag, exif.getAttributeDouble(tag, 0.0))
		for (tag in NUMBERS) if (exif.hasAttribute(tag)) put(tag, exif.getAttributeInt(tag, 0))
		// As a number with its sign, which its own tag does not have.
		exif.latLong?.let { (latitude, longitude) ->
			put(ExifInterface.TAG_GPS_LATITUDE, latitude)
			put(ExifInterface.TAG_GPS_LONGITUDE, longitude)
		}
		exif.getAltitude(Double.NaN).takeIf { !it.isNaN() }?.let { put(ExifInterface.TAG_GPS_ALTITUDE, it) }
	}
}

private val ABOUT_THE_FILE = setOf(
	ExifInterface.TAG_IMAGE_WIDTH,
	ExifInterface.TAG_IMAGE_LENGTH,
	ExifInterface.TAG_PIXEL_X_DIMENSION,
	ExifInterface.TAG_PIXEL_Y_DIMENSION,
	ExifInterface.TAG_ORIENTATION,
)
private val TEXTS = setOf(
	ExifInterface.TAG_ARTIST,
	ExifInterface.TAG_COPYRIGHT,
	ExifInterface.TAG_DATETIME,
	ExifInterface.TAG_DATETIME_DIGITIZED,
	ExifInterface.TAG_DATETIME_ORIGINAL,
	ExifInterface.TAG_EXIF_VERSION,
	ExifInterface.TAG_GPS_ALTITUDE_REF,
	ExifInterface.TAG_GPS_DATESTAMP,
	ExifInterface.TAG_GPS_DEST_BEARING_REF,
	ExifInterface.TAG_GPS_DEST_DISTANCE_REF,
	ExifInterface.TAG_GPS_DEST_LATITUDE_REF,
	ExifInterface.TAG_GPS_DEST_LONGITUDE_REF,
	ExifInterface.TAG_GPS_IMG_DIRECTION_REF,
	ExifInterface.TAG_GPS_LATITUDE,
	ExifInterface.TAG_GPS_LATITUDE_REF,
	ExifInterface.TAG_GPS_LONGITUDE,
	ExifInterface.TAG_GPS_LONGITUDE_REF,
	ExifInterface.TAG_GPS_MAP_DATUM,
	ExifInterface.TAG_GPS_MEASURE_MODE,
	ExifInterface.TAG_GPS_PROCESSING_METHOD,
	ExifInterface.TAG_GPS_SATELLITES,
	ExifInterface.TAG_GPS_SPEED_REF,
	ExifInterface.TAG_GPS_STATUS,
	ExifInterface.TAG_GPS_TIMESTAMP,
	ExifInterface.TAG_GPS_TRACK_REF,
	ExifInterface.TAG_IMAGE_DESCRIPTION,
	ExifInterface.TAG_IMAGE_UNIQUE_ID,
	ExifInterface.TAG_LENS_MAKE,
	ExifInterface.TAG_LENS_MODEL,
	ExifInterface.TAG_MAKE,
	ExifInterface.TAG_MODEL,
	ExifInterface.TAG_OFFSET_TIME,
	ExifInterface.TAG_OFFSET_TIME_ORIGINAL,
	ExifInterface.TAG_SOFTWARE,
	ExifInterface.TAG_SUBSEC_TIME,
	ExifInterface.TAG_SUBSEC_TIME_DIGITIZED,
	ExifInterface.TAG_SUBSEC_TIME_ORIGINAL,
	ExifInterface.TAG_USER_COMMENT,
)
private val DECIMALS = setOf(
	ExifInterface.TAG_APERTURE_VALUE,
	ExifInterface.TAG_BRIGHTNESS_VALUE,
	ExifInterface.TAG_COMPRESSED_BITS_PER_PIXEL,
	ExifInterface.TAG_DIGITAL_ZOOM_RATIO,
	ExifInterface.TAG_EXPOSURE_BIAS_VALUE,
	ExifInterface.TAG_EXPOSURE_INDEX,
	ExifInterface.TAG_EXPOSURE_TIME,
	ExifInterface.TAG_FLASH_ENERGY,
	ExifInterface.TAG_FOCAL_LENGTH,
	ExifInterface.TAG_FOCAL_PLANE_X_RESOLUTION,
	ExifInterface.TAG_FOCAL_PLANE_Y_RESOLUTION,
	ExifInterface.TAG_F_NUMBER,
	ExifInterface.TAG_GPS_ALTITUDE,
	ExifInterface.TAG_GPS_DEST_BEARING,
	ExifInterface.TAG_GPS_DEST_DISTANCE,
	ExifInterface.TAG_GPS_DOP,
	ExifInterface.TAG_GPS_IMG_DIRECTION,
	ExifInterface.TAG_GPS_SPEED,
	ExifInterface.TAG_GPS_TRACK,
	ExifInterface.TAG_MAX_APERTURE_VALUE,
	ExifInterface.TAG_SHUTTER_SPEED_VALUE,
	ExifInterface.TAG_SUBJECT_DISTANCE,
	ExifInterface.TAG_X_RESOLUTION,
	ExifInterface.TAG_Y_RESOLUTION,
)
private val NUMBERS = setOf(
	ExifInterface.TAG_COLOR_SPACE,
	ExifInterface.TAG_CONTRAST,
	ExifInterface.TAG_CUSTOM_RENDERED,
	ExifInterface.TAG_EXPOSURE_MODE,
	ExifInterface.TAG_EXPOSURE_PROGRAM,
	ExifInterface.TAG_FLASH,
	ExifInterface.TAG_FOCAL_LENGTH_IN_35MM_FILM,
	ExifInterface.TAG_FOCAL_PLANE_RESOLUTION_UNIT,
	ExifInterface.TAG_GAIN_CONTROL,
	ExifInterface.TAG_GPS_DIFFERENTIAL,
	ExifInterface.TAG_IMAGE_LENGTH,
	ExifInterface.TAG_IMAGE_WIDTH,
	ExifInterface.TAG_LIGHT_SOURCE,
	ExifInterface.TAG_METERING_MODE,
	ExifInterface.TAG_ORIENTATION,
	ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY,
	ExifInterface.TAG_PIXEL_X_DIMENSION,
	ExifInterface.TAG_PIXEL_Y_DIMENSION,
	ExifInterface.TAG_RESOLUTION_UNIT,
	ExifInterface.TAG_SATURATION,
	ExifInterface.TAG_SCENE_CAPTURE_TYPE,
	ExifInterface.TAG_SENSING_METHOD,
	ExifInterface.TAG_SHARPNESS,
	ExifInterface.TAG_SUBJECT_DISTANCE_RANGE,
	ExifInterface.TAG_WHITE_BALANCE,
	ExifInterface.TAG_Y_CB_CR_POSITIONING,
)
