import {
	eyeAspect,
	eyeRect,
	invert,
	limitLook,
	lookMatrix,
	modeOf,
	multiply,
	perspective,
	rotationOnly,
} from "./math.js";
import type { Projection, Stereo } from "./types.js";

/** A film's element, or a picture's address. */
export type Source = { video: HTMLVideoElement } | { image: string };

/** The most pixels on a side that a picture is kept at: an 8K one is drawn at half size. */
export const MAX_SIDE = 4096;

const VERTEX = `
attribute vec2 position;
varying vec2 screen;
void main() {
	screen = position;
	gl_Position = vec4(position, 0.0, 1.0);
}`;

/**
 * Casts a ray for each pixel, so 180°, 360° and flat are one shader. Mode 0 is a flat picture shown
 * whole, 3 is a flat screen in space for WebXR. Kept like the one of Android, in `LookAround.kt`.
 */
const FRAGMENT = `
precision highp float;
uniform sampler2D picture;
uniform mat4 unproject;
uniform int mode;
uniform vec4 eye;
uniform vec2 flatScale;
uniform vec2 screenSize;
varying vec2 screen;
const float PI = 3.14159265;
void main() {
	vec2 uv;
	if (mode == 0) {
		uv = screen * flatScale * 0.5 + 0.5;
		uv.y = 1.0 - uv.y;
	} else {
		vec4 far = unproject * vec4(screen, 1.0, 1.0);
		vec3 ray = normalize(far.xyz / far.w);
		if (mode == 3) {
			if (ray.z >= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
			vec2 p = ray.xy * (-3.5 / ray.z);
			uv = vec2(p.x / screenSize.x + 0.5, 0.5 - p.y / screenSize.y);
		} else {
			float lon = atan(ray.x, -ray.z);
			float lat = asin(clamp(ray.y, -1.0, 1.0));
			uv = vec2(0.5 + lon / (mode == 1 ? PI : 2.0 * PI), 0.5 - lat / PI);
		}
	}
	if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
		gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
		return;
	}
	gl_FragColor = texture2D(picture, uv * eye.xy + eye.zw);
}`;

/** Whether the browser can show WebXR's immersive VR. */
export async function hasImmersiveVR(): Promise<boolean> {
	const xr = (globalThis.navigator as Navigator & { xr?: XRSystemLike })?.xr;
	if (!xr) return false;
	try {
		return await xr.isSessionSupported("immersive-vr");
	} catch {
		return false;
	}
}

interface XRSystemLike {
	isSessionSupported(mode: string): Promise<boolean>;
	requestSession(mode: string, options?: object): Promise<XRSessionLike>;
}
interface XRSessionLike extends EventTarget {
	renderState: {
		baseLayer?: {
			framebuffer: WebGLFramebuffer | null;
			getViewport(view: unknown): XRViewportLike;
		};
	};
	updateRenderState(state: object): void;
	requestReferenceSpace(type: string): Promise<unknown>;
	requestAnimationFrame(callback: (time: number, frame: XRFrameLike) => void): number;
	end(): Promise<void>;
}
interface XRFrameLike {
	getViewerPose(space: unknown): { views: XRViewLike[] } | null;
}
interface XRViewLike {
	eye: "left" | "right" | "none";
	projectionMatrix: Float32Array;
	transform: { inverse: { matrix: Float32Array } };
}
interface XRViewportLike {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * Over the whole page: the picture in WebXR where the browser has it, else a canvas that the user
 * looks around in by dragging, and zooms with the wheel or by pinching. A button and Escape close it.
 */
export class Viewer {
	readonly root: HTMLDivElement;
	#canvas: HTMLCanvasElement;
	#gl: WebGLRenderingContext;
	#program: WebGLProgram;
	#texture: WebGLTexture;
	#source: Source;
	#picture: TexImageSource | undefined;
	#projection: Projection;
	#stereo: Stereo;
	#yaw = 0;
	#pitch = 0;
	#fov = (75 * Math.PI) / 180;
	#frame = 0;
	#session: XRSessionLike | undefined;
	#closed = false;
	#cleanup: (() => void)[] = [];

	constructor(
		source: Source,
		projection: Projection,
		stereo: Stereo,
		private readonly onClose: () => void,
		private readonly onError: (message: string) => void,
	) {
		this.#source = source;
		this.#projection = projection;
		this.#stereo = stereo;
		const root = document.createElement("div");
		root.className = "sveltynx-xr";
		root.setAttribute("role", "dialog");
		root.setAttribute("aria-label", "Immersive view");
		Object.assign(root.style, {
			position: "fixed",
			inset: "0",
			zIndex: "2147483000",
			background: "#000",
			touchAction: "none",
		});
		const canvas = document.createElement("canvas");
		Object.assign(canvas.style, {
			width: "100%",
			height: "100%",
			display: "block",
			cursor: "grab",
		});
		canvas.setAttribute("aria-label", "Drag to look around");
		root.append(canvas);
		const close = this.#button("", "Close", { top: "16px", right: "16px" });
		// A drawn cross, as not every font has one.
		close.innerHTML =
			'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
		close.style.display = "flex";
		close.style.alignItems = "center";
		close.style.justifyContent = "center";
		close.addEventListener("click", () => this.#userClosed());
		root.append(close);
		this.root = root;
		this.#canvas = canvas;
		const gl = canvas.getContext("webgl", { xrCompatible: true } as WebGLContextAttributes);
		if (!gl) throw new Error("This browser has no WebGL");
		this.#gl = gl;
		this.#program = link(gl);
		this.#texture = gl.createTexture() as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D, this.#texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
		this.#listen();
	}

	#button(text: string, label: string, place: Partial<CSSStyleDeclaration>): HTMLButtonElement {
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = text;
		button.setAttribute("aria-label", label);
		Object.assign(button.style, {
			position: "absolute",
			minWidth: "48px",
			height: "48px",
			padding: "0 12px",
			borderRadius: "24px",
			border: "0",
			background: "rgba(0,0,0,0.6)",
			color: "#fff",
			font: "600 18px system-ui, sans-serif",
			cursor: "pointer",
			...place,
		});
		return button;
	}

	/** Shows it, and goes into WebXR if `vr` is true. */
	async open(vr: boolean): Promise<void> {
		document.body.append(this.root);
		await this.#load();
		if (this.#closed) return;
		this.#draw();
		if (vr) {
			const enter = this.#button("VR", "View in VR", { bottom: "16px", right: "16px" });
			enter.addEventListener("click", () => this.#enterVR());
			this.root.append(enter);
			// Right after the user's tap the browser lets it start by itself; else the button does.
			await this.#enterVR().catch(() => {});
		}
	}

	update(projection: Projection, stereo: Stereo): void {
		this.#projection = projection;
		this.#stereo = stereo;
		[this.#yaw, this.#pitch] = limitLook(projection, this.#yaw, this.#pitch);
		this.#draw();
	}

	async #load(): Promise<void> {
		const source = this.#source;
		if ("video" in source) {
			this.#picture = source.video;
			const tick = () => {
				if (this.#closed) return;
				if (!this.#session) this.#draw();
				this.#frame = requestAnimationFrame(tick);
			};
			this.#frame = requestAnimationFrame(tick);
			return;
		}
		const image = new Image();
		image.crossOrigin = "anonymous";
		image.decoding = "async";
		image.src = source.image;
		try {
			await image.decode();
		} catch {
			throw new Error(`${source.image} could not be read`);
		}
		const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
		this.#picture =
			scale < 1 && typeof createImageBitmap === "function"
				? await createImageBitmap(image, {
						resizeWidth: Math.round(image.naturalWidth * scale),
						resizeHeight: Math.round(image.naturalHeight * scale),
						resizeQuality: "high",
					})
				: image;
		this.#upload();
	}

	#size(): [number, number] {
		const picture = this.#picture;
		if (!picture) return [0, 0];
		if (picture instanceof HTMLVideoElement) return [picture.videoWidth, picture.videoHeight];
		if (picture instanceof HTMLImageElement) return [picture.naturalWidth, picture.naturalHeight];
		return [(picture as ImageBitmap).width, (picture as ImageBitmap).height];
	}

	#upload(): boolean {
		const gl = this.#gl;
		const picture = this.#picture;
		if (!picture) return false;
		if (picture instanceof HTMLVideoElement && picture.readyState < 2) return false;
		gl.bindTexture(gl.TEXTURE_2D, this.#texture);
		try {
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
		} catch (error) {
			// A film of another site without CORS cannot be read by WebGL.
			this.#fail(error instanceof Error ? error.message : String(error));
			return false;
		}
		return true;
	}

	#uniforms(
		unproject: Float32Array,
		eye: "left" | "right" | "none",
		mode: number,
		aspect: number,
	): void {
		const gl = this.#gl;
		const program = this.#program;
		const [width, height] = this.#size();
		const content = eyeAspect(width, height, this.#stereo);
		const flat = content > aspect ? [1, content / aspect] : [aspect / content, 1];
		gl.useProgram(program);
		gl.uniform1i(gl.getUniformLocation(program, "picture"), 0);
		gl.uniformMatrix4fv(gl.getUniformLocation(program, "unproject"), false, unproject);
		gl.uniform1i(gl.getUniformLocation(program, "mode"), mode);
		gl.uniform4fv(gl.getUniformLocation(program, "eye"), eyeRect(this.#stereo, eye));
		gl.uniform2f(gl.getUniformLocation(program, "flatScale"), flat[0] ?? 1, flat[1] ?? 1);
		gl.uniform2f(gl.getUniformLocation(program, "screenSize"), 3, 3 / content);
		const position = gl.getAttribLocation(program, "position");
		gl.enableVertexAttribArray(position);
		gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
	}

	#draw(): void {
		if (this.#closed || this.#session) return;
		const gl = this.#gl;
		const canvas = this.#canvas;
		const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
		const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
		const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
		if (canvas.width !== width || canvas.height !== height) {
			canvas.width = width;
			canvas.height = height;
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, width, height);
		gl.clearColor(0, 0, 0, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		if ("video" in this.#source && !this.#upload()) return;
		const aspect = width / height;
		// The field of view is across the shorter side, so that a phone held upright is not zoomed in.
		const fovY = aspect >= 1 ? this.#fov : 2 * Math.atan(Math.tan(this.#fov / 2) / aspect);
		const unproject = invert(
			multiply(perspective(fovY, aspect), lookMatrix(this.#yaw, this.#pitch)),
		);
		this.#uniforms(unproject, "none", modeOf(this.#projection), aspect);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}

	async #enterVR(): Promise<void> {
		if (this.#session || this.#closed) return;
		const xr = (navigator as Navigator & { xr?: XRSystemLike }).xr;
		if (!xr) return;
		const session = await xr.requestSession("immersive-vr");
		if (this.#closed) {
			await session.end();
			return;
		}
		this.#session = session;
		const gl = this.#gl;
		const XRLayer = (
			globalThis as unknown as { XRWebGLLayer: new (s: unknown, g: unknown) => unknown }
		).XRWebGLLayer;
		session.updateRenderState({ baseLayer: new XRLayer(session, gl) });
		const space = await session.requestReferenceSpace("local");
		// The headset's own way out, such as its menu button, ends the session: the view closes too.
		session.addEventListener("end", () => {
			this.#session = undefined;
			if (!this.#closed) this.#userClosed();
		});
		const frame = (_time: number, xrFrame: XRFrameLike) => {
			if (this.#session !== session) return;
			session.requestAnimationFrame(frame);
			const pose = xrFrame.getViewerPose(space);
			const layer = session.renderState.baseLayer;
			if (!pose || !layer) return;
			gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
			gl.clearColor(0, 0, 0, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if ("video" in this.#source && !this.#upload()) return;
			const mode = this.#projection === "flat" ? 3 : modeOf(this.#projection);
			for (const view of pose.views) {
				const viewport = layer.getViewport(view);
				gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height);
				const unproject = invert(
					multiply(view.projectionMatrix, rotationOnly(view.transform.inverse.matrix)),
				);
				this.#uniforms(unproject, view.eye, mode, viewport.width / viewport.height);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			}
		};
		session.requestAnimationFrame(frame);
	}

	#listen(): void {
		const canvas = this.#canvas;
		const pointers = new Map<number, { x: number; y: number }>();
		let spread = 0;
		const distance = () => {
			const [a, b] = [...pointers.values()];
			return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
		};
		const down = (event: PointerEvent) => {
			canvas.setPointerCapture(event.pointerId);
			pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
			spread = distance();
			canvas.style.cursor = "grabbing";
		};
		const move = (event: PointerEvent) => {
			const last = pointers.get(event.pointerId);
			if (!last) return;
			if (pointers.size === 1) {
				// The picture follows the pointer.
				const perPixel = this.#fov / Math.min(canvas.clientWidth, canvas.clientHeight);
				[this.#yaw, this.#pitch] = limitLook(
					this.#projection,
					this.#yaw + (event.clientX - last.x) * perPixel,
					this.#pitch + (event.clientY - last.y) * perPixel,
				);
			}
			pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
			if (pointers.size === 2) {
				const now = distance();
				if (spread && now) this.#zoom(spread / now);
				spread = now;
			}
			this.#draw();
		};
		const up = (event: PointerEvent) => {
			pointers.delete(event.pointerId);
			spread = distance();
			if (!pointers.size) canvas.style.cursor = "grab";
		};
		const wheel = (event: WheelEvent) => {
			event.preventDefault();
			this.#zoom(Math.exp(event.deltaY / 500));
			this.#draw();
		};
		const key = (event: KeyboardEvent) => {
			if (event.key === "Escape") this.#userClosed();
			const step = 0.1;
			const turns: Record<string, [number, number]> = {
				ArrowLeft: [step, 0],
				ArrowRight: [-step, 0],
				ArrowUp: [0, step],
				ArrowDown: [0, -step],
			};
			const turn = turns[event.key];
			if (!turn) return;
			event.preventDefault();
			[this.#yaw, this.#pitch] = limitLook(
				this.#projection,
				this.#yaw + turn[0],
				this.#pitch + turn[1],
			);
			this.#draw();
		};
		const resize = () => this.#draw();
		canvas.addEventListener("pointerdown", down);
		canvas.addEventListener("pointermove", move);
		canvas.addEventListener("pointerup", up);
		canvas.addEventListener("pointercancel", up);
		canvas.addEventListener("wheel", wheel, { passive: false });
		document.addEventListener("keydown", key);
		globalThis.addEventListener("resize", resize);
		this.#cleanup.push(() => {
			document.removeEventListener("keydown", key);
			globalThis.removeEventListener("resize", resize);
		});
	}

	#zoom(factor: number): void {
		this.#fov = Math.min((110 * Math.PI) / 180, Math.max((30 * Math.PI) / 180, this.#fov * factor));
	}

	#userClosed(): void {
		if (this.#closed) return;
		this.close();
		this.onClose();
	}

	#fail(message: string): void {
		if (this.#closed) return;
		this.close();
		this.onError(message);
	}

	/** From the page. */
	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		cancelAnimationFrame(this.#frame);
		for (const clean of this.#cleanup) clean();
		this.#session?.end().catch(() => {});
		this.#session = undefined;
		if (this.#picture && "close" in this.#picture && typeof this.#picture.close === "function") {
			(this.#picture as ImageBitmap).close();
		}
		this.#gl.getExtension("WEBGL_lose_context")?.loseContext();
		this.root.remove();
	}
}

function link(gl: WebGLRenderingContext): WebGLProgram {
	const shader = (type: number, source: string) => {
		const made = gl.createShader(type) as WebGLShader;
		gl.shaderSource(made, source);
		gl.compileShader(made);
		if (!gl.getShaderParameter(made, gl.COMPILE_STATUS))
			throw new Error(gl.getShaderInfoLog(made) ?? "");
		return made;
	};
	const program = gl.createProgram() as WebGLProgram;
	gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
	gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
	gl.linkProgram(program);
	return program;
}
