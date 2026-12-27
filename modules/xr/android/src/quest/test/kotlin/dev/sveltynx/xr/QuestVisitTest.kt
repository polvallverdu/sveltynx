package dev.sveltynx.xr

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

class QuestVisitTest {
	private val log = mutableListOf<String>()

	private fun visit(name: String, projection: Projection = Projection.FULL) = QuestVisit<String>(
		QuestLayout.place(projection, Stereo.TOP_BOTTOM, 0, 0),
		{ log += "$name on $it" },
		{ log += "$name off $it" },
		{ log += "$name closed" },
	)

	private fun door(name: String) = object : QuestDoor {
		override fun replace(placement: QuestPlacement) {
			log += "$name new panel"
		}

		override fun leave() {
			log += "$name leaves"
		}
	}

	@After
	fun clear() {
		QuestVisits.current?.end(byUser = false)
	}

	@Test
	fun theUserLeavesAndThePageHears() {
		val visit = visit("film")
		QuestVisits.begin(visit)
		visit.door = door("activity")
		visit.show("panel")
		visit.end(byUser = true)
		assertEquals(listOf("film on panel", "film off panel", "activity leaves", "film closed"), log)
		assertNull(QuestVisits.current)
	}

	@Test
	fun theAppClosesItWithoutBeingTold() {
		val visit = visit("film")
		QuestVisits.begin(visit)
		visit.door = door("activity")
		visit.show("panel")
		visit.end(byUser = false)
		assertEquals(listOf("film on panel", "film off panel", "activity leaves"), log)
	}

	@Test
	fun itEndsOnce() {
		val visit = visit("film")
		visit.show("panel")
		// The button, then the activity's end, then the page.
		visit.end(byUser = true)
		visit.end(byUser = true)
		visit.end(byUser = false)
		assertEquals(listOf("film on panel", "film off panel", "film closed"), log)
	}

	@Test
	fun endedBeforeItsSurfaceItDrawsNothing() {
		val visit = visit("film")
		visit.end(byUser = false)
		visit.show("panel")
		assertEquals(emptyList<String>(), log)
	}

	@Test
	fun theSizeOfAFilmOnASphereKeepsThePanel() {
		val visit = visit("film")
		visit.door = door("activity")
		visit.show("panel")
		visit.update(QuestLayout.place(Projection.FULL, Stereo.TOP_BOTTOM, 4096, 4096))
		assertEquals(listOf("film on panel"), log)
		assertEquals(4096, visit.placement.width)
	}

	@Test
	fun anotherShapeTakesAnotherPanel() {
		val visit = visit("film", Projection.FLAT)
		visit.door = door("activity")
		visit.show("first")
		visit.update(QuestLayout.place(Projection.HALF, Stereo.SIDE_BY_SIDE, 0, 0))
		visit.loseCurrent()
		visit.show("second")
		assertEquals(listOf("film on first", "activity new panel", "film off first", "film on second"), log)
	}

	@Test
	fun aSurfaceThatIsNotTheCurrentOneIsIgnored() {
		val visit = visit("film")
		visit.show("first")
		visit.show("second")
		visit.lose("first")
		assertEquals(listOf("film on first", "film off first", "film on second"), log)
		assertEquals(QuestVisit.State.SHOWN, visit.state)
	}

	@Test
	fun theNextOneEndsTheOneBeforeQuietly() {
		val first = visit("first")
		val second = visit("second")
		QuestVisits.begin(first)
		first.door = door("activity")
		first.show("panel")
		QuestVisits.begin(second)
		assertEquals(listOf("first on panel", "first off panel", "activity leaves"), log)
		assertSame(second, QuestVisits.current)
		first.end(byUser = true)
		assertSame(second, QuestVisits.current)
	}
}
