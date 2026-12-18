import type { MapViewProps, SetCameraPositionConfig } from "../types.js";

/** What the web's `<MapView>` asks of MapLibre GL JS or of Google's Maps JavaScript API. */
export interface WebMap {
	update(props: MapViewProps, dark: boolean): void;
	setCamera(config: SetCameraPositionConfig): Promise<void>;
	selectMarker(id: string | undefined, options: { zoom?: number; moveCamera?: boolean }): void;
	destroy(): void;
}

export interface WebMapConfig {
	provider: "maplibre" | "google";
	googleMapsApiKey?: string | undefined;
}

declare const __SVELTYNX_MAPS__: WebMapConfig | undefined;

/** What `sveltynx.config.js` chose for the website. The kit's Vite plugin puts it here. */
export const webConfig = (): WebMapConfig =>
	typeof __SVELTYNX_MAPS__ === "undefined" ? { provider: "maplibre" } : __SVELTYNX_MAPS__;

/** Gives the page its own objects back, at most every 100 ms while the map moves, and when it stops. */
export function throttle(send: () => void, milliseconds = 100) {
	let last = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	return {
		moving() {
			const now = Date.now();
			if (now - last >= milliseconds) {
				last = now;
				send();
			} else {
				timer ??= setTimeout(
					() => {
						timer = undefined;
						last = Date.now();
						send();
					},
					milliseconds - (now - last),
				);
			}
		},
		stopped() {
			clearTimeout(timer);
			timer = undefined;
			last = Date.now();
			send();
		},
	};
}
