import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Image, parseColor, readPng, resize, round } from "./image.js";

/** Android TV's banner: 320 by 180 pixels at xhdpi, 160 by 90 dp. */
export const BANNER = { width: 320, height: 180 };

/**
 * Draws the name in white on a clear picture of the banner's size, right of the icon, with the fonts
 * of Java, which every Android build has. Java takes the text from its input, so any language gets
 * there, and draws it with the fonts of the computer that builds.
 */
const PROGRAM = `
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.ArrayList;
import java.util.List;
import javax.imageio.ImageIO;

public class SveltynxBanner {
	public static void main(String[] args) throws Exception {
		int width = Integer.parseInt(args[0]), height = Integer.parseInt(args[1]);
		int left = Integer.parseInt(args[2]), right = Integer.parseInt(args[3]);
		String text = new String(System.in.readAllBytes(), StandardCharsets.UTF_8).trim();
		BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
		Graphics2D g = image.createGraphics();
		g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
		g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
		g.setRenderingHint(RenderingHints.KEY_FRACTIONALMETRICS, RenderingHints.VALUE_FRACTIONALMETRICS_ON);
		g.setColor(Color.WHITE);
		int room = width - left - right;
		List<String> lines = List.of(text);
		Font font = null;
		// One line as large as fits, else two, else the end is cut off.
		search:
		for (int count = 1; count <= 2; count++) {
			for (int size = height * 22 / 100; size >= height * 11 / 100; size--) {
				font = new Font(Font.SANS_SERIF, Font.BOLD, size);
				FontMetrics metrics = g.getFontMetrics(font);
				List<String> split = split(text, count, metrics, room);
				if (split != null) { lines = split; break search; }
			}
		}
		FontMetrics metrics = g.getFontMetrics(font);
		if (metrics.stringWidth(lines.get(0)) > room && text.contains(" ")) {
			// As many words as fit on the first line, and the rest on the second.
			String[] words = text.split(" ");
			int at = 1;
			while (at < words.length && metrics.stringWidth(String.join(" ", Arrays.copyOfRange(words, 0, at + 1))) <= room) at++;
			lines = List.of(
				String.join(" ", Arrays.copyOfRange(words, 0, at)),
				String.join(" ", Arrays.copyOfRange(words, at, words.length)));
		}
		if (metrics.stringWidth(lines.get(lines.size() - 1)) > room) {
			String last = lines.get(lines.size() - 1);
			while (last.length() > 1 && metrics.stringWidth(last + "…") > room) last = last.substring(0, last.length() - 1);
			lines = new ArrayList<>(lines);
			lines.set(lines.size() - 1, last + "…");
		}
		g.setFont(font);
		int lineHeight = metrics.getAscent() + metrics.getDescent();
		int y = (height - lineHeight * lines.size()) / 2 + metrics.getAscent();
		for (String line : lines) {
			g.drawString(line, left, y);
			y += lineHeight;
		}
		ImageIO.write(image, "png", System.out);
	}

	/** The text in \`count\` lines that each fit, broken between words, or null. */
	static List<String> split(String text, int count, FontMetrics metrics, int room) {
		if (count == 1) return metrics.stringWidth(text) <= room ? List.of(text) : null;
		String[] words = text.split(" ");
		for (int at = words.length - 1; at > 0; at--) {
			String first = String.join(" ", Arrays.copyOfRange(words, 0, at));
			String second = String.join(" ", Arrays.copyOfRange(words, at, words.length));
			if (metrics.stringWidth(first) <= room && metrics.stringWidth(second) <= room) return List.of(first, second);
		}
		return null;
	}
}
`;

/** The name drawn by Java, or undefined where there is no Java or it fails. */
function drawName(name: string, left: number, right: number, java: string): Image | undefined {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-banner-"));
	try {
		const file = path.join(folder, "SveltynxBanner.java");
		fs.writeFileSync(file, PROGRAM);
		const { status, stdout } = spawnSync(
			java,
			[
				"-Djava.awt.headless=true",
				file,
				String(BANNER.width),
				String(BANNER.height),
				String(left),
				String(right),
			],
			{ input: name, maxBuffer: 1 << 24 },
		);
		if (status !== 0 || !stdout?.length) return undefined;
		return readPng(stdout);
	} catch {
		return undefined;
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

/** Java of `JAVA_HOME`, or the one on the path. */
export function javaOf(env: NodeJS.ProcessEnv = process.env): string {
	const name = process.platform === "win32" ? "java.exe" : "java";
	return env.JAVA_HOME ? path.join(env.JAVA_HOME, "bin", name) : name;
}

/** Black or white, whichever stands out more on the color. */
function textColor(background: string): [number, number, number] {
	const [r, g, b] = parseColor(background);
	return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? [0, 0, 0] : [255, 255, 255];
}

/**
 * The banner of Android TV's launcher: the app's own picture, or one made of the icon on its color
 * and the name next to it. `icon` is the whole icon as a square, as a launcher shows it.
 */
export function tvBanner(options: {
	banner: string | undefined;
	icon: Image;
	name: string;
	background: string;
	java: string;
	/** Told when the name could not be drawn. */
	warn?: (message: string) => void;
}): Image {
	const { width, height } = BANNER;
	if (options.banner) return resize(readPng(options.banner), width, height);
	const out = { width, height, data: new Uint8Array(width * height * 4) };
	const [r, g, b] = parseColor(options.background);
	for (let i = 0; i < out.data.length; i += 4) out.data.set([r, g, b, 255], i);
	// The icon on the left, as large as the launcher's own, and the name on the right.
	const side = Math.round(height * 0.6);
	const margin = Math.round(width * 0.075);
	paste(
		out,
		round(resize(options.icon, side), 0.22),
		margin,
		Math.round((height - side) / 2),
		undefined,
	);
	const name = drawName(
		options.name,
		margin + side + Math.round(margin * 0.75),
		margin,
		options.java,
	);
	if (name) paste(out, name, 0, 0, textColor(options.background));
	else
		options.warn?.(
			"Java could not draw the name on the TV banner, so it has only the icon. Give android.tv.banner in sveltynx.config.js, a PNG of 320 by 180 pixels",
		);
	return out;
}

/** Puts `over` on `under` at `x`, `y`, in its own size, in `color` if one is given. */
function paste(
	under: Image,
	over: Image,
	x: number,
	y: number,
	color: [number, number, number] | undefined,
) {
	for (let row = 0; row < over.height; row++) {
		for (let column = 0; column < over.width; column++) {
			const [tx, ty] = [x + column, y + row];
			if (tx < 0 || ty < 0 || tx >= under.width || ty >= under.height) continue;
			const from = (row * over.width + column) * 4;
			const to = (ty * under.width + tx) * 4;
			const alpha = (over.data[from + 3] as number) / 255;
			if (!alpha) continue;
			for (let c = 0; c < 3; c++) {
				const top = (color ? color[c] : over.data[from + c]) as number;
				under.data[to + c] = Math.round(top * alpha + (under.data[to + c] as number) * (1 - alpha));
			}
		}
	}
}
