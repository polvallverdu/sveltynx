import { type Hike, makeHike, type Photo, type Point } from "../hike.ts";
import beechForest from "./routes/beech-forest.json";
import coast from "./routes/coast.json";
import montserrat from "./routes/montserrat.json";
import nuria from "./routes/nuria.json";
import ratera from "./routes/ratera.json";

interface Sample {
	id: string;
	title: string;
	/** So that a new journal has something this week, whenever it is opened first. */
	daysAgo: number;
	/** Local time. */
	start: [hour: number, minute: number];
	points: number[][];
	/** The picture's name, what it shows, and which of the points it was taken at. */
	photos: [name: string, caption: string, point: number][];
}

const SAMPLES: Sample[] = [
	{
		id: "ratera",
		title: "Sant Maurici and Ratera",
		daysAgo: 1,
		start: [9, 10],
		points: ratera,
		photos: [
			["ratera-valley", "Looking back at the lake from the viewpoint", 172],
			["ratera-encantats", "The two Encantats, from the north shore", 112],
			["ratera-larches", "Lunch here", 204],
		],
	},
	{
		id: "beech-forest",
		title: "Into the beech forest",
		daysAgo: 4,
		start: [10, 25],
		points: beechForest,
		photos: [
			["beech-path", "Ten degrees cooler in here", 58],
			["beech-trunks", "Off the path the ground is all lava rock", 92],
		],
	},
	{
		id: "coast",
		title: "Calella to Tamariu by the sea",
		daysAgo: 11,
		start: [16, 40],
		points: coast,
		photos: [
			["coast-calella", "Calella, five minutes in", 14],
			["coast-llafranc", "Down into Llafranc", 58],
			["coast-tamariu", "Tamariu. The bus back is at 20:15", 318],
		],
	},
	{
		id: "montserrat",
		title: "Sant Jeroni, the long way round",
		daysAgo: 24,
		start: [8, 5],
		points: montserrat,
		photos: [
			["montserrat-cross", "Sant Miquel first, before the climb", 37],
			["montserrat-cliffs", "The north side", 262],
		],
	},
	{
		id: "nuria",
		title: "Queralbs up to Núria",
		daysAgo: 38,
		start: [9, 45],
		points: nuria,
		photos: [["nuria-valley", "Took the rack railway down", 314]],
	},
];

/** Whether a hike came with the app. */
export const isSample = (id: string) => SAMPLES.some((sample) => sample.id === id);

/** The hikes a new journal starts with. */
export function sampleHikes(now = new Date()): Hike[] {
	return SAMPLES.map(({ id, title, daysAgo, start, points, photos }) => {
		const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, ...start);
		const route = points as Point[];
		const pinned = photos.map(([name, caption, index]): Photo => {
			const [latitude, longitude] = route[index] as Point;
			return { name, caption, latitude, longitude };
		});
		return makeHike(
			{ id, title, startedAt: day.getTime(), simulated: false, photos: pinned },
			route,
		);
	});
}
