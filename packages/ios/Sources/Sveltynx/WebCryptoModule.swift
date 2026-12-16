import CryptoKit
import Foundation
import Security

/// The other half of the `crypto` global.
final class WebCryptoModule: NativeModule {
	override func define() {
		function("random") { args in
			var bytes = Data(count: try args.int(0))
			let count = bytes.count
			guard count > 0 else { return bytes }
			let status = bytes.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, count, $0.baseAddress!) }
			guard status == errSecSuccess else {
				throw ModuleError("ERR_RANDOM", "The phone gave no random bytes (\(status))")
			}
			return bytes
		}
		function("uuid") { _ in UUID().uuidString.lowercased() }
		asyncFunction("digest") { args in
			let data = try args.data(1)
			switch try args.string(0) {
			case "SHA-1": return Data(Insecure.SHA1.hash(data: data))
			case "SHA-256": return Data(SHA256.hash(data: data))
			case "SHA-384": return Data(SHA384.hash(data: data))
			case "SHA-512": return Data(SHA512.hash(data: data))
			case let other: throw ModuleError("ERR_INVALID_ARGUMENT", "There is no hash \"\(other)\"")
			}
		}
	}
}
