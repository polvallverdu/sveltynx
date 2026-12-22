import type { APIRoute } from "astro";
import { full, readDocs } from "../markdown/docs.js";

export const GET: APIRoute = () => new Response(full(readDocs(process.cwd())));
