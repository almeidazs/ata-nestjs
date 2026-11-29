import type { Schema } from '../types/compile';

const isNode = (value: unknown): value is Schema =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** An object node whose unknown keys `additional` governs: it declares `properties` and nothing about other keys. */
export const isOpenObject = (node: Schema) =>
	isNode(node.properties) &&
	node.additionalProperties === undefined &&
	node.patternProperties === undefined;

/** An object node 'strip' copies: open, or closed with `additionalProperties: false`. */
export const isStrippable = (node: Schema) =>
	isNode(node.properties) &&
	node.patternProperties === undefined &&
	(node.additionalProperties === undefined ||
		node.additionalProperties === false);

/**
 * Rewrites every object node the copier or the validator must treat differently, keeping symbol keys
 * (`t.optional`, `t.refine`) and sharing untouched subtrees. Walks `properties`, `items`, `prefixItems` and
 * `additionalItems` and schema-valued `additionalProperties`; `anyOf`, `oneOf`, `allOf`, `not`, `if` and `$ref` targets keep their own rules,
 * because which branch applies is only known per value.
 */
const WALKED = [
	'items',
	'prefixItems',
	'additionalItems',
	'additionalProperties',
] as const;

const rewrite = (
	node: unknown,
	visit: (node: Schema) => Schema | undefined,
): unknown => {
	if (Array.isArray(node)) {
		let changed = false;
		const next = node.map((item) => {
			const out = rewrite(item, visit);

			if (out !== item) changed = true;

			return out;
		});

		return changed ? next : node;
	}

	if (!isNode(node)) return node;

	let out: Schema | undefined = visit(node);
	const set = (key: string, value: unknown) => {
		if (value === (out ?? node)[key]) return;

		out ??= { ...node };
		out[key] = value;
	};

	if (isNode(node.properties)) {
		const properties = node.properties;
		let next: Schema | undefined;

		for (const key of Object.keys(properties)) {
			const value = rewrite(properties[key], visit);

			if (value !== properties[key]) {
				next ??= { ...properties };
				next[key] = value;
			}
		}

		if (next) set('properties', next);
	}

	// Read from the visited node: `visit` may have removed a key (`additionalProperties: false` under 'strip').
	// The same keys the copier walks (copy.ts): record values only without `patternProperties`, whose keys split
	// between patterns and `additionalProperties` per value.
	for (const key of WALKED) {
		const value = (out ?? node)[key];

		if (
			typeof value === 'object' &&
			value !== null &&
			(key !== 'additionalProperties' ||
				node.patternProperties === undefined)
		) {
			set(key, rewrite(value, visit));
		}
	}

	return out ?? node;
};

/** 'reject': every open object node gets `additionalProperties: false`. */
export const closeAll = (schema: Schema) =>
	rewrite(schema, (node) =>
		isOpenObject(node)
			? { ...node, additionalProperties: false }
			: undefined,
	) as Schema;

/**
 * 'strip': the validator sees closed nodes as open (the copier drops the extra keys afterwards), so unknown keys
 * never fail validation and ata never has to `delete` them.
 */
export const openAll = (schema: Schema) =>
	rewrite(schema, (node) => {
		if (!isStrippable(node) || node.additionalProperties === undefined) {
			return undefined;
		}

		const { additionalProperties: _closed, ...open } = node;

		return open;
	}) as Schema;

/** Keywords whose subtrees keep their own rules: neither the copier nor `additional` reaches inside them. */
const OPAQUE = [
	'$ref',
	'anyOf',
	'oneOf',
	'allOf',
	'not',
	'if',
	'patternProperties',
];

/**
 * Paths (`/address`, `/tags/*`) of the subtrees `additional: 'strip'` does not reach, walking the same keywords the
 * copier does: properties, array and tuple items, record values.
 */
export const unstrippedPaths = (schema: unknown, path = ''): string[] => {
	if (!isNode(schema)) return [];

	if (OPAQUE.some((keyword) => schema[keyword] !== undefined))
		return [path || '/'];

	const paths: string[] = [];

	if (isNode(schema.properties)) {
		for (const [key, value] of Object.entries(schema.properties)) {
			paths.push(...unstrippedPaths(value, `${path}/${key}`));
		}
	}

	for (const key of ['items', 'prefixItems', 'additionalItems']) {
		const value = schema[key];
		const items = Array.isArray(value) ? value : [value];

		for (const item of items)
			paths.push(...unstrippedPaths(item, `${path}/*`));
	}

	if (isNode(schema.additionalProperties)) {
		paths.push(
			...unstrippedPaths(schema.additionalProperties, `${path}/*`),
		);
	}

	return [...new Set(paths)];
};
