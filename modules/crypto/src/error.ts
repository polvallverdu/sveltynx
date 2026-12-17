export class CryptoError extends TypeError {
	constructor(
		readonly code: string,
		message: string,
	) {
		super(message);
	}
}
