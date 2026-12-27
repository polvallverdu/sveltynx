package dev.sveltynx.xr

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.SurfaceTexture
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.Surface
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.tan

/**
 * The view of a phone, or of a headset without an immersive space: the picture over the whole
 * screen, which the user looks around in by dragging, and zooms by pinching. A flat one is shown whole.
 */
internal class LookAroundBackend : ImmersiveBackend {
	private var root: FrameLayout? = null
	private var view: LookAroundView? = null
	private var activity: ComponentActivity? = null
	private var hidden = emptyMap<View, Int>()

	override fun isSupported(activity: ComponentActivity) = true

	override fun open(activity: ComponentActivity, scene: Scene, host: SceneHost) {
		this.activity = activity
		val look = LookAroundView(activity, host).also { it.scene = scene }
		val frame = FrameLayout(activity).apply {
			setBackgroundColor(Color.BLACK)
			elevation = 1000f
			addView(look, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
			(scene.controls.parent as? ViewGroup)?.removeView(scene.controls)
			addView(scene.controls, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
		}
		val content = activity.findViewById<ViewGroup>(android.R.id.content)
		// The page stays below, unseen: screen readers skip it until the view closes.
		hidden = (0 until content.childCount).map { content.getChildAt(it) }.associateWith { it.importantForAccessibility }
		for (page in hidden.keys) page.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
		content.addView(frame, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
		root = frame
		view = look
		bars(activity, false)
	}

	override fun update(scene: Scene) {
		view?.scene = scene
	}

	override fun close() {
		view?.stop()
		view = null
		root?.let { (it.parent as? ViewGroup)?.removeView(it) }
		root = null
		for ((page, before) in hidden) page.importantForAccessibility = before
		hidden = emptyMap()
		activity?.let { bars(it, true) }
		activity = null
	}

	fun pause() = view?.onPause()

	fun resume() = view?.onResume()

	private fun bars(activity: ComponentActivity, shown: Boolean) {
		val window = activity.window
		val controller = WindowCompat.getInsetsController(window, window.decorView)
		if (shown) controller.show(WindowInsetsCompat.Type.systemBars())
		else {
			controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
			controller.hide(WindowInsetsCompat.Type.systemBars())
		}
	}
}

/**
 * Draws the surface's picture as seen from inside a sphere, for one eye. It casts a ray for each pixel
 * instead of drawing a mesh, so 180°, 360° and flat are one shader.
 */
@SuppressLint("ViewConstructor")
internal class LookAroundView(context: Context, private val host: SceneHost) : GLSurfaceView(context), GLSurfaceView.Renderer {
	private val main = Handler(Looper.getMainLooper())
	@Volatile var scene: Scene? = null
		set(value) {
			field = value
			value?.let { sized(it) }
			requestRender()
		}
	/** Where the user looks, in radians, and how wide the view is up and down. */
	@Volatile private var yaw = 0f
	@Volatile private var pitch = 0f
	@Volatile private var fov = (75 * PI / 180).toFloat()

	private var texture = 0
	private var program = 0
	private var surfaceTexture: SurfaceTexture? = null
	private var surface: Surface? = null
	private val matrix = FloatArray(16)
	private var viewWidth = 1
	private var viewHeight = 1
	private var stopped = false

	init {
		setEGLContextClientVersion(2)
		preserveEGLContextOnPause = true
		setRenderer(this)
		renderMode = RENDERMODE_WHEN_DIRTY
		contentDescription = "Drag to look around"
	}

	/** A picture needs the surface's size to be its own, which a film's decoder sets by itself. */
	private fun sized(scene: Scene) {
		if (scene.width > 0 && scene.height > 0) queueEvent { surfaceTexture?.setDefaultBufferSize(scene.width, scene.height) }
	}

	override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
		program = link(VERTEX, FRAGMENT)
		val names = IntArray(1)
		GLES20.glGenTextures(1, names, 0)
		texture = names[0]
		GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture)
		for ((name, value) in listOf(
			GLES20.GL_TEXTURE_MIN_FILTER to GLES20.GL_LINEAR,
			GLES20.GL_TEXTURE_MAG_FILTER to GLES20.GL_LINEAR,
			GLES20.GL_TEXTURE_WRAP_S to GLES20.GL_CLAMP_TO_EDGE,
			GLES20.GL_TEXTURE_WRAP_T to GLES20.GL_CLAMP_TO_EDGE,
		)) GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, name, value)
		val old = surface
		val next = SurfaceTexture(texture).apply {
			scene?.let { if (it.width > 0 && it.height > 0) setDefaultBufferSize(it.width, it.height) }
			setOnFrameAvailableListener { requestRender() }
		}
		surfaceTexture = next
		val made = Surface(next)
		surface = made
		// A new context, after the app was away, makes a new surface: the picture moves to it.
		main.post {
			if (stopped) return@post
			old?.let { host.surfaceGone(it); it.release() }
			host.surfaceReady(made)
		}
	}

	override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
		GLES20.glViewport(0, 0, width, height)
		viewWidth = width.coerceAtLeast(1)
		viewHeight = height.coerceAtLeast(1)
	}

	override fun onDrawFrame(gl: GL10?) {
		val shown = scene
		val texture = surfaceTexture
		GLES20.glClearColor(0f, 0f, 0f, 1f)
		GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
		if (shown == null || texture == null) return
		try {
			texture.updateTexImage()
		} catch (_: Exception) {
			return
		}
		texture.getTransformMatrix(matrix)
		GLES20.glUseProgram(program)
		GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
		GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, this.texture)
		val view = View3D.of(shown, viewWidth, viewHeight, yaw, pitch, fov)
		GLES20.glUniform1i(GLES20.glGetUniformLocation(program, "picture"), 0)
		GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(program, "st"), 1, false, matrix, 0)
		GLES20.glUniformMatrix3fv(GLES20.glGetUniformLocation(program, "rotation"), 1, false, view.rotation, 0)
		GLES20.glUniform2f(GLES20.glGetUniformLocation(program, "halfView"), view.halfWidth, view.halfHeight)
		GLES20.glUniform1i(GLES20.glGetUniformLocation(program, "mode"), view.mode)
		GLES20.glUniform4fv(GLES20.glGetUniformLocation(program, "eye"), 1, view.eye, 0)
		GLES20.glUniform2f(GLES20.glGetUniformLocation(program, "flatScale"), view.flatScale[0], view.flatScale[1])
		val position = GLES20.glGetAttribLocation(program, "position")
		GLES20.glEnableVertexAttribArray(position)
		GLES20.glVertexAttribPointer(position, 2, GLES20.GL_FLOAT, false, 0, QUAD)
		GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
		GLES20.glDisableVertexAttribArray(position)
	}

	private var lastX = 0f
	private var lastY = 0f
	private val pinch = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
		override fun onScale(detector: ScaleGestureDetector): Boolean {
			fov = (fov / detector.scaleFactor).coerceIn(MIN_FOV, MAX_FOV)
			requestRender()
			return true
		}
	})

	@SuppressLint("ClickableViewAccessibility")
	override fun onTouchEvent(event: MotionEvent): Boolean {
		pinch.onTouchEvent(event)
		when (event.actionMasked) {
			MotionEvent.ACTION_DOWN -> {
				lastX = event.x
				lastY = event.y
			}
			MotionEvent.ACTION_MOVE -> if (!pinch.isInProgress && event.pointerCount == 1) {
				val perPixel = fov / minOf(viewWidth, viewHeight)
				// The picture follows the finger.
				val look = View3D.drag(scene?.projection, yaw + (event.x - lastX) * perPixel, pitch + (event.y - lastY) * perPixel)
				yaw = look.first
				pitch = look.second
				lastX = event.x
				lastY = event.y
				requestRender()
			}
			MotionEvent.ACTION_POINTER_UP -> {
				val remaining = if (event.actionIndex == 0) 1 else 0
				lastX = event.getX(remaining)
				lastY = event.getY(remaining)
			}
		}
		return true
	}

	/** Gives the surface back before the view goes. */
	fun stop() {
		stopped = true
		surface?.let { host.surfaceGone(it) }
		val texture = surfaceTexture
		val made = surface
		surface = null
		surfaceTexture = null
		queueEvent {
			made?.release()
			texture?.release()
		}
	}

	private fun link(vertex: String, fragment: String): Int {
		fun shader(type: Int, source: String) = GLES20.glCreateShader(type).also {
			GLES20.glShaderSource(it, source)
			GLES20.glCompileShader(it)
		}
		return GLES20.glCreateProgram().also {
			GLES20.glAttachShader(it, shader(GLES20.GL_VERTEX_SHADER, vertex))
			GLES20.glAttachShader(it, shader(GLES20.GL_FRAGMENT_SHADER, fragment))
			GLES20.glLinkProgram(it)
		}
	}

	companion object {
		val MIN_FOV = (30 * PI / 180).toFloat()
		val MAX_FOV = (110 * PI / 180).toFloat()

		private val QUAD = ByteBuffer.allocateDirect(8 * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().apply {
			put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f))
			position(0)
		}

		private const val VERTEX = """
attribute vec2 position;
varying vec2 screen;
void main() {
	screen = position;
	gl_Position = vec4(position, 0.0, 1.0);
}"""

		/** Kept the same as the browser's, in `src/web/look-around.ts`. */
		private const val FRAGMENT = """#extension GL_OES_EGL_image_external : require
precision highp float;
uniform samplerExternalOES picture;
uniform mat4 st;
uniform mat3 rotation;
uniform vec2 halfView;
uniform int mode;
uniform vec4 eye;
uniform vec2 flatScale;
varying vec2 screen;
const float PI = 3.14159265;
void main() {
	vec2 uv;
	if (mode == 0) {
		uv = screen * flatScale * 0.5 + 0.5;
		uv.y = 1.0 - uv.y;
	} else {
		vec3 ray = normalize(rotation * vec3(screen * halfView, -1.0));
		float lon = atan(ray.x, -ray.z);
		float lat = asin(clamp(ray.y, -1.0, 1.0));
		uv = vec2(0.5 + lon / (mode == 1 ? PI : 2.0 * PI), 0.5 - lat / PI);
	}
	if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
		gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
		return;
	}
	uv = uv * eye.xy + eye.zw;
	gl_FragColor = texture2D(picture, (st * vec4(uv.x, 1.0 - uv.y, 0.0, 1.0)).xy);
}"""
	}
}

/** The numbers the shader takes for one view. Pure, so it is tested on the computer. */
internal class View3D(
	/** 0 flat, 1 for 180°, 2 for 360°. */
	val mode: Int,
	/** Column-major, from the view to the world. */
	val rotation: FloatArray,
	val halfWidth: Float,
	val halfHeight: Float,
	/** The left eye's part of the frame: scale u, scale v, offset u, offset v, with v going down. */
	val eye: FloatArray,
	val flatScale: FloatArray,
) {
	companion object {
		fun of(scene: Scene, width: Int, height: Int, yaw: Float, pitch: Float, fov: Float): View3D {
			val aspect = width.toFloat() / height
			// The field of view is across the shorter side, so that a phone held upright is not zoomed in.
			val halfHeight = if (aspect >= 1) tan(fov / 2) else tan(fov / 2) / aspect
			val eye = when (scene.stereo) {
				Stereo.MONO -> floatArrayOf(1f, 1f, 0f, 0f)
				Stereo.SIDE_BY_SIDE -> floatArrayOf(0.5f, 1f, 0f, 0f)
				Stereo.TOP_BOTTOM -> floatArrayOf(1f, 0.5f, 0f, 0f)
			}
			val eyeWidth = scene.width * eye[0]
			val eyeHeight = scene.height * eye[1]
			val content = if (eyeWidth > 0 && eyeHeight > 0) eyeWidth / eyeHeight else 16f / 9
			// Shown whole: the longer side fills the screen.
			val flat = if (content > aspect) floatArrayOf(1f, content / aspect) else floatArrayOf(aspect / content, 1f)
			val cy = cos(yaw)
			val sy = sin(yaw)
			val cp = cos(pitch)
			val sp = sin(pitch)
			// Turned by pitch around x, then by yaw around y. Yaw is to the left, pitch up.
			val rotation = floatArrayOf(
				cy, 0f, -sy,
				sy * sp, cp, cy * sp,
				sy * cp, -sp, cy * cp,
			)
			val mode = when (scene.projection) {
				Projection.FLAT -> 0
				Projection.HALF -> 1
				Projection.FULL -> 2
			}
			return View3D(mode, rotation, halfHeight * aspect, halfHeight, eye, flat)
		}

		/** Where the user may look: up to straight up and down, and within the half of a 180° picture. */
		fun drag(projection: Projection?, yaw: Float, pitch: Float): Pair<Float, Float> {
			val half = (PI / 2).toFloat()
			val limitedYaw = when (projection) {
				Projection.HALF -> yaw.coerceIn(-half, half)
				Projection.FLAT -> 0f
				else -> yaw.rem((2 * PI).toFloat())
			}
			val limitedPitch = if (projection == Projection.FLAT) 0f else pitch.coerceIn(-half + 0.01f, half - 0.01f)
			return limitedYaw to limitedPitch
		}
	}
}
