import * as files from "@sveltynx/file-system";
import type { ImagePickerAsset } from "@sveltynx/image-picker";

/** A picked photo as something to send: the browser's own file, or the one on the phone. */
export const toFile = (asset: ImagePickerAsset): File =>
	asset.file ?? (new files.File(asset.uri) as unknown as File);
