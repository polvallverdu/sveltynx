import {
	column,
	createLiveActivity,
	createWidget,
	each,
	progress,
	row,
	spacer,
	text,
	timer,
	when,
} from "@sveltynx/widgets";

export interface OrderProps {
	title: string;
	status: string;
	progress: number;
	done: boolean;
	/** When it arrives, in milliseconds. */
	eta: number;
	items: { name: string; count: number }[];
	/** Goes up with each update, so a check can see which one is drawn. */
	version: number;
}

/** The widget `Orders` of sveltynx.config.js. Its props are placeholders: see `when` and `each`. */
export const orders = createWidget<OrderProps>("Orders", (props, { family }) => {
	if (family === "accessoryInline") return text(`${props.title}: ${props.status}`);
	if (family === "accessoryCircular") return progress(props.progress);
	if (family === "accessoryRectangular") {
		return column({ align: "start" }, [
			text(props.title, { weight: "semibold" }),
			text(props.status),
		]);
	}
	return column(
		{
			padding: 14,
			spacing: 6,
			link: `sveltynx-modules://widgets?from=widget&version=${props.version}`,
		},
		[
			row({ spacing: 6 }, [
				text(props.title, { size: 16, weight: "semibold", lines: 1, grow: true }),
				text(`#${props.version}`, { size: 12, color: "secondary" }),
			]),
			text(props.status, { color: "secondary", lines: 1 }),
			family === "systemLarge" &&
				column({ spacing: 2 }, [
					each(props.items, (item) => text(`${item.count} × ${item.name}`, { size: 13 })),
				]),
			spacer(),
			when(
				props.done,
				text("Delivered", { color: "green", weight: "bold" }),
				column({ spacing: 4 }, [
					progress(props.progress, { color: "accent" }),
					family === "systemSmall"
						? null
						: row({ spacing: 4 }, [
								text("Arrives in", { size: 12, color: "secondary" }),
								timer(props.eta, { size: 12 }),
							]),
				]),
			),
		],
	);
});

export interface DeliveryProps {
	status: string;
	progress: number;
	eta: number;
}

/** A Live Activity: the lock screen and Dynamic Island on iOS, a Live Update on Android 16. */
export const delivery = createLiveActivity<DeliveryProps>("Delivery", (props) => ({
	banner: column({ padding: 16, spacing: 8 }, [
		row([text("Pizza", { weight: "bold", grow: true }), timer(props.eta, { color: "secondary" })]),
		text(props.status),
		progress(props.progress, { color: "orange" }),
	]),
	compactLeading: text("🍕"),
	compactTrailing: timer(props.eta, { size: 14 }),
	minimal: text("🍕"),
	expandedLeading: text("🍕", { size: 28 }),
	expandedCenter: text(props.status, { weight: "semibold" }),
	expandedTrailing: timer(props.eta),
	expandedBottom: progress(props.progress, { color: "orange" }),
	android: {
		title: props.status,
		text: "Your pizza",
		progress: props.progress,
		shortText: "Pizza",
		timer: props.eta,
	},
}));

/** A rest between two sets, which ends by itself on Android. */
export const rest = createLiveActivity<{ next: string; endsAt: number; dismissAt?: number }>(
	"Rest",
	(props) => ({
		banner: row({ padding: 16 }, [text(props.next, { grow: true }), timer(props.endsAt)]),
		android: { title: "Rest", text: props.next, timer: props.endsAt, dismissAt: props.dismissAt },
	}),
);
