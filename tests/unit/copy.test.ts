import { afterEach, describe, expect, test, vi } from 'vitest';

import { createCopier, type DtoClass } from '../../src/core/copy';
import { closeAll, openAll } from '../../src/core/shape';
import { defineSchema, t } from '../../src/index';
import type { Schema } from '../../src/types/compile';

const schema = (value: unknown) => value as Schema;

// Code generation blocked, as under `--disallow-code-generation-from-strings` or a strict CSP.
const withoutCodegen = () =>
	vi.stubGlobal(
		'Function',
		class {
			constructor() {
				throw new EvalError('Code generation from strings disallowed');
			}
		},
	);

afterEach(() => vi.unstubAllGlobals());

describe.each([
	['generated code', () => undefined],
	['closures', withoutCodegen],
])('createCopier with %s', (_, setup) => {
	const copier = (value: unknown, rootClass?: DtoClass) => {
		setup();

		const copy = createCopier(schema(value), { mode: 'strip', rootClass });

		vi.unstubAllGlobals();

		return copy;
	};

	test('copies declared keys at every depth and skips undefined optionals', () => {
		const copy = copier(
			t.object({
				a: t.string(),
				nested: t.object({ b: t.integer(), c: t.optional(t.string()) }),
				opt: t.optional(t.string()),
			}),
		)!;

		const out = copy({
			a: 'x',
			extra: 1,
			nested: { b: 1, deep: 2 },
		}) as object;

		expect(out).toEqual({ a: 'x', nested: { b: 1 } });
		expect(Object.keys(out)).toEqual(['a', 'nested']);
	});

	test('copies arrays of objects and 2020-12 tuples, item by item', () => {
		const copy = copier({
			properties: {
				list: {
					items: {
						properties: { id: { type: 'integer' } },
						type: 'object',
					},
					type: 'array',
				},
				pair: {
					items: {
						properties: { rest: { type: 'string' } },
						type: 'object',
					},
					prefixItems: [
						{
							properties: { head: { type: 'string' } },
							type: 'object',
						},
						{ type: 'string' },
					],
					type: 'array',
				},
			},
			type: 'object',
		})!;

		expect(
			copy({
				list: [{ id: 1, x: 1 }, { id: 2 }],
				pair: [{ head: 'h', x: 1 }, 's', { rest: 'r', x: 1 }],
			}),
		).toEqual({
			list: [{ id: 1 }, { id: 2 }],
			pair: [{ head: 'h' }, 's', { rest: 'r' }],
		});
	});

	test('copies draft-07 tuples when the root declares draft-07', () => {
		const copy = copier({
			$schema: 'http://json-schema.org/draft-07/schema#',
			properties: {
				pair: {
					additionalItems: {
						properties: { rest: { type: 'string' } },
						type: 'object',
					},
					items: [
						{
							properties: { head: { type: 'string' } },
							type: 'object',
						},
					],
					type: 'array',
				},
			},
			type: 'object',
		})!;

		expect(
			copy({
				pair: [
					{ head: 'h', x: 1 },
					{ rest: 'r', x: 1 },
				],
			}),
		).toEqual({
			pair: [{ head: 'h' }, { rest: 'r' }],
		});
	});

	test('shares what has nothing to strip and leaves non-objects alone', () => {
		const copy = copier(
			t.object({
				anything: t.union([t.object({ a: t.string() }), t.string()]),
				nullable: {
					properties: { a: { type: 'string' } },
					type: ['object', 'null'],
				} as never,
				tags: t.array(t.string()),
			}),
		)!;
		const tags = ['a'];
		const anything = { a: 'x', extra: 1 };
		const out = copy({ anything, nullable: null, tags }) as Record<
			string,
			unknown
		>;

		expect(out.tags).toBe(tags);
		expect(out.anything).toBe(anything);
		expect(out.nullable).toBeNull();
	});

	test('returns undefined when there is nothing to strip', () => {
		expect(copier(t.array(t.string()))).toBeUndefined();
		expect(copier(t.string())).toBeUndefined();
		expect(
			copier(
				defineSchema({
					additionalProperties: true,
					properties: {},
					type: 'object',
				}),
			),
		).toBeUndefined();
	});

	test('builds the root as an instance and leaves plain nested objects plain', () => {
		class Dto {}
		const copy = copier(
			t.object({ nested: t.object({ a: t.string() }) }),
			Dto,
		)!;
		const out = copy({ nested: { a: 'x' } }) as { nested: object };

		expect(out).toBeInstanceOf(Dto);
		expect(Object.getPrototypeOf(out.nested)).toBe(Object.prototype);
	});

	test('quotes any key safely', () => {
		const keys = [
			'a"b',
			"c'd",
			'e\\f',
			'g\nh',
			'*/ i',
			'${j}',
			'constructor',
			'',
		];
		const copy = copier({
			properties: Object.fromEntries(
				keys.map((key) => [key, { type: 'string' }]),
			),
			required: keys,
			type: 'object',
		})!;
		const value = Object.fromEntries(keys.map((key) => [key, key]));

		expect(copy({ ...value, extra: 1 })).toEqual(value);
	});

	test('refuses a declared __proto__ key', () => {
		const withProto = JSON.parse(
			'{"type":"object","properties":{"__proto__":{"type":"object"}}}',
		) as Schema;

		expect(copier(withProto)).toBeUndefined();
	});
});

describe('closeAll and openAll', () => {
	const MARK = Symbol('mark');
	const tree = t.object({
		list: t.array(t.object({ a: t.string() })),
		nested: { ...t.object({ b: t.optional(t.string()) }), [MARK]: true },
		union: t.union([t.object({ c: t.string() })]),
	});

	test('closeAll closes every open object except inside combinators', () => {
		const closed = closeAll(tree) as never as {
			additionalProperties: boolean;
			properties: {
				list: { items: { additionalProperties: boolean } };
				nested: {
					additionalProperties: boolean;
					properties: { b: object };
				};
				union: { anyOf: { additionalProperties?: boolean }[] };
			};
		};

		expect(closed.additionalProperties).toBe(false);
		expect(closed.properties.list.items.additionalProperties).toBe(false);
		expect(closed.properties.nested.additionalProperties).toBe(false);
		expect(
			closed.properties.union.anyOf[0]!.additionalProperties,
		).toBeUndefined();
		expect((closed.properties.nested as { [MARK]?: true })[MARK]).toBe(
			true,
		);
		expect(tree).not.toHaveProperty('additionalProperties');
	});

	test('openAll reopens closed objects and shares untouched subtrees', () => {
		const closed = closeAll(tree);
		const opened = openAll(closed) as typeof tree;

		expect(opened).not.toHaveProperty('additionalProperties');
		expect(opened.properties.list.items).not.toHaveProperty(
			'additionalProperties',
		);
		expect(openAll(tree)).toBe(tree);
	});
});
