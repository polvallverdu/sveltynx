import { around, isInside, nameCode, place, Sightings } from "./codes.js";
import type { BarcodeScanningResult, BarcodeType, CameraType, Point } from "./types.js";

/** The names of the browser's `BarcodeDetector`. */
const FORMATS: Record<BarcodeType, string> = {
	aztec: "aztec",
	codabar: "codabar",
	code39: "code_39",
	code93: "code_93",
	code128: "code_128",
	datamatrix: "data_matrix",
	ean8: "ean_8",
	ean13: "ean_13",
	itf14: "itf",
	pdf417: "pdf417",
	qr: "qr_code",
	upc_a: "upc_a",
	upc_e: "upc_e",
};
const TYPES = new Map(Object.entries(FORMATS).map(([type, format]) => [format, type]));

interface Detected {
	format: string;
	rawValue: string;
	cornerPoints: readonly Point[];
}
interface Detector {
	detect(source: ImageBitmapSource): Promise<Detected[]>;
}
interface DetectorClass {
	new (options: { formats: string[] }): Detector;
	getSupportedFormats(): Promise<readonly string[]>;
}

/** The browser's own reader, if it knows all the types. Otherwise one in WebAssembly, loaded now. */
async function makeDetector(types: readonly BarcodeType[]): Promise<Detector> {
	const formats = types.map((type) => FORMATS[type]);
	const own = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
	try {
		const known = (await own?.getSupportedFormats()) ?? [];
		if (own && formats.every((format) => known.includes(format))) return new own({ formats });
	} catch {
		// Some browsers have the class, and nothing behind it.
	}
	const { BarcodeDetector } = await import("./wasm.js");
	return new BarcodeDetector({ formats: formats as never }) as Detector;
}

/** Reads the codes in a picture, in the picture's pixels. */
async function read(
	detector: Detector,
	source: ImageBitmapSource,
	types: readonly BarcodeType[],
): Promise<BarcodeScanningResult[]> {
	const found: BarcodeScanningResult[] = [];
	for (const { format, rawValue, cornerPoints } of await detector.detect(source)) {
		const named = nameCode(TYPES.get(format) as BarcodeType, rawValue, types);
		const points = cornerPoints.map(({ x, y }) => ({ x, y }));
		if (named) found.push({ ...named, cornerPoints: points, bounds: around(points) });
	}
	return found;
}

export async function readPicture(
	picture: ImageBitmapSource,
	types: readonly BarcodeType[],
): Promise<BarcodeScanningResult[]> {
	return read(await makeDetector(types), picture, types);
}

/** Why there is no picture, in words for the developer. */
function reason(error: unknown): string {
	const { name, message } = error as Error;
	if (name === "NotAllowedError") return "The user did not let the app use the camera";
	if (name === "NotFoundError") return "This device has no camera";
	if (name === "NotReadableError") return "Another app uses the camera";
	return message || name;
}

export async function getStream(video: MediaTrackConstraints | true): Promise<MediaStream> {
	const devices = navigator.mediaDevices as MediaDevices | undefined;
	if (!devices) throw new Error("A browser gives the camera only to pages on https or localhost");
	return devices.getUserMedia({ video });
}

interface Listeners {
	onready(): void;
	onerror(message: string): void;
	onscanned(code: BarcodeScanningResult): void;
}

export interface OpenCamera {
	/** Looks for these from now on, and for nothing if there are none. */
	scan(types: BarcodeType[]): void;
	setTorch(on: boolean): void;
	close(): void;
}

/** The time between two looks. The WebAssembly one takes the page's own thread. */
const PAUSE = 150;

/** Shows a camera in a `<video>`, until `close`. */
export function openCamera(
	video: HTMLVideoElement,
	facing: CameraType,
	{ onready, onerror, onscanned }: Listeners,
): OpenCamera {
	let stream: MediaStream | undefined;
	let isClosed = false;
	let isTorchOn = false;
	let round = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const start = async () => {
		try {
			const opened = await getStream({
				facingMode: facing === "front" ? "user" : "environment",
				width: { ideal: 1280 },
				height: { ideal: 720 },
			});
			if (isClosed) return stop(opened);
			stream = opened;
			video.srcObject = opened;
			await video.play();
			if (isClosed) return;
			if (isTorchOn) light();
			onready();
		} catch (error) {
			if (!isClosed) onerror(reason(error));
		}
	};
	const stop = (one: MediaStream) => {
		for (const track of one.getTracks()) track.stop();
	};
	/** Not every camera has a light, and only some browsers can turn it on. */
	const light = () => {
		const torch = { advanced: [{ torch: isTorchOn } as MediaTrackConstraintSet] };
		void stream
			?.getVideoTracks()[0]
			?.applyConstraints(torch)
			.catch(() => {});
	};

	const look = async (types: BarcodeType[], own: number) => {
		const sightings = new Sightings();
		const detector = await makeDetector(types);
		const next = async () => {
			if (own !== round) return;
			if (video.readyState >= video.HAVE_CURRENT_DATA && !video.paused) {
				const found = await read(detector, video, types);
				if (own !== round) return;
				const picture = { width: video.videoWidth, height: video.videoHeight };
				const view = { width: video.clientWidth, height: video.clientHeight };
				for (const code of found) {
					const cornerPoints = code.cornerPoints.map((point) =>
						place(point, picture, view, facing === "front"),
					);
					const bounds = around(cornerPoints);
					if (!isInside(bounds, view) || !sightings.isNew(code, performance.now())) continue;
					onscanned({ ...code, cornerPoints, bounds });
				}
			}
			timer = setTimeout(() => next().catch(fail), PAUSE);
		};
		await next();
	};
	const fail = (error: unknown) => {
		if (!isClosed) onerror(`The codes cannot be read: ${reason(error)}`);
	};

	void start();
	return {
		scan(types) {
			round++;
			clearTimeout(timer);
			if (types.length) look(types, round).catch(fail);
		},
		setTorch(on) {
			if (on === isTorchOn) return;
			isTorchOn = on;
			light();
		},
		close() {
			isClosed = true;
			round++;
			clearTimeout(timer);
			if (stream) stop(stream);
			video.srcObject = null;
		},
	};
}
