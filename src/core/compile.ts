import { Validator, type ValidationError } from 'ata-validator';
import { OPTIONAL } from 'ata-validator/t';

import { AtaValidationException } from '../errors/validation.exception';
import type { Runner, Schema } from '../types/compile';
import type { AtaError, AtaErrorMeta } from '../types/errors';
import type { AtaModuleOptions, AtaValidationOptions } from '../types/options';
import {
	assertConstructible,
	assignOwn,
	type Copier,
	createCopier,
	type DtoClass,
} from './copy';
import { createFirstErrorCollector } from './first-error';
import { resolveOptions } from './options';
import { closeAll, openAll } from './shape';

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
 * The instance for a DTO parameter when the generated copy cannot build it (a declared `__proto__` key, or code that
 * the copier does not walk): `new Dto()` with the validated values copied in.
 */
const instanceOf =
	(dto: DtoClass): Copier =>
	(value) =>
		typeof value === 'object' &&
		value !== null &&
		!Array.isArray(value) &&
		!(value instanceof dto)
			? assignOwn(new (dto as new () => object)(), value)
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
	dto?: DtoClass,
): Runner => {
	const opts = resolveOptions(meta.type, module, route);
	const { field } = meta;
	const target = schema as Schema;
	const strip = opts.additional === 'strip';
	if (dto) assertConstructible(dto);

	// 'reject' closes every open object before validating, so closed objects carry no unknown keys to keep.
	const closed = opts.additional === 'reject' ? closeAll(target) : target;
	// 'strip' copies the declared keys of every object; 'allow' and 'reject' keep every key and only rebuild the paths
	// that lead to a DTO class.
	const copy = createCopier(strip ? target : closed, {
		mode: strip ? 'strip' : 'keep',
		rootClass: dto,
	});
	// 'strip' validates with every object open (the copy drops unknown keys afterwards). Without a copy (a declared
	// `__proto__`), every open object is closed instead and ata deletes what 'strip' drops.
	const own = strip ? (copy ? openAll(target) : closeAll(target)) : closed;
	const finish: Copier | undefined =
		copy ?? (dto ? instanceOf(dto) : undefined);
	const factory = module?.errors?.exceptionFactory;
	const format = module?.errors?.format;
	const problemType = module?.errors?.problemType;
	const formats = module?.formats;
	const schemas = module?.schemas;
	// Without anything that rewrites input, ata's boolean check answers valid input without allocating a result.
	const verdictOnly =
		opts.errors === 'none' &&
		!opts.coerce &&
		!strip &&
		!dto &&
		!JSON.stringify([schema, schemas]).includes('"default"');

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
			formats,
			// Only reaches closed objects the copier does not walk (inside anyOf, oneOf, $ref...).
			removeAdditional: strip,
			schemas,
		});
		const firstError =
			opts.errors === 'first'
				? createFirstErrorCollector(root, {
						formats,
						schemas,
					})
				: undefined;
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
			const list =
				opts.errors === 'first' && raw.length > 1 ? [raw[0]!] : raw;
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

					throw fail(firstError?.(value) ?? result.errors);
				};
	};

	if (!field) return build(own, '', '', finish);

	// ata coerces properties, not a scalar root, and applies `default` and `required` to properties:
	// those cases validate the field as `{ [field]: value }`.
	const fieldSchema = {
		properties: { [field]: own },
		required: (schema as { [OPTIONAL]?: true })[OPTIONAL] ? [] : [field],
		type: 'object',
	};
	const wrapField = () => build(fieldSchema, '', `/${field}`, undefined);
	const scalarCoercion =
		opts.coerce && target.type !== 'string' && target.type !== 'object';
	// A present, directly validated field never needs the wrapper's validator. Keep the common scalar-coercion
	// path eager; the missing-field path builds it once, only if a request actually needs it.
	let wrapped = scalarCoercion ? wrapField() : undefined;
	// `{ [field]: undefined }` would count as present for defaults and missing for `required`.
	const viaWrapper: Runner = (value) => {
		wrapped ??= wrapField();
		const out = (
			wrapped(value === undefined ? {} : { [field]: value }) as Record_
		)[field];

		return finish ? finish(out) : out;
	};

	if (scalarCoercion) return viaWrapper;

	const direct = build(own, `/${field}`, `/${field}`, finish);

	return (value) => (value === undefined ? viaWrapper(value) : direct(value));
};
