// From SvelteKit (Copyright (c) 2020 Svelte contributors, MIT), so that the phone finds the same page
// for an address as the website. See NOTICE.

/**
 * Escapes characters that have special meaning in a regular expression.
 * @param {string} str
 * @returns {string} escaped string
 */
export function escape_for_regexp(str) {
	// TODO replace with `RegExp.escape(str)` when we require Node >= 24
	return str.replace(/[.*+?^${}()|[\]\\]/g, (match) => "\\" + match);
}

const param_pattern = /^(\[)?(\.\.\.)?([\w-]+)(?:=([\w-]+))?(\])?$/;

const root_group_pattern = /^\/\((?:[^)]+)\)$/;

const escape_sequence_pattern = /\[([ux])\+([^\]]+)\]/;

/**
 * Decodes the codepoints of an `[x+nn]` or `[u+nnnn]` escape sequence
 * @param {string} code the sequence without its `[x+`/`[u+` prefix or `]` suffix
 */
export function decode_escape_sequence(code) {
	return String.fromCodePoint(...code.split("-").map((codepoint) => parseInt(codepoint, 16)));
}

/**
 * Returns `true` if a part of a segment split by `parse_route_id` is static text rather than a
 * param. Even indices are the text between brackets, and escape sequences are static too
 * @param {string} content
 * @param {number} i
 */
function is_literal(content, i) {
	return i % 2 === 0 || content.startsWith("x+") || content.startsWith("u+");
}

/**
 * Encodes the characters that `decode_pathname` leaves untouched, so that a decoded
 * escape sequence still matches the pattern `parse_route_id` builds for it
 * @param {string} str
 */
export function encode_pathname_chars(str) {
	return str.replace(
		/[%/?#]/g,
		(char) => "%" + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"),
	);
}

/**
 * Creates the regex pattern, extracts parameter names, and generates types for a route
 * @param {string} id
 */
export function parse_route_id(id) {
	/** @type {any[]} */
	const params = [];

	const pattern =
		id === "/" || root_group_pattern.test(id)
			? /^\/$/
			: new RegExp(
					`^${get_route_segments(id)
						.map((segment) => {
							// special case — /[...rest]/ could contain zero segments
							const rest_match = /^\[\.\.\.([\w-]+)(?:=([\w-]+))?\]$/.exec(segment);
							if (rest_match) {
								params.push({
									name: rest_match[1],
									matcher: rest_match[2],
									optional: false,
									rest: true,
									chained: true,
								});
								return "(?:/([^]*))?";
							}
							// special case — /[[optional]]/ could contain zero segments
							const optional_match = /^\[\[([\w-]+)(?:=([\w-]+))?\]\]$/.exec(segment);
							if (optional_match) {
								params.push({
									name: optional_match[1],
									matcher: optional_match[2],
									optional: true,
									rest: false,
									chained: true,
								});
								return "(?:/([^/]+))?";
							}

							if (!segment) {
								return;
							}

							const parts = segment.split(/\[(.+?)\](?!\])/);

							const result = parts
								.map((content, i) => {
									if (i % 2) {
										if (content.startsWith("x+") || content.startsWith("u+")) {
											return escape(decode_escape_sequence(content.slice(2)));
										}

										// We know the match cannot be null because manifest generation checks
										// each route ID with `validate_route_id_params` first
										const match = /** @type {RegExpExecArray} */ (param_pattern.exec(content));

										const [, is_optional, is_rest, name, matcher] = match;
										// It's assumed that the following invalid route id cases are already checked
										// - unbalanced brackets
										// - optional param following rest param

										params.push({
											name,
											matcher,
											optional: !!is_optional,
											rest: !!is_rest,
											chained: is_rest ? i === 1 && parts[0] === "" : false,
										});
										if (is_rest) return "([^]*?)";
										if (is_optional) return "([^/]*)?";

										// if this param is followed by a static separator and then another param,
										// stop at the first occurrence of the separator. This is equivalent to
										// the lazy match, but means each param can only match in one way
										let j = i + 1;
										let separator = "";
										while (j < parts.length && is_literal(parts[j], j)) {
											const part = parts[j];
											separator +=
												j % 2 ? escape(decode_escape_sequence(part.slice(2))) : escape(part);
											j += 1;
										}

										if (separator && j < parts.length) {
											return `([^/](?:(?!${separator})[^/])*?)`;
										}

										return "([^/]+?)";
									}

									return escape(content);
								})
								.join("");

							return "/" + result;
						})
						.join("")}/?$`,
				);

	return { pattern, params };
}

/**
 * Returns `false` for `(group)` segments
 * @param {string} segment
 */
function affects_path(segment) {
	return segment !== "" && !/^\([^)]+\)$/.test(segment);
}

/**
 * Splits a route id into its segments, removing segments that
 * don't affect the path (i.e. groups). The root route is represented by `/`
 * and will be returned as `['']`.
 * @param {string} route
 * @returns {string[]}
 */
export function get_route_segments(route) {
	return route.slice(1).split("/").filter(affects_path);
}

/**
 * @param {any} matcher
 * @param {string} value
 * @returns {{ success: true, value: any } | { success: false }}
 */
function run_matcher(matcher, value) {
	const result = matcher["~standard"].validate(value);

	if (result instanceof Promise) {
		throw new Error(`Param matcher async`);
	}

	if (result.issues) {
		return { success: false };
	}

	const parsed = result.value;

	if (
		typeof parsed !== "string" &&
		typeof parsed !== "number" &&
		typeof parsed !== "boolean" &&
		typeof parsed !== "bigint"
	) {
		throw new Error(`Param matcher result invalid`);
	}

	return { success: true, value: parsed };
}

/**
 * @param {RegExpMatchArray} match
 * @param {any[]} params
 * @param {Record<string, any>} matchers
 */
export function exec(match, params, matchers) {
	/** @type {Record<string, any>} */
	const result = {};

	const values = match.slice(1);
	const values_needing_match = values.filter((value) => value !== undefined);

	let buffered = 0;

	for (let i = 0; i < params.length; i += 1) {
		const param = params[i];
		let value = values[i - buffered];

		// in the `[[a=b]]/.../[...rest]` case, if one or more optional parameters
		// weren't matched, roll the skipped values into the rest
		if (param.chained && param.rest && buffered) {
			value = values
				.slice(i - buffered, i + 1)
				.filter((s) => s)
				.join("/");

			buffered = 0;
		}

		// if `value` is undefined, it means this is an optional or rest parameter
		if (value === undefined) {
			if (param.rest) {
				// We need to allow the matcher to run so that it can decide if this optional rest param should be allowed to match
				value = "";
			} else {
				continue;
			}
		}

		const decoded = decodeURIComponent(value);

		if (param.matcher) {
			const outcome = run_matcher(matchers[param.matcher], decoded);

			if (!outcome.success) {
				// in the `/[[a=b]]/...` case, if the value didn't satisfy the matcher,
				// keep track of the number of skipped optional parameters and continue
				if (param.optional && param.chained) {
					buffered++;
					continue;
				}

				// otherwise, if the matcher returns `false`, the route did not match
				return;
			}

			result[param.name] = outcome.value;
		} else {
			result[param.name] = decoded;
		}

		// Now that the params match, reset the buffer if the next param isn't the [...rest]
		// and the next value is defined, otherwise the buffer will cause us to skip values
		const next_param = params[i + 1];
		const next_value = values[i + 1];
		if (next_param && !next_param.rest && next_param.optional && next_value && param.chained) {
			buffered = 0;
		}

		// There are no more params and no more values, but all non-empty values have been matched
		if (!next_param && !next_value && Object.keys(result).length === values_needing_match.length) {
			buffered = 0;
		}
	}

	if (buffered) return;
	return result;
}

/**
 * `decode_pathname` leaves these characters untouched, so routes have to match their encoded forms
 * @type {Record<string, string>}
 */
const encoded = {
	"%": "%25",
	"/": "%2[Ff]",
	"?": "%3[Ff]",
	"#": "%23",
};

/** @param {string} str */
function escape(str) {
	// the replacements in `encoded` are regex source themselves, so they must not be escaped again
	return str
		.normalize()
		.split(/([%/?#])/)
		.map((part, i) => (i % 2 ? encoded[part] : escape_for_regexp(part)))
		.join("");
}

const basic_param_pattern = /\[(\[)?(\.\.\.)?([\w-]+?)(?:=([\w-]+))?\]\]?/g;

export const segment_pattern = new RegExp(
	`${escape_sequence_pattern.source}|${basic_param_pattern.source}`,
	"g",
);

/**
 * Populate a route ID with params to resolve a pathname.
 * @example
 * ```js
 * resolveRoute(
 *   `/blog/[slug]/[...somethingElse]`,
 *   {
 *     slug: 'hello-world',
 *     somethingElse: 'something/else'
 *   }
 * ); // `/blog/hello-world/something/else`
 * ```
 * @param {string} id
 * @param {Record<string, any | undefined>} [params]
 * @returns {string}
 */
export function resolve_route(id, params) {
	// Only the route portion should undergo group removal, parameter replacement and escape decoding.
	const [route, suffix = ""] = id.split(/([?#].*)/s);

	const segments = get_route_segments(route);
	const has_trailing_slash = route.endsWith("/");

	const resolved =
		"/" +
		segments
			.map((segment) =>
				segment.replace(segment_pattern, (_, escape_type, escape_code, optional, rest, name) => {
					if (escape_type) return encode_pathname_chars(decode_escape_sequence(escape_code));

					if (!params) throw new Error(`Resolve params missing: ${JSON.stringify({ id })}`);

					const value = params[name];

					if (value === undefined || value === "") {
						if (optional) return "";
						if (rest && value !== undefined) return "";
						throw new Error(`Route param missing: ${JSON.stringify({ name, id })}`);
					}

					if (typeof value === "string") {
						if (value.startsWith("/") || value.endsWith("/")) {
							throw new Error(`Route param slash: ${JSON.stringify({ name, id })}`);
						}

						return value;
					}

					if (
						typeof value === "number" ||
						typeof value === "boolean" ||
						typeof value === "bigint"
					) {
						return String(value);
					}

					throw new Error(`Route param value invalid: ${JSON.stringify({ name, id })}`);
				}),
			)
			.filter(Boolean)
			.join("/");

	return resolved + (has_trailing_slash && resolved !== "/" ? "/" : "") + suffix;
}

const EMPTY = { type: "static", content: "", matched: false };

/** @param {any[]} routes */
export function sort_routes(routes) {
	/** @type {Map<string, Part[]>} */
	const segment_cache = new Map();

	/** @param {string} segment */
	function get_parts(segment) {
		if (!segment_cache.has(segment)) {
			segment_cache.set(segment, split(segment));
		}

		return segment_cache.get(segment);
	}

	/** @param {string} id */
	function split(id) {
		/** @type {Part[]} */
		const parts = [];

		let i = 0;
		while (i <= id.length) {
			const start = id.indexOf("[", i);
			if (start === -1) {
				parts.push({ type: "static", content: id.slice(i), matched: false });
				break;
			}

			parts.push({ type: "static", content: id.slice(i, start), matched: false });

			const type = id[start + 1] === "[" ? "optional" : id[start + 1] === "." ? "rest" : "required";
			const delimiter = type === "optional" ? "]]" : "]";
			const end = id.indexOf(delimiter, start);

			if (end === -1) {
				throw new Error(`Invalid route ID ${id}`);
			}

			const content = id.slice(start, (i = end + delimiter.length));

			parts.push({
				type,
				content,
				matched: content.includes("="),
			});
		}

		return parts;
	}

	return routes.sort((route_a, route_b) => {
		const segments_a = split_route_id(route_a.id).map(get_parts);
		const segments_b = split_route_id(route_b.id).map(get_parts);

		for (let i = 0; i < Math.max(segments_a.length, segments_b.length); i += 1) {
			const segment_a = segments_a[i] ?? [EMPTY];
			const segment_b = segments_b[i] ?? [EMPTY];

			for (let j = 0; j < Math.max(segment_a.length, segment_b.length); j += 1) {
				const a = segment_a[j];
				const b = segment_b[j];

				// first part of each segment is always static
				// (though it may be the empty string), then
				// it alternates between dynamic and static
				// (i.e. [foo][bar] is disallowed)
				const dynamic = j % 2 === 1;

				if (dynamic) {
					if (!a) return -1;
					if (!b) return +1;

					// get the next static chunk, so we can handle [...rest] edge cases
					const next_a = segment_a[j + 1].content || segments_a[i + 1]?.[0].content;
					const next_b = segment_b[j + 1].content || segments_b[i + 1]?.[0].content;

					// `[...rest]/x` outranks `[...rest]`
					if (a.type === "rest" && b.type === "rest") {
						if (next_a && next_b) continue;
						if (next_a) return -1;
						if (next_b) return +1;
					}

					// `[...rest]/x` outranks `[required]` or `[required]/[required]`
					// but not `[required]/x`
					if (a.type === "rest") {
						return next_a && !next_b ? -1 : +1;
					}

					if (b.type === "rest") {
						return next_b && !next_a ? +1 : -1;
					}

					// part with matcher outranks one without
					if (a.matched !== b.matched) {
						return a.matched ? -1 : +1;
					}

					if (a.type !== b.type) {
						// `[...rest]` has already been accounted for, so here
						// we're comparing between `[required]` and `[[optional]]`
						if (a.type === "required") return -1;
						if (b.type === "required") return +1;
					}
				} else if (a.content !== b.content) {
					// shallower path outranks deeper path
					if (a === EMPTY) return -1;
					if (b === EMPTY) return +1;

					return sort_static(a.content, b.content);
				}
			}
		}

		return route_a.id < route_b.id ? +1 : -1;
	});
}

/** @param {string} id */
function split_route_id(id) {
	return get_route_segments(
		id
			// remove all [[optional]] parts unless they're at the very end
			// or it ends with a route group
			.replace(/\[\[[^\]]+\]\](?!(?:\/\([^/]+\))*$)/g, ""),
	).filter(Boolean);
}

/**
 * Sort two strings lexicographically, except `foobar` outranks `foo`
 * @param {string} a
 * @param {string} b
 */
function sort_static(a, b) {
	if (a === b) return 0;

	for (let i = 0; true; i += 1) {
		const char_a = a[i];
		const char_b = b[i];

		if (char_a !== char_b) {
			if (char_a === undefined) return +1;
			if (char_b === undefined) return -1;
			return char_a < char_b ? -1 : +1;
		}
	}
}
