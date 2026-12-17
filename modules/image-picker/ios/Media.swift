import AVFoundation
import ImageIO
import Photos
import PhotosUI
import Sveltynx
import UIKit
import UniformTypeIdentifiers

private func newFile(_ ending: String) throws -> URL {
	let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
	let folder = caches.appendingPathComponent("ImagePicker", isDirectory: true)
	try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
	return folder.appendingPathComponent("\(UUID().uuidString).\(ending)")
}

private func failed(_ error: Error?) -> ModuleError {
	ModuleError("ERR_FAILED_TO_READ", "What was picked could not be read: \(error?.localizedDescription ?? "no data")")
}

/// Makes an `ImagePickerAsset` of what the new picker gave.
func readPicked(_ result: PHPickerResult, _ settings: PickerSettings) async throws -> [String: Any?] {
	let provider = result.itemProvider
	let types = provider.registeredTypeIdentifiers.compactMap { UTType($0) }
	let isVideo = !types.contains { $0.conforms(to: .image) } && types.contains { $0.conforms(to: .movie) }
	let kind: UTType = isVideo ? .movie : .image
	let wanted = types.first { $0.conforms(to: kind) } ?? kind
	let file: URL = try await withCheckedThrowingContinuation { continuation in
		provider.loadFileRepresentation(forTypeIdentifier: wanted.identifier) { found, error in
			guard let found else { return continuation.resume(throwing: failed(error)) }
			// It is gone when this returns.
			continuation.resume(with: Result {
				let ending = found.pathExtension.isEmpty ? wanted.preferredFilenameExtension ?? "bin" : found.pathExtension
				let file = try newFile(ending.lowercased())
				try FileManager.default.copyItem(at: found, to: file)
				return file
			})
		}
	}
	let name = provider.suggestedName.map { "\($0).\(file.pathExtension)" }
	var asset: [String: Any?]
	if isVideo { asset = try await video(file, name) } else { asset = try image(file, name, settings) }
	asset["assetId"] = result.assetIdentifier
	return asset
}

/// The same for the camera, and for what was cropped.
func readTaken(_ info: [UIImagePickerController.InfoKey: Any], _ settings: PickerSettings) async throws -> [String: Any?] {
	let id = (info[.phAsset] as? PHAsset)?.localIdentifier
	if info[.mediaType] as? String == UTType.movie.identifier {
		guard let taken = info[.mediaURL] as? URL else { throw failed(nil) }
		let file = try newFile(taken.pathExtension.lowercased())
		try FileManager.default.copyItem(at: taken, to: file)
		var asset = try await video(file, file.lastPathComponent)
		asset["assetId"] = id
		return asset
	}
	guard let picture = (info[.editedImage] ?? info[.originalImage]) as? UIImage,
		let data = picture.jpegData(compressionQuality: settings.quality)
	else { throw failed(nil) }
	let file = try newFile("jpg")
	try data.write(to: file)
	var asset = try describe(file, file.lastPathComponent, settings)
	if settings.wantsExif, let notes = info[.mediaMetadata] as? [String: Any] { asset["exif"] = exif(notes) }
	asset["assetId"] = id
	return asset
}

private func image(_ original: URL, _ name: String?, _ settings: PickerSettings) throws -> [String: Any?] {
	// PNG has no quality to lose, and GIF would stop moving.
	if settings.quality >= 1 || ["png", "gif"].contains(original.pathExtension) {
		return try describe(original, name, settings)
	}
	let file = try newFile("jpg")
	let options = [kCGImageDestinationLossyCompressionQuality: settings.quality] as CFDictionary
	// This way the picture keeps what the camera noted in it, and which way is up.
	guard let source = CGImageSourceCreateWithURL(original as CFURL, nil),
		let target = CGImageDestinationCreateWithURL(file as CFURL, UTType.jpeg.identifier as CFString, 1, nil)
	else { throw failed(nil) }
	CGImageDestinationAddImageFromSource(target, source, 0, options)
	guard CGImageDestinationFinalize(target) else { throw failed(nil) }
	try? FileManager.default.removeItem(at: original)
	return try describe(file, name.map { "\(($0 as NSString).deletingPathExtension).jpg" }, settings)
}

private func describe(_ file: URL, _ name: String?, _ settings: PickerSettings) throws -> [String: Any?] {
	guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
		let notes = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any]
	else { throw failed(nil) }
	let width = (notes[kCGImagePropertyPixelWidth as String] as? NSNumber)?.intValue ?? 0
	let height = (notes[kCGImagePropertyPixelHeight as String] as? NSNumber)?.intValue ?? 0
	// From 5 on, the picture lies on its side.
	let isTurned = ((notes[kCGImagePropertyOrientation as String] as? NSNumber)?.intValue ?? 1) >= 5
	var asset = basics(file, name, "image", CGSize(width: isTurned ? height : width, height: isTurned ? width : height))
	if settings.wantsBase64 { asset["base64"] = try Data(contentsOf: file).base64EncodedString() }
	if settings.wantsExif { asset["exif"] = exif(notes) }
	return asset
}

private func video(_ file: URL, _ name: String?) async throws -> [String: Any?] {
	let video = AVURLAsset(url: file)
	var size = CGSize.zero
	if let track = try await video.loadTracks(withMediaType: .video).first {
		let (natural, transform) = try await track.load(.naturalSize, .preferredTransform)
		size = natural.applying(transform)
	}
	let seconds = try await video.load(.duration).seconds
	var asset = basics(file, name, "video", CGSize(width: abs(size.width), height: abs(size.height)))
	asset["duration"] = seconds.isFinite ? (seconds * 1000).rounded() : 0
	return asset
}

private func basics(_ file: URL, _ name: String?, _ type: String, _ size: CGSize) -> [String: Any?] {
	let attributes = try? FileManager.default.attributesOfItem(atPath: file.path)
	return [
		"uri": file.absoluteString,
		"type": type,
		"width": Double(size.width),
		"height": Double(size.height),
		"fileName": name,
		"fileSize": (attributes?[.size] as? NSNumber) ?? 0,
		"mimeType": UTType(filenameExtension: file.pathExtension)?.preferredMIMEType,
	]
}

/// As Expo gives it: the camera's notes, then GPS with its prefix, then those of the file.
private func exif(_ notes: [String: Any]) -> [String: Any?] {
	var all = notes[kCGImagePropertyExifDictionary as String] as? [String: Any] ?? [:]
	for (key, value) in notes[kCGImagePropertyGPSDictionary as String] as? [String: Any] ?? [:] { all["GPS\(key)"] = value }
	for (key, value) in notes[kCGImagePropertyTIFFDictionary as String] as? [String: Any] ?? [:] { all[key] = value }
	// Only what JavaScript can have.
	return all.filter { $0.value is String || $0.value is NSNumber || $0.value is [NSNumber] || $0.value is [String] }
}
