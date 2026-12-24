import type { Transport } from "@sveltejs/kit/hooks";
import { Money } from "#lib/money.ts";

export const transport: Transport = {
	Money: {
		encode: (value) => value instanceof Money && [value.cents, value.currency],
		decode: ([cents, currency]) => new Money(cents, currency),
	},
};
