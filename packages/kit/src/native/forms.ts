import { parse } from "devalue";
import { fields, reset, setRouter } from "sveltynx/internal/defaults";
import type { LynxNode } from "sveltynx/internal/node";
import { setValue } from "sveltynx/renderer";
import { getRouter } from "./router.js";
import { type ActionResult, runAction } from "./server-data.js";

interface UpdateOptions {
	reset?: boolean;
	invalidateAll?: boolean;
	refreshAll?: boolean;
	navigate?: boolean;
}
interface SubmitInput {
	action: URL;
	formData: FormData;
	formElement: LynxNode;
	controller: AbortController;
	submitter: LynxNode | null;
	cancel(): void;
}
type AfterSubmit = (input: {
	action: URL;
	formData: FormData;
	formElement: LynxNode;
	result: ActionResult;
	update(options?: UpdateOptions): Promise<void>;
}) => unknown;
type SubmitFunction = (
	input: SubmitInput,
) => AfterSubmit | undefined | Promise<AfterSubmit | undefined>;

const enhanced = new WeakMap<LynxNode, SubmitFunction>();

/** `use:enhance`. A form sends itself this way on the phone with or without it. */
export function enhance(form: LynxNode, submit: SubmitFunction = () => undefined) {
	enhanced.set(form, submit);
	return { destroy: () => void enhanced.delete(form) };
}

export const applyAction = (result: ActionResult): Promise<void> => getRouter().applyAction(result);

export function deserialize(text: string): ActionResult {
	const result = JSON.parse(text);
	if (result.data) result.data = parse(result.data, getRouter().loader.decoders);
	return result;
}

const option = (form: LynxNode, submitter: LynxNode | null, name: string) =>
	(submitter?.attributes?.get(`form${name}`) ?? form.attributes?.get(name)) as string | undefined;

async function send(form: LynxNode, submitter: LynxNode | null): Promise<void> {
	const router = getRouter();
	const screen = router.top;
	const action = router.resolve(option(form, submitter, "action") ?? "");
	const formData = new FormData();
	for (const [name, value] of fields(form, submitter)) formData.append(name, value as string);

	if ((option(form, submitter, "method") ?? "get").toLowerCase() !== "post") {
		action.search = new URLSearchParams(formData as never).toString();
		await router.goto(action, {}, "form");
		return;
	}

	const controller = new AbortController();
	let cancelled = false;
	const after = await enhanced.get(form)?.({
		action,
		formData,
		formElement: form,
		controller,
		submitter,
		cancel: () => {
			cancelled = true;
		},
	});
	if (cancelled) return;

	const isMultipart = option(form, submitter, "enctype") === "multipart/form-data";
	if (!isMultipart && [...formData.values()].some((value) => typeof value !== "string")) {
		throw new Error('A form with files needs enctype="multipart/form-data"');
	}
	let result: ActionResult;
	try {
		result = await runAction(
			action,
			isMultipart ? formData : new URLSearchParams(formData as never),
			controller.signal,
			router.loader.decoders,
		);
	} catch (error) {
		if ((error as Error | undefined)?.name === "AbortError") return;
		const problem = await router.loader.toAppError(error, action, null);
		result = { type: "error", error: problem, ...(problem.status && { status: problem.status }) };
	}

	const update = async (options: UpdateOptions = {}) => {
		if (result.type === "success" && (options.reset ?? true)) reset(form, setValue);
		const refresh = options.refreshAll ?? options.invalidateAll ?? result.type === "success";
		if (refresh && result.type !== "redirect") await router.refresh(() => true, true);
		await router.applyAction(result, screen);
	};
	if (after) await after({ action, formData, formElement: form, result, update });
	else await update();
}

export function connectElements(): void {
	setRouter({
		follow(link) {
			const href = String(link.attributes?.get("href"));
			const replaceState = link.attributes?.has("data-sveltekit-replacestate") ?? false;
			void getRouter().goto(href, { replaceState }, "link");
		},
		submit: (form, submitter) => void send(form, submitter),
	});
}
