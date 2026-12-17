export { default as MaterialTheme } from "./ComposeMaterialTheme.svelte";

export const available = false;

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/jetpack-compose needs Android. For one component on every platform, use @sveltynx/kit/ui.`,
	);
};

export const Box = missing("Box");
export const Button = missing("Button");
export const Card = missing("Card");
export const Checkbox = missing("Checkbox");
export const CircularProgressIndicator = missing("CircularProgressIndicator");
export const Column = missing("Column");
export const DropdownMenu = missing("DropdownMenu");
export const ElevatedButton = missing("ElevatedButton");
export const ElevatedCard = missing("ElevatedCard");
export const FilledTonalButton = missing("FilledTonalButton");
export const FloatingActionButton = missing("FloatingActionButton");
export const HorizontalDivider = missing("HorizontalDivider");
export const Host = missing("Host");
export const Icon = missing("Icon");
export const IconButton = missing("IconButton");
export const LinearProgressIndicator = missing("LinearProgressIndicator");
export const NavigationBar = missing("NavigationBar");
export const OutlinedButton = missing("OutlinedButton");
export const OutlinedCard = missing("OutlinedCard");
export const OutlinedTextField = missing("OutlinedTextField");
export const Row = missing("Row");
export const SearchBar = missing("SearchBar");
export const Slider = missing("Slider");
export const Spacer = missing("Spacer");
export const Surface = missing("Surface");
export const Switch = missing("Switch");
export const Text = missing("Text");
export const TextButton = missing("TextButton");
export const TextField = missing("TextField");
export const TopAppBar = missing("TopAppBar");
export const VerticalDivider = missing("VerticalDivider");
export const getMaterialColors = missing("getMaterialColors");
export const useMaterialColors = missing("useMaterialColors");
export const isDynamicColorAvailable = () => false;
