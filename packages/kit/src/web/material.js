export { default as MaterialTheme } from "./MaterialTheme.svelte";

// Material's controls are Android's own. A browser has none.
export const available = false;

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/material is Android's own. On the website, use the one that \`sveltynx add\` copies in`,
	);
};

export const Button = missing("Button");
export const FilledTonalButton = missing("FilledTonalButton");
export const OutlinedButton = missing("OutlinedButton");
export const TextButton = missing("TextButton");
export const Switch = missing("Switch");
export const Checkbox = missing("Checkbox");
export const LinearProgressIndicator = missing("LinearProgressIndicator");
export const CircularProgressIndicator = missing("CircularProgressIndicator");
export const Text = missing("Text");
export const getMaterialColors = missing("getMaterialColors");
export const useMaterialColors = missing("useMaterialColors");
export const isDynamicColorAvailable = () => false;
