/**
 * The app's own map: paths and heights first, roads quiet. It is a MapLibre style, so the phone and
 * the website draw the same one. The map is OpenFreeMap's, and the shaded slopes come from the open
 * terrain tiles on AWS. Neither needs a key.
 */
interface Colors {
	land: string;
	wood: string;
	grass: string;
	rock: string;
	town: string;
	water: string;
	building: string;
	road: string;
	roadEdge: string;
	path: string;
	border: string;
	shadow: string;
	light: string;
	text: string;
	halo: string;
	waterText: string;
}

const LIGHT: Colors = {
	land: "#eef1ea",
	wood: "#d2e0cc",
	grass: "#e1ead7",
	rock: "#e3e4e1",
	town: "#e6e7e2",
	water: "#a9cfdf",
	building: "#d3d6cf",
	road: "#ffffff",
	roadEdge: "#c9cec6",
	path: "#7a5a43",
	border: "#8f9a92",
	shadow: "#4c5a50",
	light: "#ffffff",
	text: "#2c3530",
	halo: "#f6f8f4",
	waterText: "#33677d",
};

const DARK: Colors = {
	land: "#1a201d",
	wood: "#1c2a22",
	grass: "#1e2721",
	rock: "#242a27",
	town: "#222825",
	water: "#16323d",
	building: "#2a312d",
	road: "#3a433e",
	roadEdge: "#141816",
	path: "#a58a75",
	border: "#56625b",
	shadow: "#000000",
	light: "#54645a",
	text: "#c5cec8",
	halo: "#141816",
	waterText: "#6fa3b8",
};

const is = (field: string, ...values: string[]) => ["match", ["get", field], values, true, false];
const byZoom = (...stops: number[]) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops];
const name = ["coalesce", ["get", "name:latin"], ["get", "name"]];

function styleOf(c: Colors): string {
	const area = (id: string, source: string, color: string, filter?: unknown) => ({
		id,
		type: "fill",
		source: "map",
		"source-layer": source,
		...(filter ? { filter } : {}),
		paint: { "fill-color": color },
	});
	const line = (
		id: string,
		source: string,
		filter: unknown,
		color: string,
		width: unknown,
		dash?: number[],
	) => ({
		id,
		type: "line",
		source: "map",
		"source-layer": source,
		filter,
		layout: { "line-cap": dash ? "butt" : "round", "line-join": "round" },
		paint: { "line-color": color, "line-width": width, ...(dash && { "line-dasharray": dash }) },
	});
	const label = (id: string, source: string, filter: unknown, more: object, color = c.text) => ({
		id,
		type: "symbol",
		source: "map",
		"source-layer": source,
		filter,
		layout: {
			"text-field": name,
			"text-font": ["Noto Sans Regular"],
			"text-max-width": 7,
			...more,
		},
		paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.4 },
	});
	const big = is("class", "motorway", "trunk", "primary", "secondary", "tertiary");
	const small = is("class", "minor", "service");

	return JSON.stringify({
		version: 8,
		glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
		sources: {
			map: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
			heights: {
				type: "raster-dem",
				tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
				encoding: "terrarium",
				tileSize: 256,
				maxzoom: 13,
				attribution:
					'<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain Tiles</a>',
			},
		},
		layers: [
			{ id: "land", type: "background", paint: { "background-color": c.land } },
			area("town", "landuse", c.town, is("class", "residential", "commercial", "industrial")),
			area("wood", "landcover", c.wood, is("class", "wood")),
			area("grass", "landcover", c.grass, is("class", "grass", "farmland", "wetland")),
			area("rock", "landcover", c.rock, is("class", "rock", "ice", "sand")),
			{
				id: "slopes",
				type: "hillshade",
				source: "heights",
				paint: {
					"hillshade-shadow-color": c.shadow,
					"hillshade-highlight-color": c.light,
					"hillshade-accent-color": c.shadow,
					"hillshade-exaggeration": 0.35,
				},
			},
			area("water", "water", c.water),
			line(
				"stream",
				"waterway",
				["!=", ["get", "brunnel"], "tunnel"],
				c.water,
				byZoom(9, 0.5, 16, 3),
			),
			{ ...area("building", "building", c.building), minzoom: 14 },
			line("rail", "transportation", is("class", "rail"), c.border, byZoom(10, 0.5, 16, 2), [4, 2]),
			{
				...line("small-edge", "transportation", small, c.roadEdge, byZoom(12, 0.6, 17, 9)),
				minzoom: 12,
			},
			line("big-edge", "transportation", big, c.roadEdge, byZoom(7, 0.6, 12, 3.2, 17, 15)),
			{
				...line("small-road", "transportation", small, c.road, byZoom(12, 0.2, 17, 7)),
				minzoom: 12,
			},
			line("big-road", "transportation", big, c.road, byZoom(7, 0.3, 12, 2, 17, 12)),
			{
				...line(
					"path",
					"transportation",
					is("class", "path", "track"),
					c.path,
					byZoom(12, 0.6, 17, 2),
					[3, 1.6],
				),
				minzoom: 12,
			},
			line("border", "boundary", ["==", ["get", "admin_level"], 2], c.border, 1.2, [5, 2, 1, 2]),
			{
				...label("path-name", "transportation_name", is("class", "path", "track"), {
					"symbol-placement": "line",
					"text-size": 11,
				}),
				minzoom: 15,
			},
			label(
				"lake-name",
				"water_name",
				["has", "name"],
				{ "text-size": 12, "text-font": ["Noto Sans Italic"] },
				c.waterText,
			),
			{
				...label("peak", "mountain_peak", ["has", "name"], {
					"text-field": ["concat", "▲\n", name, "\n", ["to-string", ["get", "ele"]]],
					"text-size": 11,
				}),
				minzoom: 11,
			},
			label("village", "place", is("class", "village", "hamlet"), {
				"text-size": byZoom(9, 10, 15, 14),
			}),
			label("town-name", "place", is("class", "town", "city"), {
				"text-size": byZoom(6, 11, 14, 18),
				"text-font": ["Noto Sans Bold"],
			}),
		],
	});
}

export const mapStyle = { light: styleOf(LIGHT), dark: styleOf(DARK) };
