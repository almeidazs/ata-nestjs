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

/** Builds (once per schema + options) an injectable pipe class that validates with ata. */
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
