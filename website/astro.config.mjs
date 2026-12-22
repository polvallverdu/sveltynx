import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

const repo = "https://github.com/polvallverdu/sveltynx";

// There is no `site` yet, because the site has no address. Every link is a path, so none is needed.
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

export default defineConfig({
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
			plugins: [starlightLinksValidator()],
			sidebar: [
				{
					label: "Start",
					items: ["start/introduction", "start/create-an-app", "start/your-first-screen"],
				},
				{
					label: "Guides",
					items: [
						"guides/elements-and-events",
						"guides/styling",
						"guides/theming",
						"guides/screens-and-navigation",
						"guides/scrolling-and-lists",
						"guides/forms",
						"guides/dialogs",
						"guides/data-and-your-server",
						"guides/pictures-and-icons",
						"guides/home-screen",
						"guides/screen-readers",
						"guides/languages",
					],
				},
				{
					label: "Native modules",
					items: [
						{ label: "All of them, and your own", slug: "guides/native-modules" },
						"guides/sign-in",
						"guides/camera",
						"guides/video",
						"guides/sound",
						"guides/web-audio",
						"guides/maps",
						"guides/web-view",
						"guides/notifications",
						"guides/background-tasks",
						"guides/sqlite",
						"guides/purchases",
						"guides/widgets",
					],
				},
				{
					label: "Ship",
					items: [
						"guides/development-app",
						"guides/hot-reload",
						"guides/release",
						"guides/updates",
						{ label: "Desktop (pre-alpha)", slug: "guides/desktop" },
					],
				},
				{
					label: "Components",
					items: [
						"components/sveltynx-add",
						{ label: "Theme editor", link: "/theme/" },
						{
							label: "Copied into your app",
							items: [
								"components/accordion",
								"components/alert",
								"components/avatar",
								"components/badge",
								"components/button",
								"components/card",
								"components/checkbox",
								"components/date-picker",
								"components/dialog",
								"components/drawer",
								"components/empty",
								"components/glass",
								"components/header",
								"components/input",
								"components/menu",
								"components/progress",
								"components/radio-group",
								"components/search",
								"components/segments",
								"components/select",
								"components/separator",
								"components/sheet",
								"components/skeleton",
								"components/spinner",
								"components/stepper",
								"components/switch",
								"components/tabs",
								"components/textarea",
								"components/toaster",
								"components/toggle",
							],
						},
						{
							label: "From @sveltynx/kit",
							items: [
								"components/list",
								"components/icon",
								"components/shape",
								"components/slider",
								"components/back-handler",
								"components/swift-ui",
								"components/universal",
								"components/jetpack-compose",
							],
						},
					],
				},
				{
					label: "Reference",
					items: [
						"reference/commands",
						"reference/config",
						"reference/elements",
						"reference/device",
						"reference/standard-apis",
						"reference/what-is-missing",
					],
				},
			],
		}),
	],
});
