<script lang="ts">
	import * as Crypto from '@sveltynx/crypto';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const hex = (bytes: ArrayBuffer | Uint8Array) =>
		Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
	const bytes = (text: string) =>
		Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
	const { CryptoDigestAlgorithm: Algorithm, CryptoEncoding } = Crypto;
	const ABC = {
		[Algorithm.SHA1]: 'a9993e364706816aba3e25717850c26c9cd0d89d',
		[Algorithm.SHA256]: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
		[Algorithm.SHA384]:
			'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
		[Algorithm.SHA512]:
			'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
	};
	const abc = new TextEncoder().encode('abc');
	const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;

	const checks = {
		'the global gives random values': async () => {
			const all = new Uint8Array(1000);
			equal(crypto.getRandomValues(all) === all, true);
			equal(new Set(all).size > 200, true);
			const part = new Uint8Array(16);
			crypto.getRandomValues(new Uint32Array(part.buffer, 4, 1));
			equal([part.slice(0, 4).some(Boolean), part.slice(8).some(Boolean)], [false, false]);
			equal(crypto.getRandomValues(new BigInt64Array(2)).length, 2);
			equal(crypto.getRandomValues(new Uint8Array(0)).length, 0);
			crypto.getRandomValues(new Uint8Array(65536));
			await fails(() => crypto.getRandomValues(new Uint8Array(65537)), /QuotaExceededError/);
			await fails(() => crypto.getRandomValues(new Float64Array(1) as never), /TypeMismatchError/);
		},
		'the global gives UUIDs': () => {
			const all = new Set(Array.from({ length: 1000 }, () => crypto.randomUUID()));
			equal([all.size, [...all].every((id) => UUID.test(id))], [1000, true]);
		},
		'the global makes hashes': async () => {
			for (const [name, hash] of Object.entries(ABC)) {
				equal(hex(await crypto.subtle.digest(name, abc)), hash);
				equal(hex(await crypto.subtle.digest({ name: name.toLowerCase() }, abc.buffer)), hash);
			}
			await fails(() => crypto.subtle.digest('MD5', abc), /NotSupportedError/);
			await fails(() => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']), /does not work on the phone/);
		},
		'finds the global in every way': () => {
			const { crypto: taken } = globalThis;
			equal([taken === crypto, globalThis.crypto === crypto, Reflect.get(globalThis, 'crypto') === crypto], [true, true, true]);
		},
		speed: () => {
			const time = (body: () => unknown) => {
				const start = Date.now();
				for (let at = 0; at < 1000; at++) body();
				return Date.now() - start;
			};
			console.info(`CHECK NOTE randomUUID ${time(() => crypto.randomUUID())} µs, getRandomValues(16) ${time(() => crypto.getRandomValues(new Uint8Array(16)))} µs`);
		},
		'digestStringAsync': async () => {
			for (const [name, hash] of Object.entries(ABC)) {
				equal(await Crypto.digestStringAsync(name as Crypto.CryptoDigestAlgorithm, 'abc'), hash);
			}
			equal(await Crypto.digestStringAsync(Algorithm.MD5, 'abc'), '900150983cd24fb0d6963f7d28e17f72');
			equal(
				await Crypto.digestStringAsync(Algorithm.SHA256, 'é🔑', { encoding: CryptoEncoding.BASE64 }),
				btoa(String.fromCharCode(...new Uint8Array(await Crypto.digest(Algorithm.SHA256, new TextEncoder().encode('é🔑')))))
			);
			await fails(() => Crypto.digestStringAsync('SHA-3' as never, 'abc'), /not an algorithm/);
			await fails(() => Crypto.digestStringAsync(Algorithm.SHA1, 5 as never), /takes a string/);
			await fails(() => Crypto.digestStringAsync(Algorithm.SHA1, '', { encoding: 'x' as never }), /not an encoding/);
		},
		'digest': async () => {
			equal(hex(await Crypto.digest(Algorithm.SHA256, new DataView(abc.buffer))), ABC[Algorithm.SHA256]);
			equal(hex(await Crypto.digest(Algorithm.MD5, new Uint8Array(0))), 'd41d8cd98f00b204e9800998ecf8427e');
		},
		'random bytes': async () => {
			equal([Crypto.getRandomBytes(0).length, Crypto.getRandomBytes(10.9).length, (await Crypto.getRandomBytesAsync(1024)).length], [0, 10, 1024]);
			for (const count of [-1, 1025, Number.NaN]) await fails(() => Crypto.getRandomBytes(count), /from 0 to 1024/);
			equal(UUID.test(Crypto.randomUUID()), true);
			equal(Crypto.getRandomValues(new Int16Array(5)).length, 5);
		},
		'AES gives the values of its specification': async () => {
			// Case 4 of "The Galois/Counter Mode of Operation (GCM)", by McGrew and Viega.
			const key = await Crypto.AESEncryptionKey.import('feffe9928665731c6d6a8f9467308308', 'hex');
			const plain = bytes('d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39');
			const additionalData = bytes('feedfacedeadbeeffeedfacedeadbeefabaddad2');
			const nonce = { bytes: bytes('cafebabefacedbaddecaf888') };
			const sealed = await Crypto.aesEncryptAsync(plain, key, { nonce, additionalData });
			equal(hex(await sealed.tag()), '5bc94fbc3221a5db94fae95ae7121a47');
			equal(hex(await sealed.ciphertext()).slice(0, 32), '42831ec2217774244b7221b784d0d49c');
			equal([sealed.ivSize, sealed.tagSize, sealed.combinedSize], [12, 16, 12 + 60 + 16]);
			equal(await Crypto.aesDecryptAsync(sealed, key, { additionalData }), plain);
			await fails(() => Crypto.aesDecryptAsync(sealed, key), /not decrypted/);
		},
		'AES encrypts, and knows what was changed': async () => {
			for (const size of [128, 192, 256] as const) {
				const key = await Crypto.AESEncryptionKey.generate(size);
				const copy = await Crypto.AESEncryptionKey.import(await key.encoded('base64'), 'base64');
				equal([key.size, copy.size, (await key.bytes()).length], [size, size, size / 8]);
				const sealed = await Crypto.aesEncryptAsync(btoa('a secret'), key);
				const again = Crypto.AESSealedData.fromCombined(await sealed.combined('base64'));
				equal(await Crypto.aesDecryptAsync(again, copy, { output: 'base64' }), btoa('a secret'));
				const parts = Crypto.AESSealedData.fromParts(await sealed.iv(), await sealed.ciphertext(), await sealed.tag());
				equal(await Crypto.aesDecryptAsync(parts, copy, { output: 'base64' }), btoa('a secret'));
				const broken = await sealed.combined();
				broken[13] = (broken[13] as number) ^ 1;
				await fails(() => Crypto.aesDecryptAsync(Crypto.AESSealedData.fromCombined(broken), key), /not decrypted/);
			}
			await fails(() => Crypto.AESEncryptionKey.import(new Uint8Array(5)), /16, 24 or 32/);
			await fails(() => Crypto.AESEncryptionKey.import('xy', 'hex'), /not hexadecimal/);
			await fails(() => Crypto.AESSealedData.fromCombined(new Uint8Array(27)), /too few/);
		}
	};
</script>

<Checks title="crypto" {checks} />
