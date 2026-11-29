import 'reflect-metadata';
import { describe, expect, test } from 'bun:test';

import {
	AtaDTO,
	AtaPipe,
	AtaValidationException,
	defineSchema,
	t,
} from '../src/index';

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

describe('AtaDTO', () => {
	test('exposes the schema statically', () => {
		class Dto extends AtaDTO(Schema) {}

		expect(Dto.schema).toBe(Schema);
	});
});
