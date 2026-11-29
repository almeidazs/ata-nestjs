import { afterEach, describe, expect, test, vi } from 'vitest';

import { compile } from '../../src/core/compile';
import { AtaValidationException, t } from '../../src/index';

afterEach(() => vi.restoreAllMocks());

describe('compilation work', () => {
	test('only serializes the registry to detect defaults when the boolean path can use it', () => {
		const schema = t.object({ n: t.integer() });
		const schemas = { other: { $id: 'other', type: 'string' } };
		const stringify = vi.spyOn(JSON, 'stringify');

		compile(schema, undefined, { schemas }, { type: 'body' });

		expect(stringify).not.toHaveBeenCalledWith([schema, schemas]);
	});

	test('the boolean path still fills defaults from referenced schemas', () => {
		const run = compile(
			{ $ref: 'with-default' },
			{ additional: 'allow', errors: 'none' },
			{
				schemas: [
					{
						$id: 'with-default',
						properties: { n: { type: 'integer', default: 7 } },
						type: 'object',
					},
				],
			},
			{ type: 'body' },
		);

		expect(run({})).toEqual({ n: 7 });
	});

	test('captures formats once for the direct and lazy missing-field paths', () => {
		let builds = 0;
		const run = compile(
			t.string({ default: 'fallback' }),
			undefined,
			{
				get formats() {
					builds++;
					return undefined;
				},
			},
			{ field: 'name', type: 'body' },
		);

		expect(builds).toBe(1);
		expect(run('Ana')).toBe('Ana');
		expect(builds).toBe(1);
		expect(run(undefined)).toBe('fallback');
		expect(builds).toBe(1);
		expect(run(undefined)).toBe('fallback');
		expect(builds).toBe(1);
	});

	test('the lazy path uses the same captured formats as the direct path', () => {
		const module = { formats: { custom: () => true } };
		const run = compile(
			t.string({ default: 'fallback', format: 'custom' }),
			undefined,
			module,
			{ field: 'name', type: 'body' },
		);
		module.formats = { custom: () => false };

		expect(run('Ana')).toBe('Ana');
		expect(run(undefined)).toBe('fallback');
	});

	test('the lazy wrapper preserves required errors and optional fields', () => {
		const required = compile(t.string(), undefined, undefined, {
			field: 'name',
			type: 'body',
		});
		const optional = compile(t.optional(t.string()), undefined, undefined, {
			field: 'name',
			type: 'body',
		});

		expect(() => required(undefined)).toThrow(AtaValidationException);
		try {
			required(undefined);
		} catch (error) {
			expect((error as AtaValidationException).errors[0]).toMatchObject({
				keyword: 'required',
				path: '/name',
			});
		}
		expect(optional(undefined)).toBeUndefined();
	});

	test('keeps scalar coercion eager and applies defaults', () => {
		let builds = 0;
		const run = compile(
			t.integer({ default: 3 }),
			undefined,
			{
				get formats() {
					builds++;
					return undefined;
				},
			},
			{ field: 'page', type: 'query' },
		);

		expect(builds).toBe(1);
		expect(run('2')).toBe(2);
		expect(run(undefined)).toBe(3);
		expect(builds).toBe(1);
	});
});
