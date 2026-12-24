// Adapted from Vue Lynx (Copyright 2026 Xuan Huang, Apache-2.0). See NOTICE.
import type { Rspack } from "@lynx-js/rspeedy";
import { LynxTemplatePlugin } from "@lynx-js/template-webpack-plugin";

const NAME = "sveltynx:main-thread";

interface Rule {
	type: string;
	prelude?: { value: string };
	rules?: Rule[];
}

/**
 * Whether a stylesheet has rules for some windows only, as `@media (min-width: 640px)`. Lynx reads
 * them only from a bundle of another form, which an app without them does not need.
 *
 * A `rem` in such a rule is 16 pixels in every browser, whatever the page says. Lynx takes the size of
 * the page's text, which is 14, so the rule gets pixels.
 */
export function readConditions(cssMap: Record<string, Rule[]>): boolean {
	let found = false;
	const read = (rules: Rule[]) => {
		for (const { type, prelude, rules: inside } of rules) {
			if (type !== "MediaRule" && type !== "SupportsRule") continue;
			found = true;
			if (type === "MediaRule" && prelude) {
				prelude.value = prelude.value.replace(
					/(\d*\.?\d+)r?em\b/g,
					(_, size: string) => `${Number(size) * 16}px`,
				);
			}
			if (inside) read(inside);
		}
	};
	for (const rules of Object.values(cssMap)) read(rules);
	return found;
}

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
		const { RuntimeGlobals, Compilation, RuntimeModule } = compiler.webpack;
		class HotLoad extends RuntimeModule {
			constructor() {
				super("sveltynx hot load");
			}
			override generate(): string {
				return `${RuntimeGlobals.require}.lynxHMRLoad = undefined;`;
			}
		}
		compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
			// Lynx's chunk loading starts only entries that have chunks to wait for.
			compilation.hooks.additionalTreeRuntimeRequirements.tap(NAME, (chunk, globals) => {
				if (chunk.getEntryOptions()?.layer !== this.layer) return;
				globals.add(RuntimeGlobals.startup);
				globals.add(RuntimeGlobals.require);
			});
			// A module gets its own `__webpack_require__` in a hot build, which passes on only the
			// properties that were there at the start. `sveltynx/hot` sets this one.
			compilation.hooks.runtimeRequirementInTree
				.for(RuntimeGlobals.hmrDownloadManifest)
				.tap(NAME, (chunk) => {
					if (chunk.getEntryOptions()?.layer === this.layer) {
						compilation.addRuntimeModule(chunk, new HotLoad());
					}
				});
			// `style="--color: red"` sets a variable, as on the web. The plugin has no option for it.
			LynxTemplatePlugin.getLynxTemplatePluginHooks(compilation as never).beforeEncode.tap(
				NAME,
				(args) => {
					const { config } = args.encodeData.sourceContent;
					Object.assign(config, { enableCSSInlineVariables: true });
					// In development always, as a style that is added later goes into the running app.
					const hasConditions = readConditions(args.encodeData.css.cssMap as never);
					if (hasConditions || compiler.options.mode === "development") {
						Object.assign(config, { enableCSSRule: true });
					}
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
