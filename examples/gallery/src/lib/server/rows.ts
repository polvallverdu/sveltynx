const WORDS = ["Oak", "Beech", "Pine", "Birch", "Maple", "Alder", "Larch", "Rowan"];
const START = Date.UTC(2026, 0, 1);

export interface Row {
	id: string;
	title: string;
	changed: Date;
}

/** A thousand made-up rows, always the same. */
export const rows: Row[] = Array.from({ length: 1000 }, (_, index) => ({
	id: String(index + 1),
	title: `${WORDS[index % WORDS.length]} ${index + 1}`,
	changed: new Date(START + index * 3_600_000),
}));
