import type { APIRoute, GetStaticPaths } from "astro";
import { readDocs } from "../markdown/docs.js";

export const getStaticPaths: GetStaticPaths = () =>
	readDocs(process.cwd()).map(({ slug, markdown }) => ({ params: { slug }, props: { markdown } }));

export const GET: APIRoute = ({ props }) => new Response(props.markdown);
