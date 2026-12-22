/** What both engines lack of JavaScript itself. It runs before the app's code on each thread. */
import { addBuiltins } from "./globals/builtins.js";
import { calmTimers } from "./globals/timers.js";

addBuiltins();
calmTimers();
