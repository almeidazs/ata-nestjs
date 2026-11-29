import {
	type ArgumentMetadata,
	Inject,
	Injectable,
	Optional,
	type PipeTransform,
} from '@nestjs/common';

import { ATA_OPTIONS, ATA_SCHEMA } from '../constants';
import { compile } from '../core/compile';
import type { Runner } from '../types/compile';
import type { AtaModuleOptions, AtaSource } from '../types/options';

const SOURCES: Partial<Record<ArgumentMetadata['type'], AtaSource>> = {
	body: 'body',
	param: 'params',
	query: 'query',
};

/**
 * Validates `@Body()`, `@Query()` and `@Param()` parameters typed with an `AtaDTO` class and leaves everything else
 * untouched, so it can run alongside class-validator's `ValidationPipe`.
 *
 * Registered by `AtaModule.forRoot({ globalPipe: true })`. Needs `emitDecoratorMetadata` to read the parameter type.
 */
@Injectable()
export class AtaGlobalPipe implements PipeTransform {
	private readonly runners = new WeakMap<object, Map<string, Runner>>();

	constructor(
		@Optional()
		@Inject(ATA_OPTIONS)
		private readonly options?: AtaModuleOptions,
	) {}

	transform(value: unknown, { data, metatype, type }: ArgumentMetadata) {
		const schema = (metatype as { [ATA_SCHEMA]?: object } | undefined)?.[
			ATA_SCHEMA
		];
		const source = SOURCES[type];

		if (!schema || !source || !metatype) return value;

		const key = `${source}:${data ?? ''}`;
		let byType = this.runners.get(metatype);

		if (!byType) this.runners.set(metatype, (byType = new Map()));

		let run = byType.get(key);

		if (!run) {
			run = compile(schema, undefined, this.options, {
				field: data,
				metatype,
				type: source,
			});
			byType.set(key, run);
		}

		return run(value);
	}
}
