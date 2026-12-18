function timestamp(value) {
	const match = /^(?:(\d+):)?([0-5]\d):([0-5]\d)[.,](\d{3})(?:\s|$)/.exec(value.trim());
	return match
		? Number(match[1] ?? 0) * 3600 +
				Number(match[2]) * 60 +
				Number(match[3]) +
				Number(match[4]) / 1000
		: NaN;
}

const entities = { amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f" };

function parseSubtitles(input) {
	const cues = [];
	const normalized = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
	for (const block of normalized.split(/\n[\t ]*\n/)) {
		if (/^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block.trimStart())) continue;
		const lines = block.split("\n");
		const at = lines.findIndex((line) => line.includes("-->"));
		if (at < 0) continue;
		const [start, end, extra] = lines[at].split("-->");
		if (extra !== undefined) continue;
		const from = timestamp(start);
		const to = timestamp(end);
		if (!Number.isFinite(to) || !(to > from)) continue;
		const text = lines
			.slice(at + 1)
			.join("\n")
			.replace(/<[^>]+>/g, "")
			.replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name) => entities[name])
			.trim();
		if (text) cues.push({ start: from, end: to, text });
	}
	return cues.sort((a, b) => a.start - b.start);
}

module.exports = { parseSubtitles };
