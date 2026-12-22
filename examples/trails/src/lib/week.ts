/** The home screen's widget: how far you walked in the last seven days. */
import { column, createWidget, isAvailable, row, spacer, text } from "@sveltynx/widgets";
import { distance } from "./format.ts";
import type { HikeSummary } from "./hike.ts";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const YELLOW = "#ffcb05";
const PAPER = { light: "#f2f5f3", dark: "#111513" };
const INK = { light: "#171b19", dark: "#edf1ee" };
const FAINT = { light: "#58645e", dark: "#98a59e" };

interface Week {
	value: string;
	unit: string;
	hikes: string;
}

const widget = createWidget<Week>("Week", (week, { family }) => {
	const total = column({ spacing: 2, height: "fill" }, [
		row({ background: YELLOW, width: 36, height: 6 }, []),
		text("Last 7 days", { size: 13, color: FAINT }),
		spacer(),
		row({ spacing: 4, align: "end" }, [
			text(week.value, { size: 40, weight: "bold", color: INK, lines: 1 }),
			text(week.unit, { size: 18, weight: "bold", color: INK }),
		]),
		text(week.hikes, { size: 13, color: FAINT }),
	]);
	const start = row({ background: YELLOW, padding: 10, link: "trails://record" }, [
		text("Start a hike", { size: 15, weight: "bold", color: "#171b19" }),
	]);
	const style = {
		padding: 16,
		background: PAPER,
		width: "fill",
		height: "fill",
		link: "trails://",
	} as const;
	return family === "systemSmall" ? column(style, [total]) : row(style, [total, spacer(), start]);
});

function weekAt(hikes: readonly HikeSummary[], time: number): Week {
	const recent = hikes.filter(({ startedAt }) => startedAt > time - WEEK && startedAt <= time);
	const meters = recent.reduce((sum, hike) => sum + hike.meters, 0);
	return { ...distance(meters), hikes: recent.length === 1 ? "1 hike" : `${recent.length} hikes` };
}

/** Also says what it shows later, as the widget goes on without the app while a hike gets too old. */
export async function showWeek(hikes: readonly HikeSummary[]): Promise<void> {
	if (!isAvailable) return;
	const now = Date.now();
	const times = hikes.map(({ startedAt }) => startedAt + WEEK).filter((time) => time > now);
	await widget.updateTimeline(
		[now, ...times].map((time) => ({ date: new Date(time), props: weekAt(hikes, time) })),
	);
}
