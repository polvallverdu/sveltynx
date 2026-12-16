package dev.sveltynx.example

import android.app.Application
import com.lynx.service.log.LynxLogService
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.LynxServiceCenter

class ExampleApplication : Application() {
	override fun onCreate() {
		super.onCreate()
		LynxServiceCenter.inst().registerService(LynxLogService)
		LynxEnv.inst().init(this, null, null, null)
	}
}
