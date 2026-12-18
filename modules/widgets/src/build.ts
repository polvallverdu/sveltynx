import { placeholder, serialize } from "./template.js";
import {
	type LiveActivityLayoutFunction,
	WIDGET_FAMILIES,
	type WidgetFamily,
	type WidgetLayout,
} from "./types.js";

/** A widget's template for each family, as the phone keeps it. */
export function widgetTemplate<Props>(layout: WidgetLayout<Props>): string {
	const families: Partial<Record<WidgetFamily, unknown>> = {};
	for (const family of WIDGET_FAMILIES)
		families[family] = layout(placeholder<Props>(""), { family }) || null;
	return serialize(families);
}

/** A Live Activity's template: each part, and Android's notification. */
export const activityTemplate = <Props>(layout: LiveActivityLayoutFunction<Props>): string =>
	serialize(layout(placeholder<Props>("")));

/** Props as text. Dates become ISO texts, which a timer reads. */
export const propsText = (props: unknown): string => JSON.stringify(props ?? {});
