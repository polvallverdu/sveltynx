import { Money } from "#lib/money.ts";

/** The server's own. The build of the phone must not have a word of it. */
export const SECRET = "shop-secret-7f3a";

export const shop = {
	items: [] as { id: number; name: string; count: number; gift: boolean }[],
	price: new Money(1250, "EUR"),
	/** How often each function ran, for the checks. */
	calls: {} as Record<string, number>,
	lastId: 0,
};

export function count(name: string): number {
	shop.calls[name] = (shop.calls[name] ?? 0) + 1;
	return shop.calls[name];
}
