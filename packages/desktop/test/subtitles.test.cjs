const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseSubtitles } = require("../subtitles.cjs");

test("parses WebVTT and SubRip cues with wrapped lines and overlapping times", () => {
	const file = [
		"\uFEFFWEBVTT\r\n",
		"NOTE ignored metadata\r\n00:00.000 --> 00:04.000\r\nignored",
		"2\r\n00:00:01,500 --> 00:00:02,250\r\nAnother line",
		"00:00.300 --> 00:02.000 align:center\r\n<v Speaker>Hello &amp; <i>world</i>\r\nAgain",
		"00:04.000 --> 00:03.000\r\ninvalid interval",
	].join("\r\n\r\n");

	assert.deepEqual(parseSubtitles(file), [
		{ start: 0.3, end: 2, text: "Hello & world\nAgain" },
		{ start: 1.5, end: 2.25, text: "Another line" },
	]);
});
