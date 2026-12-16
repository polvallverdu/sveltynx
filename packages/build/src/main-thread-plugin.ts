// Adapted from Vue Lynx (Copyright 2026 Xuan Huang, Apache-2.0). See NOTICE.
import type { Rspack } from "@lynx-js/rspeedy";
import { LynxTemplatePlugin } from "@lynx-js/template-webpack-plugin";

const NAME = "sveltynx:main-thread";

/**
 * Makes the main thread's entries run, and marks their files for the template plugin, which puts
 * marked files in the part of the bundle the engine compiles to bytecode.
 */
export class MainThreadPlugin {
	constructor(
		private readonly layer: string,
		private readonly files: readonly string[],
	) {}

	apply(compiler: Rspack.Compiler): void {
		const { RuntimeGlobals, Compilation } = compiler.webpack;
		compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
			// Lynx's chunk loading starts only entries that have chunks to wait for.
			compilation.hooks.additionalTreeRuntimeRequirements.tap(NAME, (chunk, globals) => {
				if (chunk.getEntryOptions()?.layer !== this.layer) return;
				globals.add(RuntimeGlobals.startup);
				globals.add(RuntimeGlobals.require);
			});
			// `style="--color: red"` sets a variable, as on the web. The plugin has no option for it.
			LynxTemplatePlugin.getLynxTemplatePluginHooks(compilation as never).beforeEncode.tap(
				NAME,
				(args) => {
					Object.assign(args.encodeData.sourceContent.config, { enableCSSInlineVariables: true });
					// Without this an error has a place in the bytecode instead of a line.
					if (compiler.options.mode === "development") {
						Object.assign(args.encodeData.compilerOptions, { debugInfoOutside: false });
					}
					return args;
				},
			);
			compilation.hooks.processAssets.tap(
				{ name: NAME, stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
				() => {
					for (const file of this.files) {
						const asset = compilation.getAsset(file);
						if (!asset) continue;
						compilation.updateAsset(file, asset.source, {
							...asset.info,
							"lynx:main-thread": true,
						});
					}
				},
			);
		});
	}
}
