import 'reflect-metadata';
import type { ArgumentMetadata, PipeTransform, Type } from '@nestjs/common';
import { describe, expect, test } from 'vitest';

import { ATA_INLINE } from '../../src/constants';
import { AtaDTO, AtaGlobalPipe, AtaPipe, t } from '../../src/index';
import type { AtaModuleOptions } from '../../src/types/options';

const Schema = t.object({ n: t.integer() });

describe('global runner cache', () => {
	test('keeps app runners off the DTO, including sealed and frozen classes', () => {
		class Extensible extends AtaDTO(Schema) {}
		class Sealed extends AtaDTO(Schema) {}
		class Frozen extends AtaDTO(Schema) {}

		Object.seal(Sealed);
		Object.freeze(Frozen);

		for (const Dto of [Extensible, Sealed, Frozen]) {
			const keys = Reflect.ownKeys(Dto);
			const pipe = new AtaGlobalPipe();

			for (let i = 0; i < 2; i++) {
				expect(
					pipe.transform({ n: 1 }, { metatype: Dto, type: 'body' }),
				).toBeInstanceOf(Dto);
			}

			// A DTO can outlive its app: no static may retain that app's runners or options.
			expect(Reflect.ownKeys(Dto)).toEqual(keys);
		}
	});

	test('isolates inherited DTO instances and skips inline stand-ins after warming the parent', () => {
		class Parent extends AtaDTO(Schema) {}
		class Child extends Parent {}
		class Inline extends Parent {
			static readonly [ATA_INLINE] = true;
		}

		const pipe = new AtaGlobalPipe();
		const metadata = { metatype: Parent, type: 'body' } as const;

		pipe.transform({ n: 1 }, metadata);

		for (let i = 0; i < 2; i++) {
			expect(
				pipe.transform({ n: 2 }, { ...metadata, metatype: Child }),
			).toBeInstanceOf(Child);
			expect(pipe.transform({ n: 3 }, metadata)).not.toBeInstanceOf(
				Child,
			);
			const inline = { n: 'validated elsewhere' };

			expect(
				pipe.transform(inline, { ...metadata, metatype: Inline }),
			).toBe(inline);
		}
	});

	test('keeps options and exception factories isolated across live app pipes', () => {
		class Dto extends AtaDTO(Schema) {}
		const accepting = new AtaGlobalPipe({
			defaults: { body: { coerce: true } },
		});
		const rejecting = new AtaGlobalPipe({
			defaults: { body: { coerce: false } },
			errors: { exceptionFactory: () => new Error('second app') },
		});
		const metadata = { metatype: Dto, type: 'body' } as const;

		for (let i = 0; i < 3; i++) {
			expect(accepting.transform({ n: '2' }, metadata)).toEqual({ n: 2 });
			expect(() => rejecting.transform({ n: '2' }, metadata)).toThrow(
				'second app',
			);
		}
	});

	test('retains source and field metadata on cache hits across app pipes', () => {
		class Dto extends AtaDTO(Schema) {}
		const pipes = ['first', 'second'].map(
			(app) =>
				new AtaGlobalPipe({
					errors: {
						exceptionFactory: (_, meta) => {
							expect(meta.metatype).toBe(Dto);

							return new Error(
								`${app}:${meta.type}:${meta.field ?? 'whole'}`,
							);
						},
					},
				}),
		);

		for (let i = 0; i < 2; i++) {
			for (const [index, pipe] of pipes.entries()) {
				for (const type of ['body', 'query', 'param'] as const) {
					for (const data of [undefined, 'left', 'right']) {
						const metadata: ArgumentMetadata = {
							data,
							metatype: Dto,
							type,
						};
						const source = type === 'param' ? 'params' : type;

						expect(() => pipe.transform({}, metadata)).toThrow(
							`${index === 0 ? 'first' : 'second'}:${source}:${data ?? 'whole'}`,
						);
					}
				}
			}
		}
	});
});

describe('inline class cache', () => {
	test('reuses classes by schema, DTO, source, field and equivalent options', () => {
		class First extends AtaDTO(Schema) {}
		class Second extends First {}
		const Pipe = AtaPipe(
			Schema,
			{ coerce: true },
			'body',
			undefined,
			First,
		);

		expect(
			AtaPipe(Schema, { coerce: true }, 'body', undefined, First),
		).toBe(Pipe);
		expect(AtaPipe(Schema, { coerce: true }, 'body')).not.toBe(Pipe);
		expect(
			AtaPipe(Schema, { coerce: true }, 'body', undefined, Second),
		).not.toBe(Pipe);
		expect(
			AtaPipe(Schema, { coerce: false }, 'body', undefined, First),
		).not.toBe(Pipe);
		expect(
			AtaPipe(Schema, { coerce: true }, 'query', undefined, First),
		).not.toBe(Pipe);
		expect(
			AtaPipe(Schema, { coerce: true }, 'body', 'left', First),
		).not.toBe(AtaPipe(Schema, { coerce: true }, 'body', 'right', First));
		expect(
			new Pipe().transform({ n: '2' }, { type: 'body' }),
		).toBeInstanceOf(First);
		expect(
			new (AtaPipe(
				Schema,
				undefined,
				'body',
				undefined,
				Second,
			))().transform({ n: 2 }, { type: 'body' }),
		).toBeInstanceOf(Second);
	});

	test('reuses a class while compiling separate module options for each instance', () => {
		class Dto extends AtaDTO(Schema) {}
		const Pipe = AtaPipe(
			Schema,
			undefined,
			'body',
			undefined,
			Dto,
		) as Type<PipeTransform> &
			(new (options: AtaModuleOptions) => PipeTransform);
		const accepting = new Pipe({ defaults: { body: { coerce: true } } });
		const rejecting = new Pipe({
			errors: { exceptionFactory: () => new Error('inline second app') },
		});

		for (let i = 0; i < 2; i++) {
			expect(
				accepting.transform({ n: '2' }, { type: 'body' }),
			).toBeInstanceOf(Dto);
			expect(() =>
				rejecting.transform({ n: '2' }, { type: 'body' }),
			).toThrow('inline second app');
		}
	});
});
