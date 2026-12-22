import type { APIRoute } from "astro";
import { index, readDocs, SITE } from "../markdown/docs.js";

const NOTE = `Every page is also markdown, at its address plus \`.md\`. All of them in one file: ${SITE}/llms-full.txt. In an app, \`node_modules/@sveltynx/cli/docs/README.md\` has the same pages for the version that is installed: prefer those.`;

export const GET: APIRoute = () =>
	new Response(index(readDocs(process.cwd()), (slug) => `${SITE}/${slug}.md`, NOTE));
