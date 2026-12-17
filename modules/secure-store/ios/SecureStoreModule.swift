import Foundation
import LocalAuthentication
import Security
import Sveltynx

final class SecureStoreModule: NativeModule {
	override func define() {
		function("canUseBiometrics") { _ in
			LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
		}
		function("get") { args in try Self.read(args.string(0), args.options(1)) }
		asyncFunction("get") { args in try Self.read(args.string(0), args.options(1)) }
		function("set") { args in try Self.write(args.string(0), args.string(1), args.options(2)) }
		asyncFunction("set") { args in try Self.write(args.string(0), args.string(1), args.options(2)) }
		function("delete") { args in
			let (key, options) = (try args.string(0), try args.options(1))
			for locked in [false, true] {
				let status = SecItemDelete(try Self.query(key, options, locked: locked) as CFDictionary)
				if status != errSecItemNotFound { try Self.check(status) }
			}
			return nil
		}
	}

	/// Values with and without Face ID are in services of their own, as a query that met one with it
	/// would ask the user.
	private static func query(_ key: String, _ options: Options, locked: Bool) throws -> [CFString: Any] {
		let service = try options.stringOrNil("keychainService") ?? "app"
		var query: [CFString: Any] = [
			kSecClass: kSecClassGenericPassword,
			kSecAttrService: "\(service):\(locked ? "auth" : "no-auth")",
			kSecAttrAccount: key,
		]
		if let group = try options.stringOrNil("accessGroup") { query[kSecAttrAccessGroup] = group }
		return query
	}

	private static func read(_ key: String, _ options: Options) throws -> String? {
		for locked in [false, true] {
			var query = try query(key, options, locked: locked)
			query[kSecReturnData] = true
			query[kSecMatchLimit] = kSecMatchLimitOne
			if locked { query[kSecUseAuthenticationContext] = try context(options) }
			var found: CFTypeRef?
			let status = SecItemCopyMatching(query as CFDictionary, &found)
			if status == errSecItemNotFound { continue }
			try check(status)
			return (found as? Data).flatMap { String(data: $0, encoding: .utf8) }
		}
		return nil
	}

	private static func write(_ key: String, _ value: String, _ options: Options) throws -> Any? {
		let locked = try options.boolOrNil("requireAuthentication") ?? false
		let accessible = try options.intOrNil("keychainAccessible").map(accessibility)
		let query = try query(key, options, locked: locked)
		var item = query
		item[kSecValueData] = Data(value.utf8)
		if locked {
			item[kSecAttrAccessControl] = SecAccessControlCreateWithFlags(
				nil, accessible ?? kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, nil)
		} else {
			item[kSecAttrAccessible] = accessible ?? kSecAttrAccessibleWhenUnlocked
		}
		var status = SecItemAdd(item as CFDictionary, nil)
		if status == errSecDuplicateItem {
			var change: [CFString: Any] = [kSecValueData: Data(value.utf8)]
			if let accessible, !locked { change[kSecAttrAccessible] = accessible }
			var known = query
			if locked { known[kSecUseAuthenticationContext] = try context(options) }
			status = SecItemUpdate(known as CFDictionary, change as CFDictionary)
		}
		try check(status)
		// The same key with the other protection is not the value any more.
		SecItemDelete(try self.query(key, options, locked: !locked) as CFDictionary)
		return nil
	}

	private static func context(_ options: Options) throws -> LAContext {
		let context = LAContext()
		if let prompt = try options.stringOrNil("authenticationPrompt") { context.localizedReason = prompt }
		return context
	}

	/// The numbers of `AFTER_FIRST_UNLOCK` and the others in `index.ts`.
	private static func accessibility(_ number: Int) -> CFString {
		switch number {
		case 0, 2: return kSecAttrAccessibleAfterFirstUnlock
		case 1, 4: return kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
		case 3: return kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
		case 6: return kSecAttrAccessibleWhenUnlockedThisDeviceOnly
		default: return kSecAttrAccessibleWhenUnlocked
		}
	}

	private static func check(_ status: OSStatus) throws {
		guard status != errSecSuccess else { return }
		let message = SecCopyErrorMessageString(status, nil) as String? ?? "The Keychain answered \(status)"
		let refused = [errSecUserCanceled, errSecAuthFailed, errSecInteractionNotAllowed].contains(status)
		throw ModuleError(refused ? "ERR_AUTHENTICATION" : "ERR_KEYCHAIN", message)
	}
}
