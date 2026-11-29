import type { PipeTransform, Type } from '@nestjs/common';
import type { JSONSchema } from 'ata-validator';

import type { AtaValidationOptions } from './options';

export type PipeType = Type<PipeTransform>;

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
}
