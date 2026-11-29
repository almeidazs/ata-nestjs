import { isDeepStrictEqual } from 'node:util';

import fc from 'fast-check';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { compile } from '../../src/core/compile';
import type { DtoClass } from '../../src/core/copy';
import { AtaValidationException } from '../../src/index';
import type { AtaValidationOptions } from '../../src/types/options';

type Node = Record<string, unknown>;

/** A value for a schema: `clean` is what a correct strip returns, `dirty` adds unknown keys at any depth. */
interface Sample {
	clean: unknown;
	dirty: unknown;
	extras: boolean;
}

// Any key, including ones that need quoting in generated code or shadow Object.prototype members.
const key = fc.oneof(
	fc.string({ maxLength: 6 }),
	fc.constantFrom(
		'constructor',
		'toString',
		'a"b',
		"c'd",
		'e\\f',
		'g\nh',
		'*/',
		'${x}',
	),
);

const leaf = fc.constantFrom<Node>(
	{ type: 'string' },
	{ type: 'integer' },
	{ type: 'boolean' },
	{ type: 'number' },
);

const { node: schemaArb } = fc.letrec<{
	node: Node;
	object: Node;
	array: Node;
	record: Node;
}>((tie) => ({
	array: tie('node').map((items) => ({ items, type: 'array' })),
	node: fc.oneof(
		{ depthSize: 'small', maxDepth: 4 },
		leaf,
		tie('object'),
		tie('array'),
		tie('record'),
	),
	// Any key, values from one schema: unknown keys only exist inside the values.
	record: tie('node').map((values) => ({
		additionalProperties: values,
		type: 'object',
	})),
	object: fc
		.tuple(
			fc.uniqueArray(fc.tuple(key, tie('node'), fc.boolean()), {
				maxLength: 4,
				selector: ([name]) => name,
			}),
			// Declared closed objects are stripped too under 'strip'.
			fc.boolean(),
		)
		.map(([entries, closed]) => ({
			properties: Object.fromEntries(
				entries.map(([name, value]) => [name, value]),
			),
			required: entries
				.filter(([, , required]) => required)
				.map(([name]) => name),
			type: 'object',
			...(closed ? { additionalProperties: false } : {}),
		})),
}));

const json = fc.jsonValue({ maxDepth: 1 });

const sampleOf = (schema: Node): fc.Arbitrary<Sample> => {
	switch (schema.type) {
		case 'string':
			return fc
				.string()
				.map((v) => ({ clean: v, dirty: v, extras: false }));
		case 'integer':
			return fc
				.integer()
				.map((v) => ({ clean: v, dirty: v, extras: false }));
		case 'number':
			return fc
				.double({ noDefaultInfinity: true, noNaN: true })
				.map((v) => ({ clean: v, dirty: v, extras: false }));
		case 'boolean':
			return fc
				.boolean()
				.map((v) => ({ clean: v, dirty: v, extras: false }));
		case 'array':
			return fc
				.array(sampleOf(schema.items as Node), { maxLength: 3 })
				.map((items) => ({
					clean: items.map((item) => item.clean),
					dirty: items.map((item) => item.dirty),
					extras: items.some((item) => item.extras),
				}));
		default: {
			if (schema.properties === undefined) {
				return fc
					.uniqueArray(
						fc.tuple(
							key.filter((name) => name !== '__proto__'),
							sampleOf(schema.additionalProperties as Node),
						),
						{ maxLength: 3, selector: ([name]) => name },
					)
					.map((entries) => ({
						clean: Object.fromEntries(
							entries.map(([name, value]) => [name, value.clean]),
						),
						dirty: Object.fromEntries(
							entries.map(([name, value]) => [name, value.dirty]),
						),
						extras: entries.some(([, value]) => value.extras),
					}));
			}

			const properties = schema.properties as Record<string, Node>;
			const required = new Set(schema.required as string[]);
			const names = Object.keys(properties);
			const extraKey = key.filter(
				(name) => !(name in properties) && name !== '__proto__',
			);

			return fc
				.tuple(
					fc.tuple(
						...names.map((name) =>
							required.has(name)
								? sampleOf(properties[name]!)
								: fc.option(sampleOf(properties[name]!), {
										nil: undefined,
									}),
						),
					),
					fc.uniqueArray(fc.tuple(extraKey, json), {
						maxLength: 2,
						selector: ([name]) => name,
					}),
				)
				.map(([values, extra]) => {
					const clean: Node = {};
					const dirty: Node = {};
					let extras = extra.length > 0;

					names.forEach((name, index) => {
						const value = values[index] as Sample | undefined;

						if (value === undefined) return;

						clean[name] = value.clean;
						dirty[name] = value.dirty;
						extras ||= value.extras;
					});

					for (const [name, value] of extra) dirty[name] = value;

					return { clean, dirty, extras };
				});
		}
	}
};

const caseArb = schemaArb
	.filter((schema) => schema.type === 'object')
	.chain((schema) => sampleOf(schema).map((sample) => ({ sample, schema })));

const runner = (schema: Node, options: AtaValidationOptions, dto?: DtoClass) =>
	compile(
		schema,
		{ coerce: false, ...options },
		undefined,
		{ type: 'body' },
		dto,
	);

const clone = <T>(value: T): T => structuredClone(value);

const RUNS = { numRuns: 400 };

const declaresClosed = (node: unknown): boolean =>
	typeof node === 'object' &&
	node !== null &&
	((node as Node).additionalProperties === false ||
		Object.values(node).some(declaresClosed));

// Not `toStrictEqual`: it compares `.constructor`, which these samples use as a data key.
const same = (actual: unknown, expected: unknown) => {
	if (!isDeepStrictEqual(actual, expected)) {
		expect.fail(
			`${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`,
		);
	}
};

afterEach(() => vi.unstubAllGlobals());

describe('additional (property-based)', () => {
	test("'strip' returns exactly the declared keys, at every depth", () => {
		fc.assert(
			fc.property(caseArb, ({ sample, schema }) => {
				same(
					runner(schema, { additional: 'strip' })(
						clone(sample.dirty),
					),
					sample.clean,
				);
			}),
			RUNS,
		);
	});

	test("'strip' without code generation matches the generated code", () => {
		fc.assert(
			fc.property(caseArb, ({ sample, schema }) => {
				vi.stubGlobal(
					'Function',
					class {
						constructor() {
							throw new EvalError('blocked');
						}
					},
				);

				const run = runner(schema, { additional: 'strip' });

				vi.unstubAllGlobals();
				same(run(clone(sample.dirty)), sample.clean);
			}),
			{ numRuns: 150 },
		);
	});

	test("'reject' fails exactly when an unknown key exists", () => {
		fc.assert(
			fc.property(caseArb, ({ sample, schema }) => {
				const run = runner(schema, { additional: 'reject' });

				same(run(clone(sample.clean)), sample.clean);

				if (sample.extras) {
					expect(() => run(clone(sample.dirty))).toThrow(
						AtaValidationException,
					);
				} else {
					same(run(clone(sample.dirty)), sample.clean);
				}
			}),
			RUNS,
		);
	});

	test("'allow' keeps the input as it came, unless the schema closes an object itself", () => {
		fc.assert(
			fc.property(
				caseArb.filter(({ schema }) => !declaresClosed(schema)),
				({ sample, schema }) => {
					same(
						runner(schema, { additional: 'allow' })(
							clone(sample.dirty),
						),
						sample.dirty,
					);
				},
			),
			RUNS,
		);
	});

	test('a DTO result is an instance with the expected data in every mode', () => {
		class Dto {}

		fc.assert(
			fc.property(
				caseArb.filter(({ schema }) => !declaresClosed(schema)),
				fc.constantFrom('strip', 'allow', 'reject') as fc.Arbitrary<
					'strip' | 'allow' | 'reject'
				>,
				({ sample, schema }, additional) => {
					// 'strip' drops unknown keys, 'allow' keeps them, 'reject' only sees clean input.
					const input =
						additional === 'reject' ? sample.clean : sample.dirty;
					const expected =
						additional === 'strip' ? sample.clean : input;
					const out = runner(
						schema,
						{ additional },
						Dto,
					)(clone(input));

					expect(out).toBeInstanceOf(Dto);
					same({ ...(out as object) }, expected);
				},
			),
			RUNS,
		);
	});
});
