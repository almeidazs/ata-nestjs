import { Validator, type ValidationError } from 'ata-validator';
import { OPTIONAL } from 'ata-validator/t';

import { AtaValidationException } from '../errors/validation.exception';
import type { Runner, Schema } from '../types/compile';
import type { AtaError, AtaErrorMeta } from '../types/errors';
import type { AtaModuleOptions, AtaValidationOptions } from '../types/options';
import { assignOwn, type Copier, createCopier, createInstancer } from './copy';
import { resolveOptions } from './options';
import { closeAll, isStrippable, openAll } from './shape';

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

/**
 * Turns a validated object into an instance of the DTO class, when the strip copy did not already.
 * Request objects come with any prototype (`null` from Express's query parser, a bare one from Fastify's), so any
 * non-array object qualifies. Copying into `Object.create(proto)` is ~3.4x faster on Node than `Object.setPrototypeOf`,
 * which also deoptimizes the object.
 */
const instanceOf =
	(proto: object): Copier =>
	(value) =>
		typeof value === 'object' &&
		value !== null &&
		!Array.isArray(value) &&
		Object.getPrototypeOf(value) !== proto
			? assignOwn(Object.create(proto) as object, value)
			: value;

/**
 * Compiles a schema and its resolved options into the function a pipe calls per request.
 *
 * @param dto `AtaDTO` class the parameter is typed with; the result is an instance of it.
 */
export const compile = (
	schema: object,
	route: AtaValidationOptions | undefined,
	module: AtaModuleOptions | undefined,
	meta: AtaErrorMeta,
	dto?: { prototype: object },
): Runner => {
	const opts = resolveOptions(meta.type, module, route);
	const { field } = meta;
	const target = schema as Schema;
	const strip = opts.additional === 'strip';
	const copy = strip ? createCopier(target, dto?.prototype) : undefined;
	// 'strip' validates with every object open and copies the declared keys. Without a copier (a declared
	// `__proto__`, or nothing to strip) and for 'reject', every open object is closed; ata deletes what 'strip' drops.
	const own = copy
		? openAll(target)
		: opts.additional === 'allow'
			? target
			: closeAll(target);
	// A copied root object is created with the DTO prototype already.
	const copyMakesInstance = copy !== undefined && isStrippable(target);
	const instance =
		dto && !copyMakesInstance
			? (createInstancer(
					copy ? target : own,
					dto.prototype,
					// A root 'reject' closed cannot carry unknown keys; anything else may.
					copy !== undefined || own.additionalProperties !== false,
				) ?? instanceOf(dto.prototype))
			: undefined;
	const finish: Copier | undefined =
		copy && instance
			? (value) => instance(copy(value))
			: (instance ?? copy);
	const factory = module?.errors?.exceptionFactory;
	const format = module?.errors?.format;
	const problemType = module?.errors?.problemType;
	const hasDefaults = JSON.stringify([schema, module?.schemas]).includes(
		'"default"',
	);
	// Without anything that rewrites input, ata's boolean check answers valid input without allocating a result.
	const verdictOnly =
		opts.errors === 'none' &&
		!opts.coerce &&
		!strip &&
		!dto &&
		!hasDefaults;

	// `prefix` goes before every error path; `rootPath` replaces an empty one.
	const build = (
		root: Schema,
		prefix: string,
		rootPath: string,
		after: Copier | undefined,
	): Runner => {
		const validator = new Validator(root, {
			abortEarly: opts.errors === 'none',
			coerceTypes: opts.coerce,
			formats: module?.formats,
			// Only reaches closed objects the copier does not walk (inside anyOf, oneOf, $ref...).
			removeAdditional: strip,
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
				return new AtaValidationException(errors, format, problemType);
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

					if (result.valid)
						return after ? after(result.data) : result.data;

					throw fail(result.errors);
				};
	};

	if (!field) return build(own, '', '', finish);

	// ata coerces properties, not a scalar root, and applies `default` and `required` to properties:
	// those cases validate the field as `{ [field]: value }`.
	const wrapped = build(
		{
			properties: { [field]: own },
			required: (schema as { [OPTIONAL]?: true })[OPTIONAL]
				? []
				: [field],
			type: 'object',
		},
		'',
		`/${field}`,
		undefined,
	);
	// `{ [field]: undefined }` would count as present for defaults and missing for `required`.
	const viaWrapper: Runner = (value) => {
		const out = (
			wrapped(value === undefined ? {} : { [field]: value }) as Record_
		)[field];

		return finish ? finish(out) : out;
	};
	const scalarCoercion =
		opts.coerce && target.type !== 'string' && target.type !== 'object';

	if (scalarCoercion) return viaWrapper;

	const direct = build(own, `/${field}`, `/${field}`, finish);

	return (value) => (value === undefined ? viaWrapper(value) : direct(value));
};
