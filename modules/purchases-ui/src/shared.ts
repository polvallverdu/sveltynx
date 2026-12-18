import type { CustomVariables } from "./types.js";

/** The values alone, as RevenueCat's native SDKs take them. */
export function customVariablesMap(
	customVariables: CustomVariables | undefined,
): Record<string, string | number | boolean> | null {
	if (!customVariables) return null;
	const result: Record<string, string | number | boolean> = {};
	for (const [key, variable] of Object.entries(customVariables)) {
		if (variable.type === "number" && !Number.isFinite(variable.value)) {
			console.warn(
				`[RevenueCatUI] Custom variable '${key}' has non-finite number value (${variable.value}). Skipping.`,
			);
			continue;
		}
		result[key] = variable.value;
	}
	return result;
}
