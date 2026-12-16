package dev.sveltynx

import android.app.Application
import com.facebook.drawee.backends.pipeline.Fresco
import com.lynx.service.image.LynxImageService
import com.lynx.service.log.LynxLogService
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.LynxServiceCenter

open class SveltynxApplication : Application() {
	override fun onCreate() {
		super.onCreate()
		Fresco.initialize(this)
		LynxServiceCenter.inst().apply {
			registerService(LynxLogService)
			registerService(LynxImageService.getInstance())
			registerService(Http(this@SveltynxApplication))
		}
		LynxEnv.inst().init(this, null, null, null)
	}
}
