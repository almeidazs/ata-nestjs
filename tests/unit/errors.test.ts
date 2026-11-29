import { describe, expect, test } from 'vitest';

import { compile } from '../../src/core/compile';
import { AtaValidationException, t } from '../../src/index';
import type { AtaModuleOptions } from '../../src/types/options';

const Schema = t.object({
	email: t.string({ format: 'email' }),
	items: t.array(t.object({ 'a/b': t.string(), 'c~d': t.integer() })),
	name: t.string(),
});
const invalid = { email: 'x', items: [{ 'a/b': 1, 'c~d': 'x' }] };

const failWith = (module: AtaModuleOptions) => {
	try {
		compile(Schema, undefined, module, { type: 'body' })(
			structuredClone(invalid),
		);
	} catch (error) {
		return error as AtaValidationException;
	}

	throw new Error('expected a validation error');
};

describe('error formats', () => {
	test("'ata' is the default", () => {
		const error = failWith({});

		expect(error.format).toBe('ata');
		expect(error.getResponse()).toEqual({
			error: 'Bad Request',
			errors: error.errors,
			message: 'Validation failed',
			statusCode: 400,
		});
		expect(error.errors.map((e) => e.path).sort()).toEqual([
			'',
			'/email',
			'/items/0/a~1b',
			'/items/0/c~0d',
		]);
	});

	test("'problem+json' follows RFC 9457, with a configurable type", () => {
		expect(
			failWith({ errors: { format: 'problem+json' } }).getResponse(),
		).toMatchObject({
			detail: 'Validation failed',
			status: 400,
			title: 'Bad Request',
			type: 'about:blank',
		});
		expect(
			failWith({
				errors: {
					format: 'problem+json',
					problemType: 'https://x.dev/p/validation',
				},
			}).getResponse(),
		).toMatchObject({ type: 'https://x.dev/p/validation' });
	});

	test("'class-validator' joins dotted paths and messages, decoding JSON Pointer escapes", () => {
		const body = failWith({
			errors: { format: 'class-validator' },
		}).getResponse() as {
			message: string[];
		};

		expect(body).toMatchObject({ error: 'Bad Request', statusCode: 400 });
		expect([...body.message].sort()).toEqual([
			'email must match format "email"',
			'items.0.a/b must be string',
			'items.0.c~d must be integer',
			"must have required property 'name'",
		]);
	});

	test("errors: 'none' keeps the format with no errors", () => {
		const error = (() => {
			try {
				compile(
					Schema,
					{ errors: 'none' },
					{ errors: { format: 'class-validator' } },
					{
						type: 'body',
					},
				)({});
			} catch (e) {
				return e as AtaValidationException;
			}
		})();

		expect(error?.getResponse()).toEqual({
			error: 'Bad Request',
			message: [],
			statusCode: 400,
		});
	});

	test('the exception can be thrown by hand', () => {
		const error = new AtaValidationException([
			{ code: 'X', keyword: 'k', message: 'm', path: '/a' },
		]);

		expect(error.getStatus()).toBe(400);
		expect(error.format).toBe('ata');
	});
});
