import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

const repo = "https://github.com/polvallverdu/sveltynx";

// There is no `site` yet, because the site has no address. Every link is a path, so none is needed.
export default defineConfig({
	vite: { environments: { prerender: { resolve: { external: ["satteri"] } } } },
	integrations: [
		starlight({
			title: "Sveltynx",
			description: "Svelte on Lynx: one app for phones and the web.",
			favicon: "/favicon.svg",
			social: [{ icon: "github", label: "GitHub", href: repo }],
			editLink: { baseUrl: `${repo}/edit/main/website/` },
			customCss: ["./src/styles/custom.css"],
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
						"guides/native-modules",
						"guides/sign-in",
						"guides/camera",
						"guides/notifications",
						"guides/background-tasks",
						"guides/sqlite",
						"guides/languages",
						"guides/sound",
						"guides/web-audio",
						"guides/video",
						"guides/release",
						"guides/updates",
					],
				},
				{
					label: "Components",
					items: [
						"components/sveltynx-add",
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
