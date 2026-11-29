import {
	Validator,
	type StandaloneModule,
	type ValidationError,
	type ValidatorOptions,
} from 'ata-validator';

// The standalone collector visits keywords in this order. The runtime sorts its
// errors by declaration order instead, so only compatible schemas can stop early.
const order = new Map(
	[
		'type',
		'enum',
		'const',
		'required',
		'minimum',
		'maximum',
		'exclusiveMinimum',
		'exclusiveMaximum',
		'multipleOf',
		'minLength',
		'maxLength',
		'pattern',
		'format',
		'minItems',
		'maxItems',
		'uniqueItems',
		'minProperties',
		'maxProperties',
		'additionalProperties',
		'properties',
		'items',
	].map((key, index) => [key, index]),
);
const annotations = new Set([
	'title',
	'description',
	'default',
	'examples',
	'deprecated',
	'readOnly',
	'writeOnly',
	'$id',
	'$comment',
]);
const deferred = new Set(['required', 'additionalProperties']);

// Returns the number of distinct error sites, or undefined when declaration
// order cannot be preserved. Arrays can stop at an item only if every item's
// error has the same schema path; otherwise a later item's error can sort first.
const sites = (value: unknown): number | undefined => {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		return undefined;

	const schema = value as Record<string, unknown>;
	let previous = -1;
	let barrier = -1;
	let count = 0;

	for (const key of Object.keys(schema)) {
		if (annotations.has(key)) continue;
		if (key === 'additionalProperties' && schema[key] === true) continue;
		const rank = order.get(key);
		if (rank === undefined) return undefined;
		if (deferred.has(key)) {
			if (key === 'additionalProperties' && schema[key] !== false)
				return undefined;
			barrier = Math.max(barrier, rank);
			count++;
			continue;
		}
		if (rank < previous || rank < barrier) return undefined;
		previous = rank;

		if (key === 'properties') {
			if (
				!schema.properties ||
				typeof schema.properties !== 'object' ||
				Array.isArray(schema.properties)
			)
				return undefined;
			for (const [name, child] of Object.entries(schema.properties)) {
				if (['__proto__', 'constructor', 'prototype'].includes(name))
					return undefined;
				const childSites = sites(child);
				if (childSites === undefined) return undefined;
				count += childSites;
			}
		} else if (key === 'items') {
			const itemSites = sites(schema.items);
			if (itemSites === undefined || itemSites > 1) return undefined;
			count += itemSites;
		} else count++;
	}

	return count;
};

export type FirstErrorCollector = (
	value: unknown,
) => ValidationError[] | undefined;

// A shared schema can back several pipes. Weak keys keep the emitted collector
// with that schema without keeping otherwise unused schemas alive.
const collectors = new WeakMap<object, FirstErrorCollector>();

/**
 * An optional detailed first-error collector, called after the existing
 * Validator has rejected and preprocessed the input. Undefined asks the caller
 * to read that Validator's original errors instead.
 *
 * Uses only the public standalone API. References, composition, custom formats,
 * error overrides and schemas with incompatible error order keep the runtime
 * path. Emitting the collector is deferred until the first rejection.
 */
export const createFirstErrorCollector = (
	schema: object,
	options?: Pick<ValidatorOptions, 'formats' | 'schemas'>,
): FirstErrorCollector | undefined => {
	if (options?.formats || options?.schemas) return undefined;
	const cached = collectors.get(schema);
	if (cached) return cached;
	if (sites(schema) === undefined) return undefined;

	let initialized = false;
	let collect: StandaloneModule['errFn'] = null;

	const collector: FirstErrorCollector = (value) => {
		if (!initialized) {
			initialized = true;
			try {
				const output: { exports?: StandaloneModule[] } = {};
				new Function('module', Validator.bundle([schema]))(output);
				collect = output.exports?.[0]?.errFn ?? null;
			} catch {
				// An engine that cannot emit this schema keeps its original errors.
			}
		}
		if (!collect) return undefined;

		try {
			const result = collect(value, false);
			const first = result.errors[0] as
				| (ValidationError & { code?: string })
				| undefined;
			// These checks can run earlier in the collector than where they were
			// declared. If either fails it can hide a preceding property's error.
			if (!first || !first.code || deferred.has(first.keyword))
				return undefined;

			return [first];
		} catch {
			return undefined;
		}
	};
	collectors.set(schema, collector);
	return collector;
};
