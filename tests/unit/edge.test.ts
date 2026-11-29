import 'reflect-metadata';
import { ParseIntPipe, type PipeTransform } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { describe, expect, test } from 'vitest';

import { compile } from '../../src/core/compile';
import type { DtoClass } from '../../src/core/copy';
import {
	AtaDTO,
	AtaGlobalPipe,
	AtaValidationException,
	Body,
	defineSchema,
	Query,
	t,
} from '../../src/index';
import type { AtaValidationOptions } from '../../src/types/options';

const run = (
	schema: object,
	value: unknown,
	options: AtaValidationOptions,
	dto?: DtoClass,
) =>
	compile(
		schema,
		{ coerce: false, ...options },
		undefined,
		{ type: 'body' },
		dto,
	)(value);

describe('Nest pipes passed to the decorators', () => {
	test('are forwarded to Nest instead of being read as a schema', () => {
		class Controller {
			find(
				@Query('id', ParseIntPipe) id: number,
				@Body(new ParseIntPipe()) body: number,
			) {
				return [id, body];
			}
		}

		const args = Reflect.getMetadata(
			ROUTE_ARGS_METADATA,
			Controller,
			'find',
		) as Record<string, { data?: string; pipes: unknown[] }>;
		const query = Object.values(args).find((arg) => arg.data === 'id');
		const body = Object.values(args).find((arg) => arg.data === undefined);

		expect(query?.pipes).toEqual([ParseIntPipe]);
		expect(body?.pipes).toHaveLength(1);
		expect(body?.pipes[0]).toBeInstanceOf(ParseIntPipe);
	});
});

describe('additional inside records and draft-07 tuples', () => {
	const Record_ = defineSchema({
		additionalProperties: {
			additionalProperties: false,
			properties: { a: { type: 'string' } },
			type: 'object',
		},
		type: 'object',
	});
	const tuple = {
		additionalItems: {
			properties: { a: { type: 'string' } },
			type: 'object',
		},
		items: [{ type: 'string' }],
		type: 'array',
	} as const;

	test("'strip' strips objects inside record values", () => {
		expect(
			run(Record_, { x: { a: '1', extra: 1 } }, { additional: 'strip' }),
		).toEqual({
			x: { a: '1' },
		});
	});

	test("'strip' strips record values next to other properties", () => {
		const Mixed = defineSchema({
			properties: { name: { type: 'string' }, tags: Record_ },
			type: 'object',
		});

		expect(
			run(
				Mixed,
				{ extra: 1, name: 'n', tags: { x: { a: '1', extra: 1 } } },
				{ additional: 'strip' },
			),
		).toEqual({ name: 'n', tags: { x: { a: '1' } } });
	});

	test("draft-07 tuples: 'strip' and 'reject' follow additionalItems", () => {
		const Tuple = defineSchema({
			$schema: 'http://json-schema.org/draft-07/schema#',
			...tuple,
		});
		const dirty = ['s', { a: '1', extra: 1 }];

		expect(
			run(Tuple, structuredClone(dirty), { additional: 'strip' }),
		).toEqual(['s', { a: '1' }]);
		expect(() =>
			run(Tuple, structuredClone(dirty), { additional: 'reject' }),
		).toThrow(AtaValidationException);
	});

	test('draft 2020-12 ignores items: [...] and additionalItems, like ata', () => {
		const Tuple = defineSchema(tuple);
		const dirty = ['s', { a: '1', extra: 1 }];

		expect(
			run(Tuple, structuredClone(dirty), { additional: 'strip' }),
		).toEqual(dirty);
		expect(
			run(Tuple, structuredClone(dirty), { additional: 'reject' }),
		).toEqual(dirty);
	});
});

describe('a "__proto__" key in the input', () => {
	class Dto {
		get role() {
			return 'user';
		}
	}

	const Schema = t.object({ name: t.string() });
	const attack = () =>
		JSON.parse(
			'{"name":"a","__proto__":{"role":"admin","polluted":true}}',
		) as object;

	test.each(['allow', 'strip'] as const)(
		'never becomes the prototype (%s)',
		(additional) => {
			const out = run(Schema, attack(), { additional }, Dto) as Dto;

			expect(out).toBeInstanceOf(Dto);
			expect(out.role).toBe('user');
			expect(Object.getPrototypeOf(out)).toBe(Dto.prototype);
			expect(({} as Record<string, unknown>).polluted).toBeUndefined();
		},
	);
});

describe('AtaGlobalPipe', () => {
	test('works with a frozen DTO class', () => {
		class Frozen extends AtaDTO(t.object({ n: t.integer() })) {}
		Object.freeze(Frozen);

		const pipe: PipeTransform = new AtaGlobalPipe();

		expect(
			pipe.transform({ n: 1 }, { metatype: Frozen, type: 'body' }),
		).toEqual({ n: 1 });
		expect(
			pipe.transform({ n: 2 }, { metatype: Frozen, type: 'body' }),
		).toEqual({ n: 2 });
	});
});
