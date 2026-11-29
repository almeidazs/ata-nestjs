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
	// Per source, keyed by DTO class: one runner for the whole source, one per field.
	private readonly whole = new Map<AtaSource, WeakMap<object, Runner>>();
	private readonly fields = new Map<
		AtaSource,
		WeakMap<object, Map<string, Runner>>
	>();

	constructor(
		@Optional()
		@Inject(ATA_OPTIONS)
		private readonly options?: AtaModuleOptions,
	) {}

	transform(value: unknown, { data, metatype, type }: ArgumentMetadata) {
		const schema = (metatype as { [ATA_SCHEMA]?: object } | undefined)?.[
			ATA_SCHEMA
		];

		if (schema === undefined) return value;

		const source = SOURCES[type];

		if (source === undefined) return value;

		return this.runner(schema, metatype as object, source, data)(value);
	}

	private runner(
		schema: object,
		metatype: object,
		source: AtaSource,
		field: string | undefined,
	): Runner {
		const compileFor = () =>
			compile(schema, undefined, this.options, {
				field,
				metatype,
				type: source,
			});

		if (field === undefined) {
			let byType = this.whole.get(source);

			if (!byType) this.whole.set(source, (byType = new WeakMap()));

			let run = byType.get(metatype);

			if (!run) byType.set(metatype, (run = compileFor()));

			return run;
		}

		let byType = this.fields.get(source);

		if (!byType) this.fields.set(source, (byType = new WeakMap()));

		let byField = byType.get(metatype);

		if (!byField) byType.set(metatype, (byField = new Map()));

		let run = byField.get(field);

		if (!run) byField.set(field, (run = compileFor()));

		return run;
	}
}
