import fs from "node:fs";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import { sidebar } from "./src/sidebar.js";

const repo = "https://github.com/polvallverdu/sveltynx";

/** `astro dev` serves `public/demos/x/index.html` only by its whole name. A host serves it at `/demos/x/`. */
const demoIndexes = {
	name: "demo-indexes",
	configureServer(server) {
		server.middlewares.use((request, _response, next) => {
			const url = new URL(request.url ?? "/", "http://localhost");
			if (url.pathname.startsWith("/demos/") && url.pathname.endsWith("/")) {
				request.url = `${url.pathname}index.html${url.search}`;
			}
			next();
		});
	},
};

/** The build fails for a page without markdown, which AI agents read. See `src/markdown`. */
const everyPageHasMarkdown = {
	name: "every-page-has-markdown",
	hooks: {
		"astro:build:done"({ dir, pages }) {
			for (const { pathname } of pages) {
				const slug = pathname.replace(/^\/|\/$/g, "") || "index";
				if (slug === "404" || fs.existsSync(new URL(`${slug}.md`, dir))) continue;
				throw new Error(`/${slug}/ has no markdown: ${slug}.md is not there`);
			}
		},
	},
};

export default defineConfig({
	site: "https://sveltynx.polv.dev",
	vite: {
		plugins: [demoIndexes],
		environments: { prerender: { resolve: { external: ["satteri"] } } },
	},
	integrations: [
		starlight({
			title: "Sveltynx",
			description: "Svelte on Lynx: one app for phones and the web.",
			favicon: "/favicon.svg",
			logo: { src: "./src/assets/brand/mark.svg", alt: "" },
			social: [{ icon: "github", label: "GitHub", href: repo }],
			editLink: { baseUrl: `${repo}/edit/main/website/` },
			customCss: ["./src/styles/tokens.css", "./src/styles/custom.css"],
			// Code blocks take the tokens of tokens.css.
			expressiveCode: {
				themes: ["github-dark-default", "github-light-default"],
				useStarlightDarkModeSwitch: true,
				styleOverrides: {
					borderRadius: "var(--sx-radius-lg)",
					borderColor: "var(--sx-border)",
					codeBackground: "var(--sx-code-bg)",
					codeFontFamily: "var(--sx-font-mono)",
					uiFontFamily: "var(--sx-font-sans)",
					codeLineHeight: "1.65",
					frames: {
						editorTabBarBackground: "var(--sx-code-bar)",
						editorActiveTabBackground: "var(--sx-code-bg)",
						editorActiveTabIndicatorTopColor: "var(--sx-primary)",
						editorActiveTabIndicatorBottomColor: "transparent",
						editorTabBarBorderBottomColor: "var(--sx-border)",
						terminalTitlebarBackground: "var(--sx-code-bar)",
						terminalTitlebarBorderBottomColor: "var(--sx-border)",
						terminalBackground: "var(--sx-code-bg)",
						frameBoxShadowCssValue: "none",
					},
				},
			},
			routeMiddleware: "./src/route.ts",
			// The validator knows only the pages it makes, not the markdown of them.
			plugins: [starlightLinksValidator({ exclude: ["/llms.txt", "/llms-full.txt", "/**/*.md"] })],
			sidebar,
		}),
		everyPageHasMarkdown,
	],
});
