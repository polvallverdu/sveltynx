package dev.sveltynx.camera

import android.content.Context
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import dev.sveltynx.Element

/** The phone's half of `<CameraView>`. Its state is in the view, as Lynx makes that one first. */
class CameraElement(context: LynxContext) : Element<CameraFrame>(context) {
	override fun createView(context: Context) = CameraFrame(activity, ::send)

	@LynxProp(name = "facing")
	fun setFacing(facing: String?) { view.isFront = facing == "front" }

	@LynxProp(name = "active", defaultBoolean = true)
	fun setActive(active: Boolean) { view.isActive = active }

	@LynxProp(name = "torch")
	fun setTorch(torch: Boolean) { view.hasTorch = torch }

	/** Their names, with commas. Null if nobody listens. */
	@LynxProp(name = "barcode-types")
	fun setTypes(types: String?) { view.types = types?.split(',')?.toSet() }

	@LynxProp(name = "zoom")
	fun setZoom(zoom: Double) { view.zoom = zoom.toFloat() }

	@LynxProp(name = "flash")
	fun setFlash(flash: String?) { view.flash = flash ?: "off" }

	@LynxProp(name = "mode")
	fun setMode(mode: String?) { view.mode = mode ?: "picture" }

	@LynxProp(name = "video-quality")
	fun setVideoQuality(quality: String?) { view.videoQuality = quality }

	@LynxProp(name = "mute")
	fun setMute(mute: Boolean) { view.isMuted = mute }

	@LynxProp(name = "frame-processor")
	fun setProcessor(name: String?) { view.processor = name?.takeIf { it.isNotEmpty() } }

	override fun onPropsUpdated() {
		super.onPropsUpdated()
		view.update()
	}

	override fun destroy() {
		view.close()
		super.destroy()
	}
}
