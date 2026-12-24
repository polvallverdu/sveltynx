package dev.sveltynx.camera

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.PointF
import android.os.SystemClock
import android.util.Size
import android.view.Surface
import android.widget.FrameLayout
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCase
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.Observer
import androidx.lifecycle.lifecycleScope
import dev.sveltynx.ModuleError
import java.io.File
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.max
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Shows the camera while it is in sight, and looks for codes on a thread of its own. */
@SuppressLint("ViewConstructor")
class CameraFrame(
	private val activity: FragmentActivity,
	private val send: (event: String, detail: Map<String, Any?>) -> Unit,
) : FrameLayout(activity) {
	var isFront = false
	var isActive = true
	var hasTorch = false
	/** What to look for. Null to look for nothing. */
	var types: Set<String>? = null
	/** From 0, the widest, to 1, the closest the camera goes. */
	var zoom = 0f
	var flash = "off"
	/** "picture" or "video": what the camera is ready to take. */
	var mode = "picture"
	var videoQuality: String? = null
	var isMuted = false
	/** The name of the app's frame processor, or null. */
	var processor: String? = null

	/** What cannot change while the camera runs. */
	private data class Setup(
		val isFront: Boolean,
		val scans: Boolean,
		val mode: String,
		val quality: String?,
		val processor: String?,
	)

	private val preview = PreviewView(activity).apply {
		// It moves, fades and gets round corners with the page.
		implementationMode = PreviewView.ImplementationMode.COMPATIBLE
		scaleType = PreviewView.ScaleType.FILL_CENTER
	}
	private var running: Setup? = null
	private var starting: Job? = null
	private var cases: List<UseCase> = emptyList()
	private var camera: Camera? = null
	private var provider: ProcessCameraProvider? = null
	private var reader: Reader? = null
	private var pictures: ImageCapture? = null
	private var films: VideoCapture<Recorder>? = null
	private var recording: Recording? = null
	private var isInSight = false
	private var isClosed = false
	private var saidNo = false
	private var isReady = false

	/** The user may have answered the question for the permission, here or in the phone's settings. */
	private val onResume = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) update() }
	private val onStream = Observer<PreviewView.StreamState> { state ->
		if (state != PreviewView.StreamState.STREAMING || isReady || running == null) return@Observer
		isReady = true
		send("ready", emptyMap())
	}
	private val onState = Observer<CameraState> { state ->
		state.error?.let { fail(it.cause?.message ?: reasonOf(it.code)) }
	}

	init {
		setBackgroundColor(Color.BLACK)
		addView(preview, LayoutParams(-1, -1))
		activity.lifecycle.addObserver(onResume)
		preview.previewStreamState.observe(activity, onStream)
	}

	/** Also when another page covers this one, or another app the whole. */
	override fun onVisibilityAggregated(isVisible: Boolean) {
		super.onVisibilityAggregated(isVisible)
		isInSight = isVisible
		update()
	}

	/** Lynx places this view but not what is inside, which changes by itself. */
	override fun requestLayout() {
		super.requestLayout()
		if (width > 0) post(::layOut)
	}

	private fun layOut() {
		if (!isLayoutRequested || width == 0) return
		measure(
			MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
			MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
		)
		layout(left, top, right, bottom)
	}

	override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
		super.onLayout(changed, left, top, right, bottom)
		turn()
	}

	/** Starts, changes or stops the camera, for what the page and the phone say now. */
	fun update() {
		// Android tells of the visibility before this class has its fields.
		@Suppress("SENSELESS_COMPARISON")
		if (preview == null) return
		val types = types
		reader?.types = types.orEmpty()
		val wanted = if (isInSight && isActive && !isClosed) {
			Setup(isFront, types != null, mode, videoQuality, processor)
		} else {
			null
		}
		if (wanted == running) {
			light()
			return
		}
		stop()
		if (wanted == null) return
		if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
			// Once, and not each time the app comes back.
			if (!saidNo) fail("The app may not use the camera. Ask with requestCameraPermissionsAsync")
			saidNo = true
			return
		}
		saidNo = false
		running = wanted
		starting = activity.lifecycleScope.launch {
			try {
				start(wanted)
			} catch (canceled: CancellationException) {
				throw canceled
			} catch (error: Exception) {
				fail(error.message ?: error.toString())
			}
		}
	}

	private suspend fun start(setup: Setup) {
		val provider = ProcessCameraProvider.awaitInstance(activity).also { provider = it }
		val selector = if (setup.isFront) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
		if (!provider.hasCamera(selector)) {
			return fail("This phone has no ${if (setup.isFront) "front" else "back"} camera")
		}
		// Both have the same shape, so a place in one is the same place in the other.
		val shape = AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY
		val picture = Preview.Builder()
			.setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(shape).build())
			.build()
		picture.surfaceProvider = preview.surfaceProvider
		cases = listOf(picture)
		if (setup.mode == "video") {
			films = VideoCapture.withOutput(Recorder.Builder().setQualitySelector(qualityOf(setup.quality)).build())
			cases += films!!
		} else {
			pictures = ImageCapture.Builder()
				.setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
				.setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(shape).build())
				.build()
			cases += pictures!!
		}
		if (setup.scans || setup.processor != null) {
			val frames = ImageAnalysis.Builder()
				.setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
				.setResolutionSelector(
					ResolutionSelector.Builder().setAspectRatioStrategy(shape).setResolutionStrategy(
						ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER),
					).build(),
				)
				.build()
			val reader = Reader(types.orEmpty(), setup.processor?.let { activity.frameProcessor(it) }).also { reader = it }
			frames.setAnalyzer(reader.thread, reader)
			cases += frames
		}
		turn()
		camera = provider.bindToLifecycle(activity, selector, *cases.toTypedArray()).also {
			it.cameraInfo.cameraState.observe(activity, onState)
		}
		light()
	}

	private fun stop() {
		starting?.cancel()
		// Its promise gets the film so far.
		recording?.stop()
		recording = null
		pictures = null
		films = null
		camera?.cameraInfo?.cameraState?.removeObserver(onState)
		if (cases.isNotEmpty()) provider?.unbind(*cases.toTypedArray())
		reader?.close()
		reader = null
		cases = emptyList()
		camera = null
		running = null
		isReady = false
	}

	fun close() {
		isClosed = true
		stop()
		activity.lifecycle.removeObserver(onResume)
		preview.previewStreamState.removeObserver(onStream)
	}

	/** The activity stays the same when the phone turns, so the camera has to be told. */
	private fun turn() {
		val rotation = display?.rotation ?: Surface.ROTATION_0
		for (case in cases) when (case) {
			is Preview -> case.targetRotation = rotation
			is ImageAnalysis -> case.targetRotation = rotation
			is ImageCapture -> case.targetRotation = rotation
			is VideoCapture<*> -> case.targetRotation = rotation
		}
	}

	/** What can change while the camera runs: the light, the flash and the zoom. */
	private fun light() {
		val camera = camera ?: return
		if (camera.cameraInfo.hasFlashUnit()) camera.cameraControl.enableTorch(hasTorch)
		pictures?.flashMode = when (flash) {
			"on" -> ImageCapture.FLASH_MODE_ON
			"auto" -> ImageCapture.FLASH_MODE_AUTO
			else -> ImageCapture.FLASH_MODE_OFF
		}
		camera.cameraControl.setLinearZoom(zoom.coerceIn(0f, 1f))
	}

	private fun qualityOf(name: String?): QualitySelector {
		val quality = when (name) {
			"2160p" -> Quality.UHD
			"1080p" -> Quality.FHD
			"720p" -> Quality.HD
			"480p" -> Quality.SD
			else -> return QualitySelector.from(Quality.HIGHEST)
		}
		// A phone without it gets the closest it has.
		return QualitySelector.from(quality, FallbackStrategy.higherQualityOrLowerThan(quality))
	}

	private fun folder() = File(activity.cacheDir, "Camera").apply { mkdirs() }

	/**
	 * A photo in the app's cache, standing as the phone stood, as JPEG. [quality] is from 0 to 1,
	 * and [maxSize] the most pixels of the longer side.
	 * [mirror] keeps a front camera's photo as the preview showed it.
	 */
	suspend fun takePicture(quality: Double, maxSize: Double?, base64: Boolean, mirror: Boolean): Map<String, Any?> {
		val capture = pictures ?: throw ModuleError(
			"ERR_CAMERA_NOT_READY",
			if (mode == "picture") "The camera is not running" else "The camera is in the mode \"video\"",
		)
		val wasFront = running?.isFront == true
		val image = suspendCancellableCoroutine { done ->
			capture.takePicture(
				ContextCompat.getMainExecutor(activity),
				object : ImageCapture.OnImageCapturedCallback() {
					override fun onCaptureSuccess(image: ImageProxy) = done.resume(image)
					override fun onError(error: ImageCaptureException) = done.resumeWithException(
						ModuleError("ERR_PICTURE", error.message ?: "The photo failed", error),
					)
				},
			)
		}
		return kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
			val bitmap = image.use {
				val raw = it.toBitmap()
				val turn = android.graphics.Matrix().apply {
					postRotate(it.imageInfo.rotationDegrees.toFloat())
					if (wasFront && mirror) postScale(-1f, 1f)
					val scale = (maxSize ?: Double.MAX_VALUE) / maxOf(raw.width, raw.height)
					if (scale > 0 && scale < 1) postScale(scale.toFloat(), scale.toFloat())
				}
				android.graphics.Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, turn, true)
			}
			val file = File(folder(), "photo-${UUID.randomUUID()}.jpg")
			val bytes = java.io.ByteArrayOutputStream().also {
				bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, (quality.coerceIn(0.0, 1.0) * 100).toInt(), it)
			}.toByteArray()
			file.writeBytes(bytes)
			bitmap.recycle()
			buildMap {
				put("uri", "file://${file.absolutePath}")
				put("width", bitmap.width)
				put("height", bitmap.height)
				put("format", "jpg")
				if (base64) put("base64", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP))
			}
		}
	}

	/** Records until [stopRecording], a limit, or the camera going off, and gives the file then. */
	@SuppressLint("MissingPermission")
	suspend fun record(maxDuration: Double?, maxFileSize: Long?): Map<String, Any?> {
		val capture = films ?: throw ModuleError(
			"ERR_CAMERA_NOT_READY",
			if (mode == "video") "The camera is not running" else "Recording needs mode=\"video\"",
		)
		if (recording != null) throw ModuleError("ERR_RECORDING", "The camera records already")
		val hasMicrophone = ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) ==
			PackageManager.PERMISSION_GRANTED
		if (!isMuted && !hasMicrophone) {
			throw ModuleError(
				"ERR_NO_MICROPHONE",
				"Recording with sound needs the microphone: ask with requestMicrophonePermissionsAsync, or set mute",
			)
		}
		val file = File(folder(), "video-${UUID.randomUUID()}.mp4")
		val output = FileOutputOptions.Builder(file).apply {
			if (maxDuration != null) setDurationLimitMillis((maxDuration * 1000).toLong())
			if (maxFileSize != null) setFileSizeLimit(maxFileSize)
		}.build()
		return suspendCancellableCoroutine { done ->
			val pending = capture.output.prepareRecording(activity, output)
				.apply { if (!isMuted) withAudioEnabled() }
			recording = pending.start(ContextCompat.getMainExecutor(activity)) { event ->
				if (event !is VideoRecordEvent.Finalize) return@start
				recording = null
				val isKept = event.error == VideoRecordEvent.Finalize.ERROR_NONE ||
					event.error == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED ||
					event.error == VideoRecordEvent.Finalize.ERROR_FILE_SIZE_LIMIT_REACHED ||
					event.error == VideoRecordEvent.Finalize.ERROR_SOURCE_INACTIVE
				if (isKept && file.length() > 0) {
					done.resume(mapOf("uri" to "file://${file.absolutePath}"))
				} else {
					file.delete()
					done.resumeWithException(
						ModuleError("ERR_RECORDING", event.cause?.message ?: "The recording failed with the code ${event.error}"),
					)
				}
			}
		}
	}

	fun stopRecording() {
		recording?.stop()
	}

	/** Focuses on a place of the view, in CSS pixels. False when the camera cannot focus there. */
	suspend fun focus(x: Double, y: Double): Boolean {
		val camera = camera ?: throw ModuleError("ERR_CAMERA_NOT_READY", "The camera is not running")
		val density = resources.displayMetrics.density
		val point = preview.meteringPointFactory.createPoint((x * density).toFloat(), (y * density).toFloat())
		val future = camera.cameraControl.startFocusAndMetering(FocusMeteringAction.Builder(point).build())
		return suspendCancellableCoroutine { done ->
			future.addListener({
				done.resume(runCatching { future.get().isFocusSuccessful }.getOrDefault(false))
			}, ContextCompat.getMainExecutor(activity))
		}
	}

	private fun fail(message: String) = send("failed", mapOf("message" to message))

	private fun reasonOf(code: Int) = when (code) {
		CameraState.ERROR_CAMERA_IN_USE, CameraState.ERROR_MAX_CAMERAS_IN_USE -> "Another app uses the camera"
		CameraState.ERROR_CAMERA_DISABLED -> "The phone's owner does not allow the camera"
		CameraState.ERROR_DO_NOT_DISTURB_MODE_ENABLED -> "The camera does not open in the mode Do Not Disturb"
		else -> "The camera failed with the code $code"
	}

	/**
	 * Gets the newest frame when it is done with the last one, and gives it to the scanner and the
	 * app's frame processor. All but `types` is on its [thread].
	 */
	private inner class Reader(
		@Volatile var types: Set<String>,
		private val processor: FrameProcessor?,
	) : ImageAnalysis.Analyzer {
		val thread: ExecutorService = Executors.newSingleThreadExecutor { Thread(it, "sveltynx-scanner") }
		private val mirrored = isFront
		private val sightings = Sightings()
		private var scanner: Scanner? = null
		private var made: Set<String>? = null
		private var hasFailed = false
		private var saidWait = false
		@Volatile private var isOver = false

		override fun analyze(frame: ImageProxy) = frame.use {
			if (hasFailed || isOver) return@use
			try {
				look(frame)
			} catch (early: NotReady) {
				if (!saidWait) tell { fail("${early.message}") }
				saidWait = true
			} catch (error: Exception) {
				// It would fail for each frame.
				hasFailed = true
				tell { fail("The codes cannot be read: ${error.message}") }
			}
		}

		private fun look(frame: ImageProxy) {
			processor?.let { processor ->
				val result = processor.process(frame)
				if (result != null) tell { send("frameresult", result) }
			}
			val wanted = types
			if (wanted.isEmpty()) return
			if (wanted != made) {
				scanner?.close()
				scanner = createScanner(activity, wanted) ?: error(NO_SCANNER)
				made = wanted
			}
			val isUpright = frame.imageInfo.rotationDegrees % 180 == 0
			val width = if (isUpright) frame.width else frame.height
			val height = if (isUpright) frame.height else frame.width
			for (code in scanner?.read(frame).orEmpty()) {
				val shown = place(code, width, height) ?: continue
				if (sightings.isNew(code, SystemClock.elapsedRealtime())) tell { send("scanned", shown.toMap()) }
			}
		}

		private fun tell(body: () -> Unit) {
			activity.runOnUiThread { if (!isOver) body() }
		}

		/** Where it is in the view, in CSS pixels. Null for one in what the view cuts off. */
		private fun place(code: Code, width: Int, height: Int): Code? {
			val view = this@CameraFrame
			val scale = max(view.width / width.toFloat(), view.height / height.toFloat())
			val density = resources.displayMetrics.density
			val corners = code.corners.map {
				val x = (it.x - width / 2f) * scale
				PointF(
					(view.width / 2f + if (mirrored) -x else x) / density,
					(view.height / 2f + (it.y - height / 2f) * scale) / density,
				)
			}
			val x = corners.map { it.x }.average()
			val y = corners.map { it.y }.average()
			val isInside = x >= 0 && y >= 0 && x <= view.width / density && y <= view.height / density
			return code.copy(corners = corners).takeIf { isInside }
		}

		fun close() {
			isOver = true
			thread.execute {
				scanner?.close()
				processor?.close()
			}
			thread.shutdown()
		}
	}
}
