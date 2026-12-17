// Writes src/members.ts from src/web-audio/jsi-interfaces.ts: what each member of the engine's
// objects is, so src/bridge.ts knows which calls can wait for the next batch. Run by sync-engine.sh.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.join(import.meta.dirname, "..");
const file = path.join(root, "src/web-audio/jsi-interfaces.ts");
const program = ts.createProgram([file], { target: ts.ScriptTarget.ES2022 });
const checker = program.getTypeChecker();
const source = program.getSourceFile(file);
if (!source) throw new Error(`No ${file}`);

/** An engine object's interface: it comes back as an object of the engine. */
const isEngineObject = (type: ts.Type): boolean => {
	const parts = type.isUnion() ? type.types : [type];
	return parts.some((part) => /^I[A-Z]/.test(part.symbol?.getName() ?? ""));
};

// "v": a method that returns nothing, so it waits for the next batch. "o": a method that returns an
// engine object, which gets its number from the page, so it also waits. "s": a method whose answer is
// needed now. "p": a property of plain value, read at once and written with the next batch. "q": a
// property that is an engine object, read once. "a": a method that fills the arrays it is given,
// which the engine sends back.
const kinds = new Map<string, string>();
const conflicts: string[] = [];
const note = (name: string, kind: string) => {
	const known = kinds.get(name);
	if (known && known !== kind) conflicts.push(`${name}: ${known} and ${kind}`);
	kinds.set(name, known ?? kind);
};

ts.forEachChild(source, (node) => {
	if (!ts.isInterfaceDeclaration(node) || !/^I[A-Z]/.test(node.name.text)) return;
	for (const member of node.members) {
		if (!member.name || !ts.isIdentifier(member.name)) continue;
		const name = member.name.text;
		const type = checker.getTypeAtLocation(member);
		const signature = type.getCallSignatures()[0];
		if (signature) {
			const result = checker.getReturnTypeOfSignature(signature);
			if (result.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined)) note(name, "v");
			else if (isEngineObject(result)) note(name, "o");
			else note(name, "s");
		} else {
			note(name, isEngineObject(type) ? "q" : "p");
		}
	}
});

// A name with two kinds is asked for at once, which is right for both, except where the other kind
// is only the recorder's or the file player's, which this package does not build.
const WEB_AUDIO: Record<string, string> = { start: "v", stop: "v", playbackRate: "q" };
for (const conflict of conflicts) {
	const name = conflict.split(":")[0] as string;
	kinds.set(
		name,
		WEB_AUDIO[name] ?? (kinds.get(name) === "q" || kinds.get(name) === "p" ? "p" : "s"),
	);
}
const FILLS = [
	"copyFromChannel",
	"getByteFrequencyData",
	"getByteTimeDomainData",
	"getFloatFrequencyData",
	"getFloatTimeDomainData",
	"getFrequencyResponse",
];
for (const name of FILLS) {
	if (!kinds.has(name)) throw new Error(`No method ${name} in jsi-interfaces.ts`);
	kinds.set(name, "a");
}
// What Sveltynx's own nodes add (src/compressor.ts).
const OURS: Record<string, string> = {
	threshold: "q",
	knee: "q",
	ratio: "q",
	attack: "q",
	release: "q",
	reduction: "p",
};
for (const [name, kind] of Object.entries(OURS)) {
	if (kinds.has(name) && kinds.get(name) !== kind)
		throw new Error(`${name} is already a ${kinds.get(name)}`);
	kinds.set(name, kind);
}
const entries = [...kinds].sort(([a], [b]) => (a < b ? -1 : 1));
fs.writeFileSync(
	path.join(root, "src/members.ts"),
	`// Written by scripts/members.ts from src/web-audio/jsi-interfaces.ts. Do not change it here.\n` +
		`export const MEMBERS: Record<string, "v" | "o" | "s" | "p" | "q" | "a"> = {\n` +
		entries.map(([name, kind]) => `\t${name}: "${kind}",`).join("\n") +
		`\n};\n`,
);
console.log(
	`${entries.length} members${conflicts.length ? `; asked at once: ${conflicts.join(", ")}` : ""}`,
);
