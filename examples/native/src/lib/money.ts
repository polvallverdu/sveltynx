/** A type of the app's own, which `transport` in hooks.ts takes between the server and the app. */
export class Money {
	constructor(
		readonly cents: number,
		readonly currency: string,
	) {}
	toString(): string {
		return `${(this.cents / 100).toFixed(2)} ${this.currency}`;
	}
}
