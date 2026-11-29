import { describe, expect, test } from 'vitest';

import { AtaEnvError, defineSchema, env, t } from '../../src/index';

const Env = t.object({
	DATABASE_URL: t.string({ format: 'uri' }),
	DEBUG: t.optional(t.boolean()),
	HOSTS: t.optional(t.array(t.string())),
	PORT: defineSchema({ default: 3000, type: 'integer' }),
	PORTS: t.optional(t.array(t.integer())),
	SECRET: t.string({ minLength: 32 }),
});

const valid = {
	DATABASE_URL: 'postgres://localhost/db',
	SECRET: 'x'.repeat(32),
};

const failure = (fn: () => unknown) => {
	try {
		fn();
	} catch (error) {
		return error as AtaEnvError;
	}

	throw new Error('expected AtaEnvError');
};

describe('env()', () => {
	test('coerces, fills defaults and keeps only declared variables', () => {
		expect(
			env(Env)({
				...valid,
				DEBUG: '1',
				HOME: '/root',
				PATH: '/bin',
				PORTS: '80, 443',
			}),
		).toEqual({ ...valid, DEBUG: true, PORT: 3000, PORTS: [80, 443] });
	});

	test('an empty string counts as unset', () => {
		expect(env(Env)({ ...valid, DEBUG: '', PORT: '' })).toEqual({
			...valid,
			PORT: 3000,
		});
	});

	test('splits arrays on a custom separator', () => {
		expect(
			env(Env, { separator: ';' })({ ...valid, HOSTS: 'a ; b' }).HOSTS,
		).toEqual(['a', 'b']);
	});

	test('keeps values that already have the right type', () => {
		expect(env(Env)({ ...valid, HOSTS: ['x'], PORT: 8080 })).toMatchObject({
			HOSTS: ['x'],
			PORT: 8080,
		});
	});

	test('lists every invalid variable without printing values', () => {
		const error = failure(() =>
			env(Env)({
				DATABASE_URL: 'not a uri',
				PORT: 'eighty',
				SECRET: 'hunter2',
			}),
		);

		expect(error).toBeInstanceOf(AtaEnvError);
		expect(error.issues.map((issue) => issue.name).sort()).toEqual([
			'DATABASE_URL',
			'PORT',
			'SECRET',
		]);
		expect(error.message).toMatch(/^Invalid environment variables:\n {2}/);
		expect(error.message).not.toContain('hunter2');
		expect(error.message).not.toContain('not a uri');
		expect(error.message).not.toContain('eighty');
	});

	test('names a missing variable', () => {
		expect(
			failure(() => env(Env)({ SECRET: 'x'.repeat(32) })).issues,
		).toEqual([expect.objectContaining({ name: 'DATABASE_URL' })]);
	});
});
