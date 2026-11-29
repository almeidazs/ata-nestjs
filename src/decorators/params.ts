import {
	Body as NestBody,
	createParamDecorator,
	type ExecutionContext,
	Param as NestParam,
	Query as NestQuery,
} from '@nestjs/common';
import type { JSONSchema } from 'ata-validator';

import { ATA_SCHEMA } from '../constants';
import { AtaPipe } from '../pipes/ata.pipe';
import type { AtaParamDecorator, PipeType } from '../types/decorators';
import type { AtaSource, AtaValidationOptions } from '../types/options';

const create =
	(
		source: AtaSource,
		nest: (
			field: string | undefined,
			...pipes: PipeType[]
		) => ParameterDecorator,
	): AtaParamDecorator =>
	(
		first?: string | JSONSchema,
		second?: JSONSchema | AtaValidationOptions,
		third?: AtaValidationOptions,
	) => {
		if (first === undefined) return nest(undefined);

		if (typeof first !== 'string') {
			return nest(
				undefined,
				AtaPipe(first, second as AtaValidationOptions, source),
			);
		}

		return second
			? nest(first, AtaPipe(second, third, source, first))
			: nest(first);
	};

const headers = createParamDecorator(
	(field: string | undefined, context: ExecutionContext) => {
		const all = context.switchToHttp().getRequest().headers;

		return field ? all[field.toLowerCase()] : all;
	},
);

/**
 * Request body, validated against a schema.
 *
 * @example
 * ```ts
 * @Post()
 * create(@Body(CreateUser) body: Infer<typeof CreateUser>) {}
 *
 * @Post()
 * rename(@Body('name', t.string({ minLength: 1 })) name: string) {}
 * ```
 */
export const Body = create('body', (field, ...pipes) =>
	NestBody(field as string, ...pipes),
);
/**
 * Query string, validated against a schema. Coerces values and wraps single values into arrays by default.
 *
 * @example
 * ```ts
 * @Get()
 * list(@Query(ListQuery, { additional: 'strip' }) query: Infer<typeof ListQuery>) {}
 *
 * @Get()
 * page(@Query('page', t.integer({ minimum: 1 })) page: number) {}
 * ```
 */
export const Query = create('query', (field, ...pipes) =>
	NestQuery(field as string, ...pipes),
);

/**
 * Route parameters, validated against a schema. Coerces values by default.
 *
 * @example
 * ```ts
 * @Get(':id')
 * find(@Param('id', t.string({ format: 'uuid' })) id: string) {}
 * ```
 */
export const Param = create('params', (field, ...pipes) =>
	NestParam(field as string, ...pipes),
);
/**
 * Request headers, validated against a schema. Unlike Nest's `@Headers()`, it runs pipes.
 * Header names are lowercase. A parameter typed with an `AtaDTO` class is validated without the global pipe.
 *
 * @example
 * ```ts
 * @Get()
 * list(@Headers('x-page-size', t.integer({ maximum: 100 })) size: number) {}
 * ```
 */
// Global pipes skip custom decorators, so `Headers` reads an `AtaDTO` parameter type itself.
export const Headers = create(
	'headers',
	(field, ...pipes): ParameterDecorator =>
		(target, key, index) => {
			const type = key
				? Reflect.getMetadata?.('design:paramtypes', target, key)?.[
						index
					]
				: undefined;
			
			const schema = pipes.length ? undefined : type?.[ATA_SCHEMA];

			headers(
				field,
				...(schema
					? [AtaPipe(schema, undefined, 'headers', field)]
					: pipes),
			)(target, key, index);
		},
);

export {
	Body as AtaBody,
	Headers as AtaHeaders,
	Param as AtaParam,
	Query as AtaQuery,
};
