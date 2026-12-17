package dev.sveltynx.video

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import dev.sveltynx.ModuleError
import java.io.File

/**
 * What `useCaching` keeps on the phone, for all the pages of the app: Media3 lets only one cache use
 * a folder. The least recently played go first when it is full.
 */
@OptIn(UnstableApi::class)
internal object VideoCache {
	private var cache: SimpleCache? = null
	private var size = 1024L * 1024 * 1024
	/** The players that read from it now. */
	@Volatile var users = 0

	@Synchronized
	fun get(context: Context): SimpleCache = cache ?: SimpleCache(
		File(context.cacheDir, "sveltynx-video"),
		LeastRecentlyUsedCacheEvictor(size),
		StandaloneDatabaseProvider(context.applicationContext),
	).also { cache = it }

	val bytes: Long @Synchronized get() = cache?.cacheSpace ?: 0

	@Synchronized
	fun clear(context: Context) {
		if (users > 0) throw ModuleError("ERR_CACHE_IN_USE", "A player plays a cached film now")
		val cache = get(context)
		for (key in cache.keys.toList()) cache.removeResource(key)
	}

	@Synchronized
	fun resize(bytes: Long) {
		if (users > 0) throw ModuleError("ERR_CACHE_IN_USE", "A player plays a cached film now")
		size = bytes.coerceAtLeast(1)
		// The next player opens it again with the new size.
		cache?.release()
		cache = null
	}
}
