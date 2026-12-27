package dev.sveltynx.xr

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PictureSizeTest {
	@Test
	fun `a photo of 72 megapixels keeps what the device shows`() {
		assertEquals(4096 to 2048, PictureSize.fit(11904, 5952, 4096))
		assertEquals(7168 to 3584, PictureSize.fit(11904, 5952, 7168))
	}

	@Test
	fun `a smaller one stays as it is`() {
		assertEquals(5952 to 2976, PictureSize.fit(5952, 2976, 7168))
		assertEquals(1, PictureSize.sample(4096, 2048, 4096))
	}

	@Test
	fun `a square one, with an eye above the other, stays under what Android draws`() {
		val (width, height) = PictureSize.fit(8192, 8192, 7168)
		assertEquals(width, height)
		assertTrue(width.toLong() * height * 4 < 100L * 1024 * 1024)
	}

	@Test
	fun `an old decoder halves until it fits`() {
		assertEquals(4, PictureSize.sample(11904, 5952, 4096))
	}
}
