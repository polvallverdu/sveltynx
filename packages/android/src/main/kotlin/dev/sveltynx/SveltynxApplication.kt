package dev.sveltynx

import android.app.Application
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.core.ImagePipelineConfig
import com.lynx.service.image.LynxImageService
import com.lynx.service.log.LynxLogService
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.LynxServiceCenter

open class SveltynxApplication : Application() {
	override fun onCreate() {
		super.onCreate()
		Fresco.initialize(
			this,
			ImagePipelineConfig.newBuilder(this).experiment().setNativeCodeDisabled(true).build(),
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
