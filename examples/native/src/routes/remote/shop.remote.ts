import { createHash } from "node:crypto";
import { error, invalid, redirect } from "@sveltejs/kit";
import { object } from "#lib/server/schema.ts";
import { count, SECRET, shop } from "#lib/server/shop.ts";
import { command, form, getRequestEvent, prerender, query } from "$app/server";

const isText = (value: string | undefined) => (value?.trim() ? undefined : "Write a name");

export const getItems = query(() => {
	count("getItems");
	return shop.items.map((item) => ({ ...item, added: new Date(0) }));
});

export const getItem = query("unchecked", (id: number) => {
	count("getItem");
	const item = shop.items.find((item) => item.id === id);
	if (!item) error(404, "There is no such item");
	return item;
});

export const getPrice = query("unchecked", ({ of }: { of: string }) => ({ of, price: shop.price }));

export const getStock = query.batch("unchecked", async (ids: number[]) => {
	const call = count("getStock");
	return (id) => {
		if (id < 0) error(400, "Not a number of an item");
		return { id, stock: id * 10, together: ids.length, call };
	};
});

export const getClock = query.live(async function* () {
	yield Date.now();
});

export const getAbout = prerender(() => `Made with ${SECRET.length} letters`);

export const getRequest = query(() => {
	const { cookies, request } = getRequestEvent();
	return { cookie: cookies.get("shop"), origin: request.headers.get("origin") };
});

export const getAccount = query(() => redirect(303, "/remote/there"));

export const start = command(() => {
	const { cookies, request } = getRequestEvent();
	shop.items = [{ id: 1, name: "Bread", count: 1, gift: false }];
	shop.calls = {};
	shop.lastId = 1;
	cookies.set("shop", "open", { path: "/", secure: false });
	return { origin: request.headers.get("origin") };
});

/** Says what else the phone should have, in the same answer. */
export const add = command("unchecked", async (name: string) => {
	shop.items.push({ id: ++shop.lastId, name, count: 1, gift: false });
	void getItems().refresh();
	return shop.lastId;
});

/** Leaves it to the phone to ask for what it shows. */
export const rename = command("unchecked", async ({ id, name }: { id: number; name: string }) => {
	await new Promise((resolve) => setTimeout(resolve, 100));
	const item = shop.items.find((item) => item.id === id);
	if (item) item.name = name;
	return item !== undefined;
});

export const breakIt = command(() => error(418, "It broke, as asked"));

export const getCalls = query(() => shop.calls);

export const addItem = form(
	object<{ name: string; count: number; gift?: boolean }>({
		name: isText,
		count: (value) => ((value ?? 0) > 0 ? undefined : "At least one"),
	}),
	async ({ name, count, gift = false }) => {
		if (name === "Nothing") invalid({ message: "The shop does not have that", path: ["name"] });
		const item = { id: ++shop.lastId, name, count, gift };
		shop.items.push(item);
		return { item };
	},
);

export const renameItem = form(
	object<{ id: number; name: string }>({ name: isText }),
	async ({ id, name }) => {
		const item = shop.items.find((item) => item.id === id);
		if (!item) error(404, "There is no such item");
		item.name = name;
		return item;
	},
);

export const leave = form(async () => redirect(303, "/remote/there"));

export const sendFile = form(
	object<{ title: string; file: File }>({
		title: isText,
		file: (file) => (file instanceof File ? undefined : "Choose a file"),
	}),
	async ({ title, file }) => {
		const bytes = Buffer.from(await file.arrayBuffer());
		return {
			title,
			name: file.name,
			type: file.type,
			size: bytes.length,
			md5: createHash("md5").update(bytes).digest("hex"),
		};
	},
);
