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
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCase
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.Observer
import androidx.lifecycle.lifecycleScope
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.max
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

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

	/** What cannot change while the camera runs. */
	private data class Setup(val isFront: Boolean, val scans: Boolean)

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
		val wanted = if (isInSight && isActive && !isClosed) Setup(isFront, types != null) else null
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
		if (setup.scans) {
			val frames = ImageAnalysis.Builder()
				.setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
				.setResolutionSelector(
					ResolutionSelector.Builder().setAspectRatioStrategy(shape).setResolutionStrategy(
						ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER),
					).build(),
				)
				.build()
			val reader = Reader(types.orEmpty()).also { reader = it }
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
		}
	}

	private fun light() {
		val camera = camera ?: return
		if (camera.cameraInfo.hasFlashUnit()) camera.cameraControl.enableTorch(hasTorch)
	}

	private fun fail(message: String) = send("failed", mapOf("message" to message))

	private fun reasonOf(code: Int) = when (code) {
		CameraState.ERROR_CAMERA_IN_USE, CameraState.ERROR_MAX_CAMERAS_IN_USE -> "Another app uses the camera"
		CameraState.ERROR_CAMERA_DISABLED -> "The phone's owner does not allow the camera"
		CameraState.ERROR_DO_NOT_DISTURB_MODE_ENABLED -> "The camera does not open in the mode Do Not Disturb"
		else -> "The camera failed with the code $code"
	}

	/** Gets the newest frame when it is done with the last one. All but `types` is on its [thread]. */
	private inner class Reader(@Volatile var types: Set<String>) : ImageAnalysis.Analyzer {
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
			val wanted = types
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
			thread.execute { scanner?.close() }
			thread.shutdown()
		}
	}
}
