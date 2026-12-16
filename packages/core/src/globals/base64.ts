const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function btoa(text: string): string {
	let output = "";
	for (let at = 0; at < text.length; at += 3) {
		const codes = [0, 1, 2].map((offset) => text.charCodeAt(at + offset));
		if (codes.some((code) => code > 255)) throw new Error("btoa takes only characters up to 255");
		const [a = 0, b = 0, c = 0] = codes.map((code) => code || 0);
		const all = (a << 16) | (b << 8) | c;
		output += LETTERS.charAt(all >> 18) + LETTERS.charAt((all >> 12) & 63);
		output += at + 1 < text.length ? LETTERS.charAt((all >> 6) & 63) : "=";
		output += at + 2 < text.length ? LETTERS.charAt(all & 63) : "=";
	}
	return output;
}

export function atob(text: string): string {
	const clean = text.replace(/\s/g, "").replace(/={1,2}$/, "");
	if (clean.length % 4 === 1 || /[^A-Za-z\d+/]/.test(clean)) throw new Error("Not base64");
	let output = "";
	let bits = 0;
	let held = 0;
	for (const char of clean) {
		held = (held << 6) | LETTERS.indexOf(char);
		bits += 6;
		if (bits < 8) continue;
		bits -= 8;
		output += String.fromCharCode((held >> bits) & 255);
	}
	return output;
}
