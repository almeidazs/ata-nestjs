import {
	Inject,
	Injectable,
	Optional,
	type PipeTransform,
	type Type,
} from '@nestjs/common';

import { ATA_OPTIONS, ATA_PIPE } from '../constants';
import { compile } from '../core/compile';
import type { DtoClass } from '../core/copy';
import type { Runner } from '../types/compile';
import type {
	AtaModuleOptions,
	AtaSource,
	AtaValidationOptions,
} from '../types/options';

const cache = new WeakMap<object, Map<string, Type<PipeTransform>>>();
const dtoIds = new WeakMap<object, number>();
let nextDtoId = 0;

const dtoId = (dto: object | undefined) => {
	if (!dto) return undefined;

	let id = dtoIds.get(dto);

	if (id === undefined) dtoIds.set(dto, (id = nextDtoId++));

	return id;
};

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
 * @param dto `AtaDTO` class the parameter is typed with: the result is an instance of it.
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
	dto?: DtoClass,
): Type<PipeTransform> => {
	const key = JSON.stringify([options, source, field, dtoId(dto)]);
	let bySchema = cache.get(schema);

	if (!bySchema) cache.set(schema, (bySchema = new Map()));

	const cached = bySchema.get(key);

	if (cached) return cached;

	@Injectable()
	class Pipe implements PipeTransform {
		/** What the bootstrap report reads from the route's metadata. */
		static readonly [ATA_PIPE] = { field, schema, source };

		private readonly run: Runner;

		constructor(
			@Optional() @Inject(ATA_OPTIONS) module?: AtaModuleOptions,
		) {
			this.run = compile(
				schema,
				options,
				module,
				{ field, type: source },
				dto,
			);
		}

		transform(value: unknown) {
			return this.run(value);
		}
	}

	bySchema.set(key, Pipe);

	return Pipe;
};
