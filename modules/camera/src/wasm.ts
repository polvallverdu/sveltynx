import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import file from "zxing-wasm/reader/zxing_reader.wasm?url";

// By itself it would take the file from a server of others.
prepareZXingModule({ overrides: { locateFile: () => file } });

export { BarcodeDetector };
