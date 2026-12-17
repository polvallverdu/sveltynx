/** The body of a form with one file, in the parts that native code puts together. */
export function multipart(
	file: { uri: string; name: string },
	type: string,
	field = "file",
	parameters: Record<string, string> = {},
) {
	const boundary = `----sveltynx${Math.random().toString(36).slice(2)}`;
	const quote = (name: string) => `"${name.replace(/\r\n|\r|\n/g, "%0D%0A").replace(/"/g, "%22")}"`;
	const head = `--${boundary}\r\nContent-Disposition: form-data; name=`;
	const fields = Object.entries(parameters)
		.map(([name, value]) => `${head}${quote(name)}\r\n\r\n${value}\r\n`)
		.join("");
	return {
		type: `multipart/form-data; boundary=${boundary}`,
		parts: [
			`${fields}${head}${quote(field)}; filename=${quote(file.name)}\r\nContent-Type: ${type}\r\n\r\n`,
			{ file: file.uri },
			`\r\n--${boundary}--\r\n`,
		],
	};
}
