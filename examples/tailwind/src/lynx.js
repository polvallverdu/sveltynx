// The app's entry until Sveltynx reads `src/routes` itself.
import { createApp } from "sveltynx";
import Page from "./routes/+page.svelte";

createApp(Page);
