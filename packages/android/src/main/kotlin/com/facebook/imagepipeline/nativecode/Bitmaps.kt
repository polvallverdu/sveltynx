package com.facebook.imagepipeline.nativecode

import android.graphics.Bitmap
import android.graphics.Canvas

/**
 * Lynx calls this to blur a picture. The real one is in a native library that is not made for the
 * 16 KB memory pages that Google Play asks for, so `build.gradle.kts` leaves that out.
 */
object Bitmaps {
	@JvmStatic
	fun copyBitmap(to: Bitmap, from: Bitmap) = Canvas(to).drawBitmap(from, 0f, 0f, null)
}
