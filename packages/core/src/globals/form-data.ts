/**
 * A file on the phone, as React Native has it. `File` of `@sveltynx/file-system` and what
 * `@sveltynx/image-picker` gives are ones too.
 */
export interface FormDataFile {
	/** A `file://` address, or Android's `content://`. */
	uri: string;
	name?: string | null;
	type?: string | null;
}
export type FormDataValue = string | FormDataFile;

export const isFile = (value: unknown): value is FormDataFile =>
	typeof value === "object" &&
	typeof (value as FormDataFile | null)?.uri === "string" &&
	/^(file|content):/.test((value as FormDataFile).uri);

const toValue = (value: unknown): FormDataValue => (isFile(value) ? value : String(value));

/** A form's fields. Files stay on the phone's disk until native code sends them. */
export class FormData {
	#list: [string, FormDataValue][] = [];

	append(name: string, value: unknown, fileName?: string): void {
		const item = toValue(value);
		this.#list.push([
			String(name),
			fileName === undefined || typeof item === "string"
				? item
				: { uri: item.uri, name: fileName, ...(item.type && { type: item.type }) },
		]);
	}
	delete(name: string): void {
		this.#list = this.#list.filter(([key]) => key !== name);
	}
	get(name: string): FormDataValue | null {
		return this.#list.find(([key]) => key === name)?.[1] ?? null;
	}
	getAll(name: string): FormDataValue[] {
		return this.#list.filter(([key]) => key === name).map(([, value]) => value);
	}
	has(name: string): boolean {
		return this.#list.some(([key]) => key === name);
	}
	set(name: string, value: unknown, fileName?: string): void {
		const index = this.#list.findIndex(([key]) => key === name);
		if (index < 0) {
			this.append(name, value, fileName);
			return;
		}
		this.append(name, value, fileName);
		this.#list[index] = this.#list.pop() as [string, FormDataValue];
		this.#list = this.#list.filter(([key], at) => at === index || key !== name);
	}
	forEach(visit: (value: FormDataValue, name: string, data: FormData) => void): void {
		for (const [name, value] of this.#list) visit(value, name, this);
	}
	*entries(): IterableIterator<[string, FormDataValue]> {
		for (const [name, value] of this.#list) yield [name, value];
	}
	*keys(): IterableIterator<string> {
		for (const [name] of this.#list) yield name;
	}
	*values(): IterableIterator<FormDataValue> {
		for (const [, value] of this.#list) yield value;
	}
	[Symbol.iterator](): IterableIterator<[string, FormDataValue]> {
		return this.entries();
	}
}
