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

export const Body = create('body', (field, ...pipes) =>
	NestBody(field as string, ...pipes),
);
export const Query = create('query', (field, ...pipes) =>
	NestQuery(field as string, ...pipes),
);
export const Param = create('params', (field, ...pipes) =>
	NestParam(field as string, ...pipes),
);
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
