import { AssertionError } from 'node:assert';

import { describe, expect, test } from 'vitest';

import { AtaDTO, AtaValidationException, t } from '../../src/index';
import { expectAtaError, validateFixture } from '../../src/testing';

const User = t.object({
	email: t.string({ format: 'email' }),
	items: t.optional(t.array(t.object({ sku: t.string() }))),
	name: t.string(),
});

class UserDto extends AtaDTO(User) {}

const invalid = { email: 'x', items: [{ sku: 1 }] };

const caught = (fn: () => unknown) => {
	try {
		fn();
	} catch (error) {
		return error;
	}
};

describe('validateFixture', () => {
	test('returns what the handler receives', () => {
		const user = validateFixture(UserDto, {
			email: 'a@b.co',
			extra: 1,
			name: 'A',
		});

		expect(user).toBeInstanceOf(UserDto);
		expect({ ...user }).toEqual({ email: 'a@b.co', name: 'A' });
		expect(
			validateFixture(
				t.object({ page: t.integer() }),
				{ page: '2' },
				{ source: 'query' },
			),
		).toEqual({ page: 2 });
		expect(
			validateFixture(t.integer(), '7', {
				field: 'page',
				source: 'query',
			}),
		).toBe(7);
	});

	test('honors route and module options', () => {
		expect(
			validateFixture(
				User,
				{ email: 'a@b.co', extra: 1, name: 'A' },
				{ options: { additional: 'allow' } },
			),
		).toMatchObject({ extra: 1 });
		expect(() =>
			validateFixture(
				t.object({ n: t.string({ format: 'even' }) }),
				{ n: 'abc' },
				{
					module: {
						formats: { even: (value) => value.length % 2 === 0 },
					},
				},
			),
		).toThrow(AtaValidationException);
	});

	test('throws the exception the request would get', () => {
		expect(caught(() => validateFixture(UserDto, invalid))).toBeInstanceOf(
			AtaValidationException,
		);
	});
});

describe('expectAtaError', () => {
	test('finds errors in an exception, a throwing function and a response', () => {
		const exception = caught(() => validateFixture(UserDto, invalid));

		expect(
			expectAtaError(exception, { keyword: 'format', path: '/email' }),
		).toMatchObject({
			code: 'ATA3001',
		});
		expectAtaError(() => validateFixture(UserDto, invalid), {
			path: '/items/0/sku',
			keyword: 'type',
		});
		expectAtaError(() => validateFixture(UserDto, invalid), {
			message: /required property 'name'/,
			path: '',
		});
		expectAtaError(
			{
				body: (exception as AtaValidationException).getResponse(),
				status: 400,
			},
			{ code: 'ATA3001', path: '/email' },
		);
	});

	test('reads the problem+json and class-validator formats', () => {
		const run = (format: 'problem+json' | 'class-validator') =>
			caught(() =>
				validateFixture(UserDto, invalid, {
					module: { errors: { format } },
				}),
			) as AtaValidationException;

		expectAtaError(
			{ body: run('problem+json').getResponse(), status: 400 },
			{
				keyword: 'format',
				path: '/email',
			},
		);

		const classValidator = {
			body: run('class-validator').getResponse(),
			status: 400,
		};

		expect(
			expectAtaError(classValidator, { path: '/items/0/sku' }).message,
		).toBe('must be string');
		expectAtaError(classValidator, {
			message: /required property 'name'/,
			path: '',
		});
		expect(() =>
			expectAtaError(classValidator, { keyword: 'type', path: '/email' }),
		).toThrow(/no codes or keywords/);
	});

	test('fails with the errors it saw', () => {
		const exception = caught(() => validateFixture(UserDto, invalid));

		expect(() => expectAtaError(exception, { path: '/nope' })).toThrow(
			AssertionError,
		);
		expect(() =>
			expectAtaError(exception, { path: '/email', keyword: 'type' }),
		).toThrow(/Errors: \[/);
		expect(() => expectAtaError(() => 1, { path: '' })).toThrow(/returned/);
		expect(() =>
			expectAtaError({ body: {}, status: 201 }, { path: '' }),
		).toThrow(/got 201/);
		expect(() => expectAtaError('nope', { path: '' })).toThrow(
			AssertionError,
		);
	});
});
