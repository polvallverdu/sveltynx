import { expect, test } from "bun:test";
import {
	available,
	Button,
	Checkbox,
	FilledTonalButton,
	OutlinedButton,
	Switch,
	TextButton,
} from "../src/web/material.js";

test("the website has no Material controls, and says what to use instead", () => {
	expect(available).toBe(false);
	for (const control of [Button, FilledTonalButton, OutlinedButton, TextButton, Switch, Checkbox]) {
		expect(() => (control as () => void)()).toThrow("sveltynx add");
	}
});
