package dev.sveltynx

import android.content.Context
import android.net.Uri
import androidx.core.content.edit
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.image.EncodedImage
import com.facebook.imagepipeline.producers.BaseNetworkFetcher
import com.facebook.imagepipeline.producers.BaseProducerContextCallbacks
import com.facebook.imagepipeline.producers.Consumer
import com.facebook.imagepipeline.producers.FetchState
import com.facebook.imagepipeline.producers.NetworkFetcher
import com.facebook.imagepipeline.producers.ProducerContext
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Asks for the pictures of `<Image>` with the cookies of `fetch`, as a browser and iOS do. So a server
 * can show a picture only to the one who is signed in.
 */
internal class Pictures(private val context: Context) : BaseNetworkFetcher<FetchState>() {
	private val threads = Executors.newFixedThreadPool(4)

	override fun createFetchState(consumer: Consumer<EncodedImage>, producer: ProducerContext) =
		FetchState(consumer, producer)

	override fun fetch(state: FetchState, callback: NetworkFetcher.Callback) {
		val isCancelled = AtomicBoolean()
		val task = threads.submit { if (!isCancelled.get()) load(state.uri, callback) }
		state.context.addCallbacks(object : BaseProducerContextCallbacks() {
			override fun onCancellationRequested() {
				isCancelled.set(true)
				// One that has started goes on, and its picture is kept for the next time.
				if (task.cancel(false)) callback.onCancellation()
			}
		})
	}

	private fun load(uri: Uri, callback: NetworkFetcher.Callback) = try {
		val address = uri.toString()
		val http = Http.of(context)
		if (http.cookies(java.net.URI(address)) != null) personal(context, address)
		context.request(address, headers = mapOf("accept" to "image/*,*/*;q=0.8")) { connection ->
			val status = connection.responseCode
			if (status !in 200..299) throw IOException("The server answered $status")
			connection.inputStream.use { callback.onResponse(it, -1) }
		}
	} catch (error: Exception) {
		callback.onFailure(error)
	}

	companion object {
		private fun saved(context: Context) =
			context.getSharedPreferences("sveltynx-pictures", Context.MODE_PRIVATE)

		/** Remembers a picture that may be only for the one who is signed in. */
		@Synchronized
		private fun personal(context: Context, address: String) {
			val saved = saved(context)
			if (!saved.contains(address)) saved.edit { putBoolean(address, true) }
		}

		/** Another one signed in, or nobody is, so what the one before saw goes. */
		@Synchronized
		fun forgetPersonal(context: Context) {
			val saved = saved(context)
			val addresses = saved.all.keys.toList()
			if (addresses.isEmpty()) return
			val pipeline = Fresco.getImagePipeline()
			for (address in addresses) pipeline.evictFromCache(Uri.parse(address))
			saved.edit { clear() }
		}
	}
}
