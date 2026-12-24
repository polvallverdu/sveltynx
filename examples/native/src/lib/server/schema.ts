/** The interface that Zod, Valibot and others share: https://standardschema.dev */
interface Schema<Data> {
	readonly "~standard": {
		readonly version: 1;
		readonly vendor: string;
		readonly validate: (
			value: unknown,
		) => { value: Data; issues?: undefined } | { issues: { message: string; path: string[] }[] };
		readonly types?: { readonly input: Data; readonly output: Data };
	};
}
type Fields<Data> = {
	[Name in keyof Data]?: (value: Data[Name] | undefined) => string | undefined;
};

/** A small schema, so that the example needs no library. A real app has Zod or Valibot here. */
export const object = <Input extends Record<string, unknown>>(
	fields: Fields<Input>,
): Schema<Input> => ({
	"~standard": {
		version: 1,
		vendor: "example",
		validate(value) {
			const data = (value ?? {}) as Input;
			const issues = Object.entries(fields).flatMap(([name, check]) => {
				const message = check?.(data[name] as never);
				return message ? [{ message, path: [name] }] : [];
			});
			return issues.length ? { issues } : { value: data };
		},
	},
});
