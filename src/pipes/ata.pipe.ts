import {
	Inject,
	Injectable,
	Optional,
	type PipeTransform,
	type Type,
} from '@nestjs/common';

import { ATA_OPTIONS } from '../constants';
import { compile } from '../core/compile';
import type { Runner } from '../types/compile';
import type {
	AtaModuleOptions,
	AtaSource,
	AtaValidationOptions,
} from '../types/options';

const cache = new WeakMap<object, Map<string, Type<PipeTransform>>>();

/**
 * Creates an injectable pipe class that validates against `schema`. The decorators call it for you;
 * use it directly to combine with other pipes or with Nest's own decorators.
 *
 * The class is cached per schema and options, and the validator is compiled once, when Nest instantiates the pipe.
 *
 * @param schema JSON Schema built with `t` or `defineSchema`.
 * @param options Overrides the module and library defaults for this pipe.
 * @param source Which defaults apply. Defaults to `'body'`.
 * @param field Validates a single field: errors point at `/field` and coercion applies to the value.
 *
 * @example
 * ```ts
 * @Query('page', AtaPipe(t.integer(), undefined, 'query', 'page')) page: number
 * ```
 */
export const AtaPipe = (
	schema: object,
	options?: AtaValidationOptions,
	source: AtaSource = 'body',
	field?: string,
): Type<PipeTransform> => {
	const key = JSON.stringify([options, source, field]);
	let bySchema = cache.get(schema);

	if (!bySchema) cache.set(schema, (bySchema = new Map()));

	const cached = bySchema.get(key);

	if (cached) return cached;

	@Injectable()
	class Pipe implements PipeTransform {
		private readonly run: Runner;

		constructor(
			@Optional() @Inject(ATA_OPTIONS) module?: AtaModuleOptions,
		) {
			this.run = compile(schema, options, module, {
				field,
				type: source,
			});
		}

		transform(value: unknown) {
			return this.run(value);
		}
	}

	bySchema.set(key, Pipe);

	return Pipe;
};
