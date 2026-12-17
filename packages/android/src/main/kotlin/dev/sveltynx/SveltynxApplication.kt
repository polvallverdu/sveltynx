package dev.sveltynx

import android.app.Application
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.core.ImagePipelineConfig
import com.facebook.imagepipeline.core.MemoryChunkType
import com.lynx.service.image.LynxImageService
import com.lynx.service.log.LynxLogService
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.LynxServiceCenter

open class SveltynxApplication : Application() {
	override fun onCreate() {
		super.onCreate()
		Fresco.initialize(
			this,
			// Its native code is left out, see build.gradle.kts.
			ImagePipelineConfig.newBuilder(this)
				.setMemoryChunkType(MemoryChunkType.BUFFER_MEMORY)
				.experiment().setNativeCodeDisabled(true)
				.build(),
			null,
			false,
		)
		LynxServiceCenter.inst().apply {
			registerService(LynxLogService)
			registerService(LynxImageService.getInstance())
			registerService(Http.of(this@SveltynxApplication))
		}
		LynxEnv.inst().init(this, null, null, null)
	}
}
