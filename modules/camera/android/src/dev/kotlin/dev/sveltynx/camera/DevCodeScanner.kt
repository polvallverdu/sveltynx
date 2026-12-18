package dev.sveltynx.camera

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.util.Log
import android.view.Gravity
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import dev.sveltynx.dev.CodeScanner
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** The development app's launcher scans the QR code of `sveltynx dev` with this. Debug builds only. */
class DevCodeScanner : CodeScanner {
	override fun scan(activity: FragmentActivity, parent: FrameLayout, done: (String?, String?) -> Unit) {
		if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
			return start(activity, parent, done)
		}
		lateinit var ask: androidx.activity.result.ActivityResultLauncher<String>
		ask = activity.activityResultRegistry.register("sveltynx-dev-camera", ActivityResultContracts.RequestPermission()) { allowed ->
			ask.unregister()
			if (allowed) start(activity, parent, done)
			else done(null, "The app may not use the camera. Allow it in the settings, or type the address.")
		}
		ask.launch(Manifest.permission.CAMERA)
	}

	private fun start(activity: FragmentActivity, parent: FrameLayout, done: (String?, String?) -> Unit) {
		val density = activity.resources.displayMetrics.density
		val preview = PreviewView(activity)
		val screen = FrameLayout(activity).apply {
			setBackgroundColor(Color.BLACK)
			isClickable = true
			addView(preview, FrameLayout.LayoutParams(-1, -1))
		}
		val hint = TextView(activity).apply {
			text = "Point the camera at the code that \"sveltynx dev\" printed"
			setTextColor(Color.WHITE)
			textSize = 15f
			gravity = Gravity.CENTER
			setShadowLayer(4f, 0f, 1f, Color.BLACK)
			val side = (24 * density).toInt()
			setPadding(side, side, side, (48 * density).toInt())
		}
		screen.addView(hint, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
		val close = TextView(activity).apply {
			text = "Close"
			contentDescription = "Close"
			setTextColor(Color.WHITE)
			textSize = 17f
			val side = (20 * density).toInt()
			setPadding(side, (56 * density).toInt(), side, side)
		}
		screen.addView(close, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.END))
		parent.addView(screen, FrameLayout.LayoutParams(-1, -1))

		val isOver = AtomicBoolean(false)
		val thread = Executors.newSingleThreadExecutor { Thread(it, "sveltynx-dev-scanner") }
		var provider: ProcessCameraProvider? = null
		val picture = Preview.Builder().build().also { it.surfaceProvider = preview.surfaceProvider }
		val frames = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
		fun finish(text: String?, problem: String?) {
			if (!isOver.compareAndSet(false, true)) return
			activity.runOnUiThread {
				provider?.unbind(picture, frames)
				parent.removeView(screen)
				thread.shutdown()
				if (text != null || problem != null) done(text, problem)
			}
		}
		close.setOnClickListener { finish(null, null) }

		var scanner: Scanner? = null
		var frames = 0
		frames.setAnalyzer(thread) { frame ->
			frame.use {
				if (isOver.get()) return@use
				try {
					val reader = scanner ?: createScanner(activity, setOf("qr"))?.also { scanner = it }
						?: return@use finish(null, "The app has no code scanner: media.scanner is off in its config. Type the address.")
					val codes = reader.read(frame)
					if (++frames % 30 == 1) Log.d("sveltynx-dev", "Frame $frames, ${frame.width}x${frame.height}: ${codes.size} codes")
					codes.firstOrNull()?.let {
						reader.close()
						finish(it.data, null)
					}
				} catch (_: NotReady) {
					// Google's scanner is still being loaded.
				} catch (error: Exception) {
					finish(null, "The code could not be read: ${error.message}")
				}
			}
		}
		val future = ProcessCameraProvider.getInstance(activity)
		future.addListener({
			runCatching {
				val found = future.get().also { provider = it }
				if (!found.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) return@addListener finish(null, "This phone has no camera on its back.")
				found.bindToLifecycle(activity, CameraSelector.DEFAULT_BACK_CAMERA, picture, frames)
			}.onFailure { finish(null, "The camera did not start: ${it.message}") }
		}, ContextCompat.getMainExecutor(activity))
	}
}
