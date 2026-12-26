package dev.sveltynx

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import androidx.annotation.RequiresApi

/**
 * Glass with a rounded edge, for [Blur]: near the edge it bends what is behind it, and catches light.
 * The phone runs both as shaders, which apps can write themselves since Android 13.
 */
@RequiresApi(33)
internal class Lens {
	private val bend = RuntimeShader(SHAPE + BEND)
	private val shine = RuntimeShader(SHAPE + SHINE)

	/** What is behind, blurred and then bent. */
	fun effect(width: Float, height: Float, corner: Float, depth: Float, blur: RenderEffect?): RenderEffect {
		bend.shape(width, height, corner, depth)
		val lens = RenderEffect.createRuntimeShaderEffect(bend, "scene")
		return if (blur == null) lens else RenderEffect.createChainEffect(lens, blur)
	}

	/** The light on the glass, to draw over its tint. [lit] is how much of it is around the finger. */
	fun light(width: Float, height: Float, corner: Float, depth: Float, density: Float, x: Float, y: Float, lit: Float) =
		shine.apply {
			shape(width, height, corner, depth)
			setFloatUniform("density", density)
			setFloatUniform("finger", x, y)
			setFloatUniform("lit", lit)
		}

	private fun RuntimeShader.shape(width: Float, height: Float, corner: Float, depth: Float) {
		setFloatUniform("middle", width / 2, height / 2)
		setFloatUniform("corner", corner)
		setFloatUniform("depth", depth)
	}

	private companion object {
		/** How far a point is inside the rounded rectangle, and which way is out. */
		const val SHAPE = """
			uniform float2 middle;
			uniform float corner;
			uniform float depth;

			float3 edge(float2 at) {
				float2 p = at - middle;
				float2 side = float2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
				float2 q = abs(p) - middle + corner;
				float2 beyond = max(q, 0.0);
				float far = length(beyond);
				float inside = corner - far - min(max(q.x, q.y), 0.0);
				float2 out_ = far > 0.001 ? beyond / far : (q.x > q.y ? float2(1.0, 0.0) : float2(0.0, 1.0));
				return float3(inside, out_ * side);
			}
		"""

		/**
		 * The edge is a quarter of a circle, so it bends the more the nearer to the outline. Red bends a
		 * little less than blue, as in real glass.
		 */
		const val BEND = """
			uniform shader scene;

			half4 main(float2 at) {
				float3 e = edge(at);
				float t = 1.0 - clamp(e.x / depth, 0.0, 1.0);
				if (t <= 0.0) return scene.eval(at);
				float2 way = e.yz * (1.0 - sqrt(max(0.0, 1.0 - t * t))) * min(depth * 1.8, min(middle.x, middle.y));
				half4 seen = scene.eval(at - way);
				seen.r = scene.eval(at - way * 0.93).r;
				seen.b = scene.eval(at - way * 1.07).b;
				return seen;
			}
		"""

		/** A thin line of light, strongest where the glass faces it and where that light comes out again. */
		const val SHINE = """
			uniform float density;
			uniform float2 finger;
			uniform float lit;

			half4 main(float2 at) {
				float3 e = edge(at);
				float faces = dot(e.yz, float2(-0.5, -0.866));
				float line = 1.0 - smoothstep(0.4, 1.5, e.x / density);
				float t = 1.0 - clamp(e.x / depth, 0.0, 1.0);
				float2 off = (at - finger) / (density * 70.0);
				float near = lit * exp(-dot(off, off));
				float white = line * (0.16 + 0.6 * faces * faces + 0.5 * near) + t * t * t * (0.10 + 0.25 * near) + 0.28 * near;
				return half4(clamp(white, 0.0, 0.9));
			}
		"""
	}
}
