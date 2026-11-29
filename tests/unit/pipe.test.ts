import 'reflect-metadata';
import { describe, expect, test } from 'vitest';

import {
	AtaDTO,
	AtaGlobalPipe,
	AtaPipe,
	AtaValidationException,
	defineSchema,
	t,
} from '../../src/index';

const Schema = t.object({ n: t.integer() });

describe('AtaPipe', () => {
	test('caches one class per schema and options', () => {
		expect(AtaPipe(Schema)).toBe(AtaPipe(Schema));
		expect(AtaPipe(Schema, { coerce: true })).not.toBe(AtaPipe(Schema));
		expect(AtaPipe(Schema, undefined, 'query')).not.toBe(AtaPipe(Schema));
	});

	test('uses library defaults without the module', () => {
		const Pipe = AtaPipe(Schema, undefined, 'query');
		const pipe = new Pipe();

		expect(pipe.transform({ n: '3' }, { type: 'query' })).toEqual({ n: 3 });
		expect(() => pipe.transform({ n: 'x' }, { type: 'query' })).toThrow(
			AtaValidationException,
		);
	});

	test('fast path still rejects invalid input', () => {
		const Pipe = AtaPipe(Schema, {
			coerce: false,
			additional: 'allow',
			errors: 'none',
		});

		expect(() =>
			new Pipe().transform({ n: 'x' }, { type: 'body' }),
		).toThrow(AtaValidationException);
	});

	test('uses custom formats from module options', () => {
		const Pipe = AtaPipe(
			defineSchema({ type: 'string', format: 'even' }),
			undefined,
			'params',
		);
		const pipe = new (Pipe as unknown as new (o: object) => {
			transform(v: unknown): unknown;
		})({
			formats: { even: (v: string) => v.length % 2 === 0 },
		});

		expect(pipe.transform('ab')).toBe('ab');
		expect(() => pipe.transform('abc')).toThrow(AtaValidationException);
	});
});

describe("additional: 'strip'", () => {
	const Schema_ = t.object({ a: t.string(), b: t.optional(t.integer()) });
	const run = (schema: object, value: unknown) =>
		new (AtaPipe(schema))().transform(value, { type: 'body' });

	test('returns only declared keys, without undefined optionals', () => {
		const out = run(Schema_, { a: 'x', extra: 1 }) as object;

		expect(out).toEqual({ a: 'x' });
		expect(Object.keys(out)).toEqual(['a']);
		expect(run(Schema_, { a: 'x', b: 2, c: 3 })).toEqual({ a: 'x', b: 2 });
	});

	test('keeps defaults and strips nested objects', () => {
		const schema = defineSchema({
			properties: {
				n: { default: 5, type: 'integer' },
				nested: {
					properties: { x: { type: 'string' } },
					type: 'object',
				},
			},
			type: 'object',
		});

		expect(run(schema, { nested: { x: 'a', y: 1 }, z: 1 })).toEqual({
			n: 5,
			nested: { x: 'a' },
		});
	});

	test('a __proto__ property never becomes the prototype', () => {
		// A literal `{ __proto__: ... }` would set the prototype, not a key.
		const schema = JSON.parse(
			'{"type":"object","properties":{"__proto__":{"type":"object"},"a":{"type":"string"}}}',
		) as object;

		expect(
			Object.keys((schema as { properties: object }).properties),
		).toContain('__proto__');
		const out = run(
			schema,
			JSON.parse('{"a":"x","__proto__":{"polluted":true},"extra":1}'),
		) as Record<string, unknown>;

		expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
		expect(out.extra).toBeUndefined();
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
	});
});

describe('single field', () => {
	const transform = (pipe: ReturnType<typeof AtaPipe>, value: unknown) =>
		new pipe().transform(value, { type: 'custom' });
	const errorsOf = (fn: () => unknown) => {
		try {
			fn();
		} catch (error) {
			return (error as AtaValidationException).errors;
		}

		throw new Error('expected a validation error');
	};

	test('applies `additional` to the field schema', () => {
		const User = t.object({ name: t.string() });

		expect(
			transform(AtaPipe(User, undefined, 'body', 'user'), {
				name: 'a',
				x: 1,
			}),
		).toEqual({
			name: 'a',
		});
		expect(
			errorsOf(() =>
				transform(
					AtaPipe(User, { additional: 'reject' }, 'body', 'user'),
					{ name: 'a', x: 1 },
				),
			)[0]?.keyword,
		).toBe('additionalProperties');
	});

	test('points a missing field at its own path', () => {
		expect(
			errorsOf(() =>
				transform(
					AtaPipe(t.string(), undefined, 'query', 'q'),
					undefined,
				),
			),
		).toEqual([
			expect.objectContaining({ keyword: 'required', path: '/q' }),
		]);
	});

	test('fills a missing field from its default', () => {
		const Page = defineSchema({ type: 'integer', default: 1 });

		expect(
			transform(AtaPipe(Page, undefined, 'query', 'page'), undefined),
		).toBe(1);
	});
});

describe('AtaGlobalPipe', () => {
	test('compiles once per DTO, source and field', () => {
		class Dto extends AtaDTO(t.object({ n: t.integer() })) {}
		const pipe = new AtaGlobalPipe();
		const compiled = () => {
			const runners = new Set();
			const run = (data?: string) =>
				runners.add(
					(
						pipe as unknown as {
							runner: (...args: unknown[]) => unknown;
						}
					).runner(Dto.schema, Dto, 'body', 'body', data),
				);

			run();
			run('n');
			run();
			run('n');

			return runners.size;
		};

		expect(compiled()).toBe(2);

		// A subclass inherits the schema but gets its own runner and instances.
		class Child extends Dto {}
		const child = pipe.transform(
			{ n: 1 },
			{ metatype: Child, type: 'body' },
		);
		const parent = pipe.transform(
			{ n: 1 },
			{ metatype: Dto, type: 'body' },
		);

		expect(child).toBeInstanceOf(Child);
		expect(parent).not.toBeInstanceOf(Child);
		expect(
			pipe.transform(
				{ n: 1 },
				{ data: undefined, metatype: Dto, type: 'body' },
			),
		).toEqual({ n: 1 });
		expect(
			pipe.transform(
				{ n: 1 },
				{ data: 'x', metatype: Object, type: 'body' },
			),
		).toEqual({ n: 1 });
	});
});

describe('AtaDTO', () => {
	test('exposes the schema statically', () => {
		class Dto extends AtaDTO(Schema) {}

		expect(Dto.schema).toBe(Schema);
	});
});
