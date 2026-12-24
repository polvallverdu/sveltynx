import { NativeError } from "sveltynx/module";
import { around, isInside, nameCode, place, Sightings } from "./codes.js";
import { sizeWithin } from "./size.js";
import type {
	BarcodeScanningResult,
	BarcodeType,
	CameraCapturedPicture,
	CameraPictureOptions,
	CameraRecordingOptions,
	CameraType,
	Point,
} from "./types.js";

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
	/** From 0 to 1, where the browser can zoom. */
	setZoom(zoom: number): void;
	takePicture(options: CameraPictureOptions): Promise<CameraCapturedPicture>;
	record(options: CameraRecordingOptions, withSound: boolean): Promise<{ uri: string }>;
	stopRecording(): void;
	focus(point: Point): Promise<boolean>;
	close(): void;
}

/** The track's own range, which only some browsers tell. */
interface Range {
	min: number;
	max: number;
}
type Capabilities = MediaTrackCapabilities & {
	zoom?: Range;
	pointsOfInterest?: unknown;
	focusMode?: string[];
};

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
	let zoom = 0;
	let recorder: MediaRecorder | undefined;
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
			if (zoom) magnify();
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

	const track = () => stream?.getVideoTracks()[0];
	const magnify = () => {
		const range = (track()?.getCapabilities?.() as Capabilities | undefined)?.zoom;
		if (!range) return;
		const wanted = range.min + (range.max - range.min) * Math.min(Math.max(zoom, 0), 1);
		void track()
			?.applyConstraints({ advanced: [{ zoom: wanted } as MediaTrackConstraintSet] })
			.catch(() => {});
	};
	const notReady = () => new NativeError("ERR_CAMERA_NOT_READY", "The camera is not running");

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
		setZoom(next) {
			if (next === zoom) return;
			zoom = next;
			magnify();
		},
		async takePicture({ quality = 1, maxSize, base64 = false, mirror = false }) {
			if (!stream || video.readyState < video.HAVE_CURRENT_DATA) throw notReady();
			const canvas = document.createElement("canvas");
			const { width, height } = sizeWithin(video.videoWidth, video.videoHeight, maxSize);
			canvas.width = width;
			canvas.height = height;
			const context = canvas.getContext("2d");
			if (!context) throw new NativeError("ERR_PICTURE", "The browser cannot draw the photo");
			if (facing === "front" && mirror) {
				context.translate(canvas.width, 0);
				context.scale(-1, 1);
			}
			context.drawImage(video, 0, 0, width, height);
			const uri = canvas.toDataURL("image/jpeg", quality);
			return {
				uri,
				width: canvas.width,
				height: canvas.height,
				format: "jpg",
				...(base64 ? { base64: uri.slice(uri.indexOf(",") + 1) } : {}),
			};
		},
		async record({ maxDuration, maxFileSize }, withSound) {
			if (!stream) throw notReady();
			if (recorder) throw new NativeError("ERR_RECORDING", "The camera records already");
			const sound = withSound
				? await navigator.mediaDevices.getUserMedia({ audio: true })
				: undefined;
			const tracks = [...stream.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])];
			// Safari records MP4, the others WebM.
			const type = ["video/mp4", "video/webm"].find((one) => MediaRecorder.isTypeSupported(one));
			const own = new MediaRecorder(new MediaStream(tracks), type ? { mimeType: type } : {});
			recorder = own;
			const parts: Blob[] = [];
			let size = 0;
			return new Promise((resolve, reject) => {
				const limit = maxDuration ? setTimeout(() => own.stop(), maxDuration * 1000) : undefined;
				own.ondataavailable = ({ data }) => {
					parts.push(data);
					size += data.size;
					if (maxFileSize && size >= maxFileSize && own.state === "recording") own.stop();
				};
				own.onstop = () => {
					clearTimeout(limit);
					recorder = undefined;
					for (const one of sound?.getTracks() ?? []) one.stop();
					const film = new Blob(parts, { type: own.mimeType });
					if (!film.size) reject(new NativeError("ERR_RECORDING", "Nothing was recorded"));
					else resolve({ uri: URL.createObjectURL(film) });
				};
				own.start(250);
			});
		},
		stopRecording() {
			if (recorder?.state === "recording") recorder.stop();
		},
		async focus(point) {
			const capabilities = track()?.getCapabilities?.() as Capabilities | undefined;
			if (!capabilities?.pointsOfInterest) return false;
			const x = point.x / video.clientWidth;
			const y = point.y / video.clientHeight;
			const where = { pointsOfInterest: [{ x: facing === "front" ? 1 - x : x, y }] };
			return (
				track()
					?.applyConstraints({
						advanced: [{ ...where, focusMode: "single-shot" } as MediaTrackConstraintSet],
					})
					.then(
						() => true,
						() => false,
					) ?? false
			);
		},
		close() {
			isClosed = true;
			if (recorder?.state === "recording") recorder.stop();
			round++;
			clearTimeout(timer);
			if (stream) stop(stream);
			video.srcObject = null;
		},
	};
}
