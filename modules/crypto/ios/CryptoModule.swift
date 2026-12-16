import CommonCrypto
import CryptoKit
import Foundation
import Sveltynx

final class CryptoModule: NativeModule {
	override func define() {
		asyncFunction("digest") { args in try Self.digest(args.string(0), args.data(1)) }
		asyncFunction("digestString") { args in
			let hash = try Self.digest(args.string(0), Data(args.string(1).utf8))
			if try args.string(2) == "base64" { return hash.base64EncodedString() }
			return hash.map { String(format: "%02x", $0) }.joined()
		}
		// The arguments are the key, the nonce, the data, the bytes of the tag, and the additional data.
		asyncFunction("seal") { args in
			try Self.aes("encrypted") {
				let nonce = try AES.GCM.Nonce(data: args.data(1))
				let key = SymmetricKey(data: try args.data(0))
				let box = try AES.GCM.seal(
					args.data(2), using: key, nonce: nonce, authenticating: args.dataOrNil(4) ?? Data())
				// The tag always has 16 bytes here, as with Expo.
				return box.ciphertext + box.tag
			}
		}
		asyncFunction("open") { args in
			let sealed = try args.data(2)
			let tagLength = try args.int(3)
			guard tagLength == 16, sealed.count >= 16 else {
				throw ModuleError("ERR_AES", "iOS decrypts only data with a tag of 16 bytes")
			}
			return try Self.aes("decrypted") {
				let box = try AES.GCM.SealedBox(
					nonce: AES.GCM.Nonce(data: args.data(1)), ciphertext: sealed.dropLast(16), tag: sealed.suffix(16))
				let key = SymmetricKey(data: try args.data(0))
				return try AES.GCM.open(box, using: key, authenticating: args.dataOrNil(4) ?? Data())
			}
		}
	}

	private static func aes(_ what: String, _ body: () throws -> Data) throws -> Data {
		do {
			return try body()
		} catch let error as CryptoKitError {
			throw ModuleError("ERR_AES", "The data was not \(what): \(error)")
		}
	}

	private typealias Hash = (UnsafeRawPointer?, CC_LONG, UnsafeMutablePointer<UInt8>?) -> UnsafeMutablePointer<UInt8>?

	private static func digest(_ algorithm: String, _ data: Data) throws -> Data {
		switch algorithm {
		case "SHA-1": return Data(Insecure.SHA1.hash(data: data))
		case "SHA-256": return Data(SHA256.hash(data: data))
		case "SHA-384": return Data(SHA384.hash(data: data))
		case "SHA-512": return Data(SHA512.hash(data: data))
		case "MD5": return Data(Insecure.MD5.hash(data: data))
		case "MD2": return hash(data, CC_MD2, CC_MD2_DIGEST_LENGTH)
		case "MD4": return hash(data, CC_MD4, CC_MD4_DIGEST_LENGTH)
		default: throw ModuleError("ERR_CRYPTO_UNAVAILABLE", "iOS does not have \(algorithm)")
		}
	}

	private static func hash(_ data: Data, _ function: Hash, _ length: Int32) -> Data {
		var output = [UInt8](repeating: 0, count: Int(length))
		data.withUnsafeBytes { _ = function($0.baseAddress, CC_LONG(data.count), &output) }
		return Data(output)
	}
}
