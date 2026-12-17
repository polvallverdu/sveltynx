// Sveltynx's stand-in for react-native-audio-api's module. Sveltynx has no bundled assets by number,
// so a source is an address or a file path.
export function audioAPIModule() {
	return {
		resolveAssetUri: (_asset: number): string | undefined => undefined,
		isAndroidReleaseAssetName: (_name: string) => false,
		native: {
			isFfmpegEnabled: () => false,
			readAndroidReleaseAssetBytesAsBase64: async (_name: string): Promise<string> => {
				throw new Error("Sveltynx has no bundled assets by name");
			},
		},
	};
}
