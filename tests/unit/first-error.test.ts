import {
	Validator,
	type ValidationError,
	type ValidatorOptions,
} from 'ata-validator';
import { describe, expect, test, vi } from 'vitest';

import { compile } from '../../src/core/compile';
import { createFirstErrorCollector } from '../../src/core/first-error';
import { AtaDTO, AtaValidationException, t } from '../../src/index';
import type { AtaErrorMeta } from '../../src/types/errors';
import type { AtaValidationOptions } from '../../src/types/options';

const visible = (error: ValidationError) => {
	const rich = error as ValidationError & { code?: string; path?: string };
	return {
		code: rich.code,
		keyword: error.keyword,
		message: error.message,
		path: rich.path ?? error.instancePath,
	};
};

const compare = (
	schema: object,
	value: unknown,
	options?: ValidatorOptions,
) => {
	const validator = new Validator(schema, options);
	const result = validator.validate(value);
	const collector = createFirstErrorCollector(schema, options);
	const errors = collector?.(value) ?? result.errors;
	expect(visible(errors[0]!)).toEqual(visible(result.errors[0]!));
	return collector?.(value);
};

describe('detailed first error collector', () => {
	test('shares lazy emission for the same schema identity across pipes', () => {
		const schema = { type: 'string', minLength: 3 };
		const bundle = vi.spyOn(Validator, 'bundle');
		try {
			const first = createFirstErrorCollector(schema);
			const second = createFirstErrorCollector(schema);
			expect(first).toBeDefined();
			expect(second).toBe(first);
			expect(bundle).not.toHaveBeenCalled();
			expect(first?.('x')).toHaveLength(1);
			expect(second?.('y')).toHaveLength(1);
			expect(bundle).toHaveBeenCalledTimes(1);
		} finally {
			bundle.mockRestore();
		}
	});

	test('shares a safe fallback when dynamic code emission is blocked', () => {
		const schema = { type: 'string' };
		const bundle = vi.spyOn(Validator, 'bundle').mockImplementation(() => {
			throw new EvalError('code generation blocked');
		});
		try {
			const first = createFirstErrorCollector(schema);
			expect(first).toBeDefined();
			expect(first?.(false)).toBeUndefined();
			expect(createFirstErrorCollector(schema)).toBe(first);
			expect(first?.(false)).toBeUndefined();
			expect(bundle).toHaveBeenCalledTimes(1);
		} finally {
			bundle.mockRestore();
		}
	});

	test('stops collecting after the first failing property', () => {
		const collect = createFirstErrorCollector({
			type: 'object',
			properties: {
				first: { type: 'integer' },
				later: { type: 'string' },
			},
		});
		const value = {
			first: 'invalid',
			get later() {
				throw new Error('later error was collected');
			},
		};
		expect(collect?.(value)?.map(visible)).toEqual([
			{
				code: 'ATA1001',
				keyword: 'type',
				message: 'must be integer',
				path: '/first',
			},
		]);
	});

	test('preserves codes, escaped paths, built-in formats and nested ordering', () => {
		const schema = {
			type: 'object',
			properties: {
				'a/b': {
					type: 'object',
					properties: { 'c~d': { type: 'string', format: 'email' } },
				},
				later: { type: 'integer' },
			},
		};
		expect(
			compare(schema, { 'a/b': { 'c~d': 'invalid' }, later: false }),
		).toHaveLength(1);
	});

	test('keeps the runtime path when a missing requirement can hide a property error', () => {
		const schema = {
			type: 'object',
			properties: {
				first: { type: 'integer' },
				later: { type: 'string' },
			},
			required: ['first', 'later'],
		};
		expect(compare(schema, { first: false })).toBeUndefined();
	});

	test('keeps declaration order for incompatible keyword and additional-property errors', () => {
		expect(
			compare({ pattern: '^x$', minLength: 3, type: 'string' }, 'z'),
		).toBeUndefined();
		expect(
			compare(
				{
					type: 'object',
					properties: { first: { type: 'integer' } },
					additionalProperties: false,
				},
				{ first: false, extra: true },
			),
		).toBeUndefined();
	});

	test('supports arrays whose item errors have one schema path', () => {
		expect(
			compare({ type: 'array', items: { type: 'integer' } }, [
				false,
				'x',
				null,
			]),
		).toHaveLength(1);
		// Runtime order groups errors by schema path across every array item.
		expect(
			createFirstErrorCollector({
				type: 'array',
				items: {
					type: 'object',
					properties: {
						a: { type: 'integer' },
						b: { type: 'string' },
					},
				},
			}),
		).toBeUndefined();
	});

	test('uses input after the original validator applies coercion, defaults and stripping', () => {
		const schema = {
			type: 'object',
			properties: {
				bad: { type: 'integer', minimum: 10 },
				count: { type: 'integer', default: 7 },
			},
			additionalProperties: false,
		};
		const value = { bad: '2', extra: true };
		expect(
			compare(schema, value, {
				coerceTypes: true,
				removeAdditional: true,
			}),
		).toHaveLength(1);
		expect(value).toEqual({ bad: 2, count: 7 });
	});

	test('falls back for composition, references, custom formats, overrides and prototype keys', () => {
		for (const [schema, value] of [
			[{ anyOf: [{ type: 'string' }, { type: 'integer' }] }, false],
			[{ $ref: '#/$defs/n', $defs: { n: { type: 'integer' } } }, false],
			[{ type: 'string', errorMessage: 'custom' }, false],
			[
				{
					type: 'object',
					properties: { ['__proto__']: { type: 'string' } },
				},
				{ ['__proto__']: false },
			],
		] as const)
			expect(compare(schema, value)).toBeUndefined();
		expect(
			compare({ type: 'string', format: 'custom' }, 'x', {
				formats: { custom: () => false },
			}),
		).toBeUndefined();
		expect(
			createFirstErrorCollector({ type: 'string' }, { schemas: [] }),
		).toBeUndefined();
	});
});

const failure = (
	schema: object,
	value: unknown,
	meta: AtaErrorMeta,
	options: AtaValidationOptions,
) => {
	try {
		compile(schema, options, undefined, meta)(structuredClone(value));
	} catch (error) {
		if (error instanceof AtaValidationException) return error.errors;
		throw error;
	}
	throw new Error('expected validation to fail');
};

const parityCases: {
	name: string;
	schema: object;
	value: unknown;
	meta: AtaErrorMeta;
	options?: AtaValidationOptions;
}[] = [
	{
		name: 'single field prefix',
		schema: t.string({ minLength: 3 }),
		value: 'x',
		meta: { type: 'params', field: 'id' },
	},
	{
		name: 'undefined required field',
		schema: t.string(),
		value: undefined,
		meta: { type: 'params', field: 'id' },
	},
	{
		name: 'undefined default field',
		schema: t.integer({ default: 2, minimum: 3 }),
		value: undefined,
		meta: { type: 'query', field: 'count' },
	},
	{
		name: 'coerced scalar field',
		schema: t.integer({ minimum: 3 }),
		value: '2',
		meta: { type: 'query', field: 'count' },
	},
	{
		name: 'missing later property',
		schema: t.object({ first: t.integer(), later: t.string() }),
		value: { first: false },
		meta: { type: 'body' },
	},
	{
		name: 'type declared after required',
		schema: { required: ['missing'], type: 'array' },
		value: {},
		meta: { type: 'body' },
	},
	{
		name: 'format declared before pattern',
		schema: { type: 'string', format: 'email', pattern: '^x$' },
		value: 'invalid',
		meta: { type: 'body' },
	},
	{
		name: 'different error sites in later array rows',
		schema: t.array(t.object({ n: t.integer(), s: t.string() })),
		value: [
			{ n: 1, s: false },
			{ n: false, s: 'valid' },
		],
		meta: { type: 'body' },
	},
];

describe('first error runner parity', () => {
	test.each(parityCases)(
		'$name matches the first all-errors result',
		({ schema, value, meta, options }) => {
			const all = failure(schema, value, meta, {
				...options,
				errors: 'all',
			});
			const first = failure(schema, value, meta, {
				...options,
				errors: 'first',
			});
			expect(first).toEqual(all.slice(0, 1));
		},
	);

	test('DTO stripping and exception factories receive the same error and metadata', () => {
		class Input extends AtaDTO(
			t.object({ n: t.integer(), s: t.string() }),
		) {}
		const value = { n: false, s: false, extra: true };
		const meta: AtaErrorMeta = { type: 'body', metatype: Input };
		const failures = (['all', 'first'] as const).map((errors) => {
			try {
				compile(
					Input.schema,
					{ errors, additional: 'strip' },
					{
						errors: {
							exceptionFactory: (issues, source) => ({
								issues,
								source,
							}),
						},
					},
					meta,
					Input,
				)(structuredClone(value));
			} catch (error) {
				return error as { issues: unknown[]; source: AtaErrorMeta };
			}
			throw new Error('expected validation to fail');
		});
		expect(failures[1]).toEqual({
			issues: failures[0]!.issues.slice(0, 1),
			source: meta,
		});
		expect(value).toEqual({ n: false, s: false, extra: true });
		const valid = compile(
			Input.schema,
			{ errors: 'first', additional: 'strip' },
			undefined,
			meta,
			Input,
		)({ n: 1, s: 'valid', extra: true });
		expect(valid).toBeInstanceOf(Input);
		expect(valid).toEqual({ n: 1, s: 'valid' });
	});
});
