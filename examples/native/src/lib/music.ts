const names: [string, string][] = [
	["Warm Static", "Paper Lanterns"],
	["Harbour Lights", "Nil Ferrer"],
	["Low Tide", "The Long Weekend"],
	["Violet Hour", "Mara Quill"],
	["Fernweh", "Oslo Garden"],
	["Ember & Ash", "Slow Parade"],
	["Grey Room", "Ilse Varga"],
	["Night Swim", "Costa Azul"],
];
const songs = [
	"Opening",
	"Half Awake",
	"Glass Roads",
	"Interlude",
	"Second Summer",
	"Telephone",
	"Undertow",
	"Last Train",
	"Afterglow",
];

export const albums = names.map(([title, artist], index) => ({
	id: String(index + 1),
	title,
	artist,
	cover: `/covers/${index + 1}.jpg`,
	songs: songs.slice(index % 3),
}));
