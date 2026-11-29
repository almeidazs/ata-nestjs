import {
	type ArgumentMetadata,
	Inject,
	Injectable,
	Optional,
	type PipeTransform,
} from '@nestjs/common';

import { ATA_INLINE, ATA_OPTIONS, ATA_SCHEMA } from '../constants';
import { compile } from '../core/compile';
import type { DtoClass } from '../core/copy';
import type { Runner } from '../types/compile';
import type { AtaModuleOptions, AtaSource } from '../types/options';

const SOURCES: Partial<Record<ArgumentMetadata['type'], AtaSource>> = {
	body: 'body',
	param: 'params',
	query: 'query',
};

type DtoType = {
	prototype: object;
	[ATA_SCHEMA]?: object;
	[ATA_INLINE]?: true;
};

type WholeRunners = {
	body?: Runner;
	query?: Runner;
	param?: Runner;
};

/**
 * Validates `@Body()`, `@Query()` and `@Param()` parameters typed with an `AtaDTO` class and leaves everything else
 * untouched, so it can run alongside class-validator's `ValidationPipe`.
 *
 * Registered by `AtaModule.forRoot({ globalPipe: true })`. Needs `emitDecoratorMetadata` to read the parameter type.
 */
@Injectable()
export class AtaGlobalPipe implements PipeTransform {
	// Keep runners on the pipe: a long-lived DTO must not retain an app's options or exception factory.
	private readonly whole = new WeakMap<object, WholeRunners>();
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
		const dto = metatype as DtoType | undefined;
		const schema = dto?.[ATA_SCHEMA];

		if (schema === undefined) return value;

		// One weak lookup for every pipe, including subsequent apps and frozen or inherited DTO classes.
		if (data === undefined) {
			const run = this.whole.get(dto!)?.[type as keyof WholeRunners];

			if (run) return run(value);
		}

		// Inline stand-ins never enter this pipe's cache, even when their parent has a runner.
		if (dto![ATA_INLINE]) return value;

		const source = SOURCES[type];

		if (source === undefined) return value;

		return this.runner(
			schema,
			dto!,
			source,
			type as 'body' | 'query' | 'param',
			data,
		)(value);
	}

	private runner(
		schema: object,
		metatype: DtoType,
		source: AtaSource,
		type: 'body' | 'query' | 'param',
		field: string | undefined,
	): Runner {
		if (field === undefined) {
			let byType = this.whole.get(metatype);

			if (!byType) {
				byType = {
					body: undefined,
					query: undefined,
					param: undefined,
				};
				this.whole.set(metatype, byType);
			}

			let run = byType[type];

			if (!run) {
				run = compile(
					schema,
					undefined,
					this.options,
					{ field, metatype, type: source },
					metatype as unknown as DtoClass,
				);
				byType[type] = run;
			}

			return run;
		}

		let byType = this.fields.get(source);

		if (!byType) this.fields.set(source, (byType = new WeakMap()));

		let byField = byType.get(metatype);

		if (!byField) byType.set(metatype, (byField = new Map()));

		let run = byField.get(field);

		if (!run) {
			run = compile(
				schema,
				undefined,
				this.options,
				{ field, metatype, type: source },
				metatype as unknown as DtoClass,
			);
			byField.set(field, run);
		}

		return run;
	}
}
