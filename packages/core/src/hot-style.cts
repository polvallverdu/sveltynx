/**
 * Takes the place of Lynx's CSS hot update, which runs on the background thread. On the main thread
 * `hot.ts` puts the new styles in.
 */
export = (): (() => void) => () => {};
