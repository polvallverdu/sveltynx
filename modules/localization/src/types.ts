/** The days as `firstWeekday` counts them. */
export enum Weekday {
	SUNDAY = 1,
	MONDAY = 2,
	TUESDAY = 3,
	WEDNESDAY = 4,
	THURSDAY = 5,
	FRIDAY = 6,
	SATURDAY = 7,
}

/** The calendars, by the names that `Intl` has for them. */
export enum CalendarIdentifier {
	BUDDHIST = "buddhist",
	CHINESE = "chinese",
	COPTIC = "coptic",
	DANGI = "dangi",
	ETHIOAA = "ethioaa",
	ETHIOPIC = "ethiopic",
	GREGORY = "gregory",
	// biome-ignore lint/suspicious/noDuplicateEnumValues: Expo has both names for it.
	GREGORIAN = "gregory",
	HEBREW = "hebrew",
	INDIAN = "indian",
	ISLAMIC = "islamic",
	ISLAMIC_CIVIL = "islamic-civil",
	ISLAMIC_RGSA = "islamic-rgsa",
	ISLAMIC_TBLA = "islamic-tbla",
	ISLAMIC_UMALQURA = "islamic-umalqura",
	ISO8601 = "iso8601",
	JAPANESE = "japanese",
	PERSIAN = "persian",
	ROC = "roc",
}

/** One of the languages that the user chose, and what is usual where it is spoken. */
export type Locale = {
	/** The language with its region, such as `en-US` or `es-419`. */
	languageTag: string;
	/** The language alone, such as `en`. */
	languageCode: string | null;
	/** The letters it is written in, such as `Hant`, if the tag says it. iOS always tells. */
	languageScriptCode: string | null;
	/** The region of the phone's settings on iOS, and the region of this language elsewhere. */
	regionCode: string | null;
	/** The region of this language, such as `CA` for `en-CA`. */
	languageRegionCode: string | null;
	/** The currency of `regionCode`, such as `EUR`. Null on the website. */
	currencyCode: string | null;
	/** Such as `€`. Null on the website. */
	currencySymbol: string | null;
	/** The currency of `languageRegionCode`. Null on the website. */
	languageCurrencyCode: string | null;
	languageCurrencySymbol: string | null;
	/** What is before the decimals, such as `,`. */
	decimalSeparator: string | null;
	/** What is between thousands, such as `.`. */
	digitGroupingSeparator: string | null;
	textDirection: "ltr" | "rtl";
	/** Null on the website, as a browser does not tell. */
	measurementSystem: "metric" | "us" | "uk" | null;
	/** Null if the region is not known. */
	temperatureUnit: "celsius" | "fahrenheit" | null;
};

export type Calendar = {
	calendar: CalendarIdentifier | null;
	/** Whether the phone shows 15:00 and not 3 PM. */
	uses24hourClock: boolean | null;
	firstWeekday: Weekday | null;
	/** Such as `Europe/Madrid`. */
	timeZone: string | null;
};
