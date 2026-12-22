import { File, Paths } from "@sveltynx/file-system";
import { shareAsync } from "@sveltynx/sharing";
import { device } from "sveltynx/device";
import type { Hike } from "./hike.ts";

const plain = (text: string) => text.replace(/[<>&"]/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** A route as other hiking apps, watches and maps read it. */
export function gpxOf({
	title,
	startedAt,
	points,
}: Pick<Hike, "title" | "startedAt" | "points">): string {
	const places = points.map(
		([latitude, longitude, elevation, seconds]) =>
			`<trkpt lat="${latitude}" lon="${longitude}"><ele>${elevation}</ele><time>${new Date(startedAt + seconds * 1000).toISOString()}</time></trkpt>`,
	);
	return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Trails" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>${plain(title)}</name><trkseg>
${places.join("\n")}
</trkseg></trk>
</gpx>
`;
}

/** Opens the phone's share sheet with the file. A browser downloads it. */
export async function sendGpx(hike: Hike): Promise<void> {
	const name = `${hike.title.replace(/[^\p{L}\d]+/gu, "-").replace(/^-|-$/g, "") || "hike"}.gpx`;
	if (device.platform === "web") {
		const link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob([gpxOf(hike)], { type: "application/gpx+xml" }));
		link.download = name;
		link.click();
		URL.revokeObjectURL(link.href);
		return;
	}
	const file = new File(Paths.cache, name);
	await file.write(gpxOf(hike));
	await shareAsync(file.uri, { mimeType: "application/gpx+xml", dialogTitle: hike.title });
}
