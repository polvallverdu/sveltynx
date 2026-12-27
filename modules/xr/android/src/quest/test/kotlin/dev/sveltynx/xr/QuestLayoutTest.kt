package dev.sveltynx.xr

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QuestLayoutTest {
	private fun screen(stereo: Stereo, width: Int, height: Int) =
		QuestLayout.place(Projection.FLAT, stereo, width, height).shape as QuestShape.Screen

	@Test
	fun aFlatFilmKeepsItsShape() {
		val placement = QuestLayout.place(Projection.FLAT, Stereo.MONO, 1920, 1080)
		val shape = placement.shape as QuestShape.Screen
		assertEquals(QuestLayout.SCREEN_WIDTH, shape.width)
		assertEquals(QuestLayout.SCREEN_WIDTH * 9 / 16, shape.tall, 0.001f)
		assertEquals(1920 to 1080, placement.width to placement.height)
	}

	@Test
	fun aStereoFrameIsSizedByOneEye() {
		// Two 16:9 pictures side by side, or one over the other, make a 16:9 screen.
		assertEquals(QuestLayout.SCREEN_WIDTH * 9 / 16, screen(Stereo.SIDE_BY_SIDE, 3840, 1080).tall, 0.001f)
		assertEquals(QuestLayout.SCREEN_WIDTH * 9 / 16, screen(Stereo.TOP_BOTTOM, 1920, 2160).tall, 0.001f)
		assertEquals(1920 to 1080, QuestLayout.eye(Stereo.SIDE_BY_SIDE, 3840, 1080))
		assertEquals(1 to 1, QuestLayout.eye(Stereo.TOP_BOTTOM, 1, 1))
	}

	@Test
	fun aVeryWideOrTallPictureStaysAScreen() {
		assertEquals(QuestLayout.SCREEN_WIDTH / 3, screen(Stereo.MONO, 10000, 1000).tall, 0.001f)
		assertEquals(QuestLayout.SCREEN_WIDTH / 0.4f, screen(Stereo.MONO, 1000, 10000).tall, 0.001f)
	}

	@Test
	fun aFilmWithoutItsSizeYetHasOne() {
		val flat = QuestLayout.place(Projection.FLAT, Stereo.MONO, 0, 0)
		assertEquals(QuestLayout.SCREEN_WIDTH * 9 / 16, (flat.shape as QuestShape.Screen).tall, 0.001f)
		val sphere = QuestLayout.place(Projection.FULL, Stereo.TOP_BOTTOM, 0, 0)
		assertEquals(QuestLayout.DEFAULT_WIDTH to QuestLayout.DEFAULT_HEIGHT, sphere.width to sphere.height)
	}

	@Test
	fun spheresHaveMetasRadii() {
		assertEquals(QuestShape.Sphere(QuestLayout.HALF_RADIUS, isHalf = true), QuestLayout.place(Projection.HALF, Stereo.SIDE_BY_SIDE, 5760, 2880).shape)
		assertEquals(QuestShape.Sphere(QuestLayout.FULL_RADIUS, isHalf = false), QuestLayout.place(Projection.FULL, Stereo.MONO, 4096, 2048).shape)
	}

	@Test
	fun aSphereKeepsItsPanelWhenTheFilmsSizeComes() {
		val before = QuestLayout.place(Projection.FULL, Stereo.TOP_BOTTOM, 0, 0)
		assertTrue(before.fits(QuestLayout.place(Projection.FULL, Stereo.TOP_BOTTOM, 5760, 5760)))
		assertFalse(before.fits(QuestLayout.place(Projection.FULL, Stereo.SIDE_BY_SIDE, 5760, 5760)))
		assertFalse(before.fits(QuestLayout.place(Projection.HALF, Stereo.TOP_BOTTOM, 5760, 5760)))
	}

	@Test
	fun aScreenGetsAnotherPanelForAnotherShape() {
		val before = QuestLayout.place(Projection.FLAT, Stereo.MONO, 0, 0)
		assertTrue(before.fits(QuestLayout.place(Projection.FLAT, Stereo.MONO, 1920, 1080)))
		assertFalse(before.fits(QuestLayout.place(Projection.FLAT, Stereo.MONO, 1080, 1920)))
	}
}
