package dev.sveltynx

import android.app.Application
import com.facebook.animated.giflite.GifDecoder
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imageformat.DefaultImageFormats
import com.facebook.imagepipeline.core.ImagePipelineConfig
import com.facebook.imagepipeline.core.MemoryChunkType
import com.facebook.imagepipeline.decoder.ImageDecoderConfig
import com.lynx.service.image.LynxImageService
import com.lynx.service.log.LynxLogService
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.ILynxImageService
import com.lynx.tasm.service.ILynxImageServiceExtension
import com.lynx.tasm.service.LynxServiceCenter
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Proxy

open class SveltynxApplication : Application() {
	override fun onCreate() {
		super.onCreate()
		Fresco.initialize(
			this,
			// Its native code is left out, see build.gradle.kts.
			ImagePipelineConfig.newBuilder(this)
				.setMemoryChunkType(MemoryChunkType.BUFFER_MEMORY)
				.setNetworkFetcher(Pictures(this))
				// Pictures that move. Fresco's own readers of them are native code too.
				.setImageDecoderConfig(
					ImageDecoderConfig.newBuilder()
						.overrideDecoder(DefaultImageFormats.GIF, GifDecoder())
						.overrideDecoder(DefaultImageFormats.WEBP_ANIMATED, AnimatedWebpDecoder())
						.build(),
				)
				.experiment().setNativeCodeDisabled(true)
				.build(),
			null,
			false,
		)
		LynxServiceCenter.inst().apply {
			registerService(LynxLogService)
			registerService(images())
			registerService(Http.of(this@SveltynxApplication))
		}
		prepareDevTools(this)
		LynxEnv.inst().init(this, null, null, null)
	}
}

/**
 * Lynx's own, except that `shouldRedirectImageUrl` hears of the app's own pictures too. An update
 * may have brought them.
 */
private fun images(): ILynxImageService {
	val service = LynxImageService.getInstance()
	val types = arrayOf(ILynxImageService::class.java, ILynxImageServiceExtension::class.java)
	return Proxy.newProxyInstance(service.javaClass.classLoader, types) { _, method, args ->
		val url = args?.firstOrNull()
		if (method.name == "canParseUrl" && url is String && url.startsWith(ASSETS)) false
		else try {
			method.invoke(service, *args.orEmpty())
		} catch (error: InvocationTargetException) {
			throw error.targetException
		}
	} as ILynxImageService
}
