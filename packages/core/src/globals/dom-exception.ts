/** The numbers that old code compares instead of the names. */
const CODES: Record<string, number> = {
	NotFoundError: 8,
	NotSupportedError: 9,
	InvalidStateError: 11,
	SyntaxError: 12,
	InvalidAccessError: 15,
	TypeMismatchError: 17,
	NetworkError: 19,
	AbortError: 20,
	QuotaExceededError: 22,
	TimeoutError: 23,
	DataCloneError: 25,
};

export class DOMException extends Error {
	constructor(message = "", name = "Error") {
		super(message);
		this.name = name;
	}
	get code(): number {
		return CODES[this.name] ?? 0;
	}
}
