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

const RUNNERS = Symbol('ata-nestjs/runners');

type DtoType = {
	prototype: object;
	[ATA_SCHEMA]?: object;
	[ATA_INLINE]?: true;
	[RUNNERS]?: {
		pipe: AtaGlobalPipe;
		// Statics are inherited: a subclass (or an inline stand-in) must not use its parent's runners.
		dto: DtoType;
		body?: Runner;
		query?: Runner;
		param?: Runner;
	};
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
		const dto = metatype as DtoType | undefined;
		const schema = dto?.[ATA_SCHEMA];

		if (schema === undefined) return value;

		// Fast path: the runner for the whole source, cached on the class itself for this pipe.
		if (data === undefined) {
			const own = dto![RUNNERS];

			if (own?.pipe === this && own.dto === dto) {
				const run = own[type as keyof typeof own];

				if (typeof run === 'function') return run(value);
			}
		}

		// An inline schema on the parameter validates it instead.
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
		const compileFor = () =>
			compile(
				schema,
				undefined,
				this.options,
				{ field, metatype, type: source },
				metatype as unknown as DtoClass,
			);

		if (field === undefined) {
			let byType = this.whole.get(source);

			if (!byType) this.whole.set(source, (byType = new WeakMap()));

			let run = byType.get(metatype);

			if (!run) byType.set(metatype, (run = compileFor()));

			// The first pipe to reach a class caches on it; a second app's pipe keeps using its WeakMap.
			let own = Object.hasOwn(metatype, RUNNERS)
				? metatype[RUNNERS]
				: undefined;

			// A frozen or sealed class keeps using the WeakMap.
			if (!own && Object.isExtensible(metatype)) {
				own = { dto: metatype, pipe: this };
				Object.defineProperty(metatype, RUNNERS, { value: own });
			}

			if (own?.pipe === this) own[type] = run;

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
