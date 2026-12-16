/** Text fields only: the phone has no files to add until there is a native module for them. */
export class FormData {
	#list: [string, string][] = [];

	append(name: string, value: unknown): void {
		this.#list.push([String(name), String(value)]);
	}
	delete(name: string): void {
		this.#list = this.#list.filter(([key]) => key !== name);
	}
	get(name: string): string | null {
		return this.#list.find(([key]) => key === name)?.[1] ?? null;
	}
	getAll(name: string): string[] {
		return this.#list.filter(([key]) => key === name).map(([, value]) => value);
	}
	has(name: string): boolean {
		return this.#list.some(([key]) => key === name);
	}
	set(name: string, value: unknown): void {
		const index = this.#list.findIndex(([key]) => key === name);
		if (index < 0) {
			this.append(name, value);
			return;
		}
		this.#list[index] = [name, String(value)];
		this.#list = this.#list.filter(([key], at) => at === index || key !== name);
	}
	forEach(visit: (value: string, name: string, data: FormData) => void): void {
		for (const [name, value] of this.#list) visit(value, name, this);
	}
	*entries(): IterableIterator<[string, string]> {
		for (const [name, value] of this.#list) yield [name, value];
	}
	*keys(): IterableIterator<string> {
		for (const [name] of this.#list) yield name;
	}
	*values(): IterableIterator<string> {
		for (const [, value] of this.#list) yield value;
	}
	[Symbol.iterator](): IterableIterator<[string, string]> {
		return this.entries();
	}
}
