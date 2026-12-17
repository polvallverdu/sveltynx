import PhotosUI
import Sveltynx
import UIKit

/// The options of `types.ts`.
struct PickerSettings {
	let hasImages: Bool
	let hasVideos: Bool
	let quality: Double
	let wantsBase64: Bool
	let wantsExif: Bool
	let allowsEditing: Bool
	let allowsMultipleSelection: Bool
	let selectionLimit: Int
	let orderedSelection: Bool
	let usesFrontCamera: Bool
	let videoMaxDuration: Double
	let videoQuality: UIImagePickerController.QualityType
	let representation: PHPickerConfiguration.AssetRepresentationMode
	let style: UIModalPresentationStyle

	init(_ options: Options) throws {
		let types = try options.list("mediaTypes")
		let names = try (0..<types.count).map { try types.string($0) }
		hasImages = names.contains("images")
		hasVideos = names.contains("videos")
		quality = try options.double("quality")
		wantsBase64 = try options.boolOrNil("base64") ?? false
		wantsExif = try options.boolOrNil("exif") ?? false
		allowsEditing = try options.boolOrNil("allowsEditing") ?? false
		allowsMultipleSelection = try options.boolOrNil("allowsMultipleSelection") ?? false
		selectionLimit = try options.int("selectionLimit")
		orderedSelection = try options.boolOrNil("orderedSelection") ?? false
		usesFrontCamera = try options.stringOrNil("cameraType") == "front"
		videoMaxDuration = try options.double("videoMaxDuration")
		switch try options.intOrNil("videoQuality") ?? 0 {
		case 1: videoQuality = .typeMedium
		case 2: videoQuality = .typeLow
		case 3: videoQuality = .type640x480
		case 4: videoQuality = .typeIFrame1280x720
		case 5: videoQuality = .typeIFrame960x540
		default: videoQuality = .typeHigh
		}
		switch try options.stringOrNil("preferredAssetRepresentationMode") {
		case "compatible": representation = .compatible
		case "current": representation = .current
		default: representation = .automatic
		}
		switch try options.stringOrNil("presentationStyle") {
		case "fullScreen": style = .fullScreen
		case "pageSheet": style = .pageSheet
		case "formSheet": style = .formSheet
		case "currentContext": style = .currentContext
		case "overFullScreen": style = .overFullScreen
		case "overCurrentContext": style = .overCurrentContext
		case "popover": style = .popover
		default: style = .automatic
		}
	}
}
