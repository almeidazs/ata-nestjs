import { Validator, type ValidationError } from 'ata-validator';
import { OPTIONAL } from 'ata-validator/t';

import { AtaValidationException } from '../errors/validation.exception';
import type { Runner, Schema } from '../types/compile';
import type { AtaError, AtaErrorMeta } from '../types/errors';
import type { AtaModuleOptions, AtaValidationOptions } from '../types/options';
import { resolveOptions } from './options';

const isArraySchema = (schema: unknown) => {
	const type = (schema as Schema | undefined)?.type;

	return type === 'array' || (Array.isArray(type) && type.includes('array'));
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
	const close =
		opts.additional !== 'allow' &&
		target.properties !== undefined &&
		target.additionalProperties === undefined &&
		target.patternProperties === undefined;
	const closed = close ? { ...target, additionalProperties: false } : target;
	// ata coerces properties, not a scalar root: validate a single field as `{ [field]: value }`.
	const root: Schema = field
		? {
				properties: { [field]: closed },
				required: (schema as { [OPTIONAL]?: true })[OPTIONAL]
					? []
					: [field],
				type: 'object',
			}
		: closed;
	const properties = root.properties as Record<string, unknown> | undefined;

	const validator = new Validator(root, {
		abortEarly: opts.errors === 'none',
		coerceTypes: opts.coerce,
		formats: module?.formats,
		removeAdditional: opts.additional === 'strip',
		schemas: module?.schemas,
	});

	const arrayKeys =
		opts.arrayFromSingle && properties
			? Object.keys(properties).filter((key) =>
					isArraySchema(properties[key]),
				)
			: [];

	const factory = module?.errors?.exceptionFactory;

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
							// The field wrapper is internal: its root errors belong to the field.
							path:
								(rich.path ?? error.instancePath) ||
								(field ? `/${field}` : ''),
						};
					});

		return factory
			? factory(errors, meta)
			: new AtaValidationException(errors);
	};

	const fast =
		opts.errors === 'none' &&
		!opts.coerce &&
		opts.additional !== 'strip' &&
		!JSON.stringify(root).includes('"default"');

	const check = (value: unknown) => {
		if (arrayKeys.length && value && typeof value === 'object') {
			const record = value as Record<string, unknown>;

			for (const key of arrayKeys) {
				if (record[key] !== undefined && !Array.isArray(record[key])) {
					record[key] = [record[key]];
				}
			}
		}

		if (fast) {
			if (validator.isValidObject(value)) return value;

			throw fail([]);
		}

		const result = validator.validate(value);

		if (result.valid) return result.data;

		throw fail(result.errors);
	};

	return field
		? // `{ [field]: undefined }` would count as present for defaults and missing for `required`.
			(value) =>
				(
					check(
						value === undefined ? {} : { [field]: value },
					) as Schema
				)[field]
		: check;
};
