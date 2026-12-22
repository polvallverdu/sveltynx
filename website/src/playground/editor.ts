/** The playground's code editor: CodeMirror, in the site's colors (`--sx-code-*` in Playground.astro). */
import { autocompletion, closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
	bracketMatching,
	HighlightStyle,
	indentUnit,
	syntaxHighlighting,
} from "@codemirror/language";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	drawSelection,
	EditorView,
	highlightActiveLine,
	keymap,
	lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { svelte } from "@replit/codemirror-lang-svelte";

const color = (name: string) => ({ color: `var(--sx-code-${name})` });
const colors = HighlightStyle.define([
	{ tag: [tags.keyword, tags.operator, tags.modifier], ...color("keyword") },
	{ tag: [tags.string, tags.special(tags.string), tags.regexp], ...color("string") },
	{ tag: [tags.number, tags.bool, tags.null, tags.attributeName], ...color("constant") },
	{ tag: [tags.propertyName, tags.typeName, tags.className], ...color("constant") },
	{ tag: tags.function(tags.variableName), ...color("function") },
	{ tag: tags.function(tags.propertyName), ...color("function") },
	{ tag: tags.tagName, ...color("tag") },
	{ tag: tags.comment, ...color("comment") },
	{ tag: [tags.punctuation, tags.angleBracket], ...color("text") },
]);

const look = EditorView.theme({
	"&": { height: "100%", color: "var(--sx-fg)", backgroundColor: "var(--sx-code-bg)" },
	"&.cm-focused": { outline: "none" },
	".cm-scroller": {
		fontFamily: "var(--sx-font-mono)",
		fontSize: "var(--sl-text-code)",
		lineHeight: "1.65",
		overflow: "auto",
	},
	".cm-content": { padding: "0.75rem 0", caretColor: "var(--sx-primary)" },
	".cm-line": { padding: "0 1rem 0 0.5rem" },
	".cm-cursor": { borderLeftColor: "var(--sx-primary)", borderLeftWidth: "2px" },
	".cm-gutters": {
		backgroundColor: "var(--sx-code-bg)",
		color: "var(--sx-muted-fg)",
		border: "none",
	},
	".cm-lineNumbers .cm-gutterElement": { minWidth: "2.75rem", padding: "0 0.5rem 0 0.75rem" },
	".cm-activeLine": { backgroundColor: "var(--sx-code-line)" },
	"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
		{ backgroundColor: "var(--sx-code-selection)" },
	"&.cm-focused .cm-matchingBracket": { backgroundColor: "var(--sx-code-selection)" },
	".cm-wrong": {
		backgroundColor: "var(--sx-code-wrong)",
		boxShadow: "inset 3px 0 0 var(--sx-code-wrong-line)",
	},
	".cm-tooltip": {
		border: "1px solid var(--sx-border)",
		borderRadius: "var(--sx-radius-sm)",
		backgroundColor: "var(--sx-card-raised)",
		color: "var(--sx-fg)",
		overflow: "hidden",
	},
	".cm-tooltip.cm-tooltip-autocomplete > ul": { fontFamily: "var(--sx-font-mono)" },
	".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
		backgroundColor: "var(--sx-primary-soft)",
		color: "var(--sx-fg)",
	},
});

/** The line with the error. It goes away with the next change. */
const markLine = StateEffect.define<number | undefined>();
const wrongLine = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(marks, transaction) {
		if (transaction.docChanged) marks = Decoration.none;
		for (const effect of transaction.effects) {
			if (!effect.is(markLine)) continue;
			const { doc } = transaction.state;
			const line = effect.value;
			marks =
				line && line <= doc.lines
					? Decoration.set([Decoration.line({ class: "cm-wrong" }).range(doc.line(line).from)])
					: Decoration.none;
		}
		return marks;
	},
	provide: (field) => EditorView.decorations.from(field),
});

export interface Editor {
	code: string;
	/** Marks the line of an error, or none. */
	mark(line?: number): void;
	/** Puts the cursor there. */
	goTo(line: number, column?: number): void;
}

export function createEditor(parent: HTMLElement, onChange: () => void): Editor {
	const extensions = [
		lineNumbers(),
		history(),
		drawSelection(),
		highlightActiveLine(),
		bracketMatching(),
		closeBrackets(),
		autocompletion(),
		indentUnit.of("\t"),
		EditorState.tabSize.of(4),
		svelte(),
		syntaxHighlighting(colors),
		look,
		wrongLine,
		// Escape, then Tab, leaves the editor: CodeMirror's own rule.
		keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
		EditorView.contentAttributes.of({
			"aria-label": "The code. Escape, then Tab, leaves it.",
			spellcheck: "false",
			autocapitalize: "off",
			autocorrect: "off",
		}),
		EditorView.updateListener.of((update) => {
			if (update.docChanged && !quiet) onChange();
		}),
	];
	let quiet = false;
	const view = new EditorView({ parent, state: EditorState.create({ extensions }) });

	return {
		get code() {
			return view.state.doc.toString();
		},
		/** Other code starts anew: undo does not go back to the code before. */
		set code(doc) {
			quiet = true;
			view.setState(EditorState.create({ doc, extensions }));
			quiet = false;
		},
		mark: (line) => view.dispatch({ effects: markLine.of(line) }),
		goTo(line, column = 1) {
			const { doc } = view.state;
			const found = doc.line(Math.min(Math.max(line, 1), doc.lines));
			view.dispatch({
				selection: { anchor: Math.min(found.from + column - 1, found.to) },
				scrollIntoView: true,
			});
			view.focus();
		},
	};
}
