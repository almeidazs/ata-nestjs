import {
	Body as NestBody,
	createParamDecorator,
	type ExecutionContext,
	Param as NestParam,
	Query as NestQuery,
} from '@nestjs/common';
import type { JSONSchema } from 'ata-validator';

import { ATA_INLINE, ATA_SCHEMA } from '../constants';
import { AtaPipe } from '../pipes/ata.pipe';
import type { AtaParamDecorator, PipeType } from '../types/decorators';
import type { AtaSource, AtaValidationOptions } from '../types/options';

type DtoClass = (abstract new (...args: never[]) => object) & {
	[ATA_SCHEMA]?: object;
};

const standIns = new WeakMap<DtoClass, DtoClass>();

/** A pipe class or instance, as Nest's decorators accept; a JSON Schema is neither a function nor has `transform`. */
const isPipe = (value: unknown) =>
	typeof value === 'function' ||
	(typeof value === 'object' &&
		value !== null &&
		typeof (value as { transform?: unknown }).transform === 'function');

/** The `AtaDTO` class a parameter is typed with, read from `emitDecoratorMetadata`. */
const dtoOf = (
	target: object,
	key: string | symbol | undefined,
	index: number,
) => {
	const type = key
		? (
				Reflect.getMetadata?.('design:paramtypes', target, key) as
					| unknown[]
					| undefined
			)?.[index]
		: undefined;

	return (type as DtoClass | undefined)?.[ATA_SCHEMA]
		? (type as DtoClass)
		: undefined;
};

/**
 * Swaps the parameter type for a subclass of the DTO that the global pipe skips, so a parameter with an inline schema
 * is validated once. The subclass keeps the name and the static schema, so anything else reading the type still sees
 * the DTO.
 */
const standIn = (
	target: object,
	key: string | symbol,
	index: number,
	dto: DtoClass,
) => {
	let type = standIns.get(dto);

	if (!type) {
		abstract class Inline extends (dto as abstract new () => object) {
			static readonly [ATA_INLINE] = true;
		}

		Object.defineProperty(Inline, 'name', { value: dto.name });
		standIns.set(dto, (type = Inline as unknown as DtoClass));
	}

	const types = [
		...(Reflect.getMetadata('design:paramtypes', target, key) as unknown[]),
	];

	types[index] = type;
	Reflect.defineMetadata('design:paramtypes', types, target, key);
};

const create =
	(
		source: AtaSource,
		nest: (
			field: string | undefined,
			...pipes: PipeType[]
		) => ParameterDecorator,
	): AtaParamDecorator =>
	(...args: unknown[]) => {
		const field = typeof args[0] === 'string' ? args[0] : undefined;
		const rest = field === undefined ? args : args.slice(1);

		// Nest pipes (`@Query('id', ParseIntPipe)`) go straight to Nest's decorator, as with Nest's own.
		if (rest.length > 0 && rest.every(isPipe)) {
			return nest(field, ...(rest as PipeType[]));
		}

		const schema = rest[0] as JSONSchema | undefined;
		const options = rest[1] as AtaValidationOptions | undefined;

		return (target, key, index) => {
			const dto = dtoOf(target, key, index);

			if (schema) {
				// Global pipes never see custom decorators like `Headers`.
				if (dto && key && source !== 'headers')
					standIn(target, key, index, dto);

				nest(field, AtaPipe(schema, options, source, field, dto))(
					target,
					key,
					index,
				);
			} else if (dto && source === 'headers') {
				// Global pipes skip custom decorators, so `Headers` validates an `AtaDTO` itself.
				nest(
					field,
					AtaPipe(dto[ATA_SCHEMA]!, undefined, source, field, dto),
				)(target, key, index);
			} else {
				nest(field)(target, key, index);
			}
		};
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
export const Headers = create('headers', (field, ...pipes) =>
	headers(field, ...pipes),
);

export {
	Body as AtaBody,
	Headers as AtaHeaders,
	Param as AtaParam,
	Query as AtaQuery,
};
