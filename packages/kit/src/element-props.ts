import { RULES } from "sveltynx/internal/element-rules";
import { attachments } from "./web-props.js";

const byTag = Object.fromEntries(Object.values(RULES).map((rule) => [rule.tag, rule]));

/**
 * `{...rest}` on a `<View>` or a `<Text>`. The build writes the element there and puts this around the
 * spread, as only the running page knows what is in it.
 */
export function elementProps(tag: string, props: Record<string, unknown>): Record<string, unknown> {
	const { names = {}, defaults = {} } = byTag[tag] ?? {};
	const result = attachments(props);
	for (const [key, value] of Object.entries(props ?? {})) {
		// What is between the tags is the page's.
		if (key === "children" || (value === undefined && defaults[key])) continue;
		result[names[key] ?? key] = value;
	}
	return result;
}
