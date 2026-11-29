import type { PipeTransform, Type } from '@nestjs/common';
import type { JSONSchema } from 'ata-validator';

import type { AtaValidationOptions } from './options';

/** A pipe class or instance, as accepted by Nest's parameter decorators. */
export type PipeType = Type<PipeTransform> | PipeTransform;

/**
 * Signature shared by `Body`, `Query`, `Param` and `Headers`.
 * Without a schema it behaves like the Nest decorator.
 */
export interface AtaParamDecorator {
	/** Whole source; validated by the global pipe when typed with an `AtaDTO`. */
	(): ParameterDecorator;
	/** Whole source, validated against `schema`. */
	(schema: JSONSchema, options?: AtaValidationOptions): ParameterDecorator;
	/** A single field, optionally validated against `schema`. */
	(
		field: string,
		schema?: JSONSchema,
		options?: AtaValidationOptions,
	): ParameterDecorator;
	/** Nest pipes, as with Nest's own decorator: `@Body(new ValidationPipe())`. */
	(...pipes: PipeType[]): ParameterDecorator;
	/** A single field through Nest pipes: `@Query('id', ParseIntPipe)`. */
	(field: string, ...pipes: PipeType[]): ParameterDecorator;
}
