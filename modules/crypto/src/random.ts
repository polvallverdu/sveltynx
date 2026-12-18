import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";

declare const crypto: { getRandomValues(view: Uint8Array): Uint8Array };

export async function secureRandomBytes(size: number): Promise<Uint8Array> {
	const bytes = new Uint8Array(size);
	return device.platform === "desktop"
		? nativeModule("WebCrypto").callAsync<Uint8Array>("random", bytes.byteLength)
		: crypto.getRandomValues(bytes);
}
