import type { LynxEventObject } from "./node.js";

/**
 * Lynx's Element PAPI: the functions the engine puts on the main thread's global object.
 * https://lynxjs.org/api/engine/element-api.html
 */
export type NativeElement = { readonly __nativeElement: unique symbol };

export type EventType =
	"bindEvent" | "catchEvent" | "capture-bind" | "capture-catch" | "global-bindEvent";

export interface WorkletListener {
	type: "worklet";
	value: (event: LynxEventObject) => void;
}

declare global {
	// The engine has it, or the prelude adds it.
	function queueMicrotask(callback: () => void): void;
	function setTimeout(callback: () => void, milliseconds?: number): number;

	function __CreatePage(componentId: string, cssId: number): NativeElement;
	function __CreateView(page: number): NativeElement;
	function __CreateText(page: number): NativeElement;
	function __CreateImage(page: number): NativeElement;
	function __CreateScrollView(page: number): NativeElement;
	function __CreateRawText(text: string): NativeElement;
	function __CreateElement(tag: string, page: number): NativeElement;
	function __InsertElementBefore(
		parent: NativeElement,
		child: NativeElement,
		before: NativeElement | undefined,
	): void;
	function __RemoveElement(parent: NativeElement, child: NativeElement): void;
	function __SetAttribute(element: NativeElement, name: string, value: unknown): void;
	function __AddDataset(element: NativeElement, name: string, value: unknown): void;
	function __SetClasses(element: NativeElement, classes: string): void;
	function __SetInlineStyles(element: NativeElement, styles: string): void;
	function __SetID(element: NativeElement, id: string | null): void;
	function __SetCSSId(elements: NativeElement[], cssId: number): void;
	function __AddEvent(
		element: NativeElement,
		type: EventType,
		name: string,
		listener: WorkletListener | undefined,
	): void;
	function __InvokeUIMethod(
		element: NativeElement,
		method: string,
		params: Record<string, unknown>,
		callback: (result: { code: number; data: unknown }) => void,
	): void;
	function __CreateList(
		page: number,
		componentAtIndex: (
			list: NativeElement,
			listId: number,
			index: number,
			operationId: number,
			reuse: boolean,
		) => number,
		enqueueComponent: (list: NativeElement, listId: number, sign: number) => void,
	): NativeElement;
	function __UpdateListCallbacks(
		list: NativeElement,
		componentAtIndex: unknown,
		enqueueComponent: unknown,
	): void;
	function __AppendElement(parent: NativeElement, child: NativeElement): void;
	function __GetElementUniqueID(element: NativeElement): number;
	function __FlushElementTree(element?: NativeElement, options?: Record<string, unknown>): void;
}
