import { alert } from "@sveltynx/dialogs";
import { device, openSettings } from "sveltynx/device";

interface Answer {
	granted: boolean;
	canAskAgain: boolean;
}

/**
 * Asks for a permission, and says what it is for if the user refuses. A phone does not ask again after
 * a while. Then there is a way to the settings, and the hiker goes on from here with what they chose.
 */
export async function mayUse(
	ask: () => Promise<Answer>,
	title: string,
	message: string,
): Promise<boolean> {
	const { granted, canAskAgain } = await ask();
	if (granted) return true;
	if (canAskAgain || device.platform === "web") {
		await alert(title, message);
		return false;
	}
	const choice = await alert(title, message, [
		{ text: "Not now", style: "cancel" },
		{ text: "Open settings" },
	]);
	return choice === 1 && (await openSettings()) && (await ask()).granted;
}
