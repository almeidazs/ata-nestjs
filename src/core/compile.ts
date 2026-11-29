import { Validator, type ValidationError } from 'ata-validator';
import { OPTIONAL } from 'ata-validator/t';

import { AtaValidationException } from '../errors/validation.exception';
import type { Runner, Schema } from '../types/compile';
import type { AtaError, AtaErrorMeta } from '../types/errors';
import type { AtaModuleOptions, AtaValidationOptions } from '../types/options';
import { resolveOptions } from './options';
import { createPicker } from './pick';

type Record_ = Record<string, unknown>;

const isArraySchema = (schema: unknown) => {
	const type = (schema as Schema | undefined)?.type;

	return type === 'array' || (Array.isArray(type) && type.includes('array'));
};

// One closure per key: a fixed key is several ns faster per call than a loop over keys.
const arrayWrapper = (keys: string[]) => {
	const wraps = keys.map((key) => (record: Record_) => {
		const item = record[key];

		if (item !== undefined && !Array.isArray(item)) record[key] = [item];
	});

	if (wraps.length <= 1) return wraps[0];

	return (record: Record_) => {
		for (let i = 0; i < wraps.length; i++) wraps[i]!(record);
	};
};

export const compile = (
	schema: object,
	route: AtaValidationOptions | undefined,
	module: AtaModuleOptions | undefined,
	meta: AtaErrorMeta,
): Runner => {
	const opts = resolveOptions(meta.type, module, route);
	const { field } = meta;
	const target = schema as Schema;
	// `additional` applies only when the schema has properties and does not decide on unknown keys itself.
	const closable =
		opts.additional !== 'allow' &&
		target.properties !== undefined &&
		target.additionalProperties === undefined &&
		target.patternProperties === undefined;
	const closed = closable
		? { ...target, additionalProperties: false }
		: target;
	// 'strip' validates the open schema and copies the declared keys; 'reject' validates the closed one.
	const pick =
		closable && opts.additional === 'strip'
			? createPicker(target)
			: undefined;
	const own = pick ? target : closed;
	const factory = module?.errors?.exceptionFactory;
	const hasDefaults = JSON.stringify([schema, module?.schemas]).includes(
		'"default"',
	);
	// Without anything that rewrites input, ata's boolean check answers valid input without allocating a result.
	const verdictOnly =
		opts.errors === 'none' &&
		!opts.coerce &&
		opts.additional !== 'strip' &&
		!hasDefaults;

	// `prefix` goes before every error path; `rootPath` replaces an empty one.
	const build = (
		root: Schema,
		prefix: string,
		rootPath = prefix,
		picker?: typeof pick,
	): Runner => {
		const validator = new Validator(root, {
			abortEarly: opts.errors === 'none',
			coerceTypes: opts.coerce,
			formats: module?.formats,
			removeAdditional: opts.additional === 'strip',
			schemas: module?.schemas,
		});
		const properties = root.properties as Record_ | undefined;
		const wrap =
			opts.arrayFromSingle && properties
				? arrayWrapper(
						Object.keys(properties).filter((key) =>
							isArraySchema(properties[key]),
						),
					)
				: undefined;

		const fail = (raw: ValidationError[]) => {
			const list = opts.errors === 'first' ? raw.slice(0, 1) : raw;
			const errors: AtaError[] =
				opts.errors === 'none'
					? []
					: list.map((error) => {
							const rich = error as ValidationError & {
								code?: string;
								path?: string;
							};

							return {
								code: rich.code ?? '',
								keyword: error.keyword,
								message: error.message,
								path:
									prefix +
										(rich.path ?? error.instancePath) ||
									rootPath,
							};
						});

			if (factory) return factory(errors, meta);

			// A stack trace says nothing about bad client input and is ~75% of the cost of a 400 on Node.
			const limit = Error.stackTraceLimit;

			Error.stackTraceLimit = 0;

			try {
				return new AtaValidationException(errors);
			} finally {
				Error.stackTraceLimit = limit;
			}
		};

		// `wrap` stays inside the same function as the validator call: an extra closure layer costs ~7 ns.
		return verdictOnly
			? (value) => {
					if (
						wrap !== undefined &&
						typeof value === 'object' &&
						value
					) {
						wrap(value as Record_);
					}

					if (validator.isValidObject(value)) return value;

					throw fail([]);
				}
			: (value) => {
					if (
						wrap !== undefined &&
						typeof value === 'object' &&
						value
					) {
						wrap(value as Record_);
					}

					const result = validator.validate(value);

					if (result.valid) {
						return picker
							? picker(result.data as Record_)
							: result.data;
					}

					throw fail(result.errors);
				};
	};

	if (!field) return build(own, '', '', pick);

	// ata coerces properties, not a scalar root, and applies `default` and `required` to properties:
	// those cases validate the field as `{ [field]: value }`.
	const wrapped = build(
		{
			properties: { [field]: closed },
			required: (schema as { [OPTIONAL]?: true })[OPTIONAL]
				? []
				: [field],
			type: 'object',
		},
		'',
		`/${field}`,
	);
	// `{ [field]: undefined }` would count as present for defaults and missing for `required`.
	const viaWrapper: Runner = (value) =>
		(wrapped(value === undefined ? {} : { [field]: value }) as Record_)[
			field
		];
	const scalarCoercion =
		opts.coerce && target.type !== 'string' && target.type !== 'object';

	if (scalarCoercion) return viaWrapper;

	const direct = build(own, `/${field}`, `/${field}`, pick);

	return (value) => (value === undefined ? viaWrapper(value) : direct(value));
};
