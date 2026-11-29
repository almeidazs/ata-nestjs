/**
 * `ata-nestjs/testing`: helpers for tests, independent of the test runner (vitest, jest, node:test, bun:test).
 * Failures throw `AssertionError` from `node:assert`.
 *
 * @module
 */
import { AssertionError } from 'node:assert';

import { ATA_SCHEMA } from './constants';
import { compile } from './core/compile';
import type { DtoClass } from './core/copy';
import { AtaValidationException } from './errors/validation.exception';
import type { AtaError } from './types/errors';
import type { AtaInfer } from './types/infer';
import type {
	AtaModuleOptions,
	AtaSource,
	AtaValidationOptions,
} from './types/options';

export interface ValidateFixtureOptions {
	/** Which defaults apply, as for a parameter of that source. Defaults to `'body'`. */
	source?: AtaSource;
	/** Route options, as given to the decorator. */
	options?: AtaValidationOptions;
	/** Module options, as given to `AtaModule.forRoot`. */
	module?: AtaModuleOptions;
	/** Validates a single field, as `@Query('page', schema)`. */
	field?: string;
}

type Output<S> = S extends abstract new () => infer I ? I : AtaInfer<S>;

/**
 * Validates `value` exactly as a parameter pipe would, without booting Nest: same defaults, coercion, stripping and
 * DTO instances. Returns what the handler would receive, or throws the `AtaValidationException` the request would get.
 *
 * @example
 * ```ts
 * const user = validateFixture(CreateUserDto, { name: 'Ana', email: 'ana@x.co', extra: 1 });
 * // user instanceof CreateUserDto, `extra` stripped
 *
 * const query = validateFixture(ListUsers, { page: '2' }, { source: 'query' }); // { page: 2 }
 * ```
 */
export const validateFixture = <S extends object>(
	schema: S,
	value: unknown,
	{ field, module, options, source = 'body' }: ValidateFixtureOptions = {},
): Output<S> => {
	const dto = (schema as { [ATA_SCHEMA]?: object })[ATA_SCHEMA]
		? (schema as unknown as DtoClass)
		: undefined;
	const resolved = dto
		? (schema as { [ATA_SCHEMA]: object })[ATA_SCHEMA]
		: schema;

	return compile(
		resolved,
		options,
		module,
		{ field, type: source },
		dto,
	)(value) as Output<S>;
};

/** What `expectAtaError` looks for: every given field must match one error. */
export interface ExpectedAtaError {
	/** JSON Pointer of the failing value, e.g. `/email` or `/items/0/sku`; `''` for the root. */
	path: string;
	code?: string;
	keyword?: string;
	/** Exact message, or a pattern it must match. */
	message?: string | RegExp;
}

/**
 * A response from supertest, `fetch` (once its body is read), Nest's `app.inject()`, or anything with `status` (or
 * `statusCode`) and `body`.
 */
export type ResponseLike = { body: unknown } & (
	| { status: number }
	| { statusCode: number }
);

type Found = { errors: AtaError[] } | { messages: string[] };

const describe_ = (value: unknown) => {
	try {
		return JSON.stringify(value);
	} catch {
		return String(value);
	}
};

/** The errors carried by an exception or a response body, in any of the three formats. */
const errorsOf = (body: unknown): Found | undefined => {
	if (typeof body !== 'object' || body === null) return undefined;

	const record = body as { errors?: unknown; message?: unknown };

	if (Array.isArray(record.errors))
		return { errors: record.errors as AtaError[] };
	if (Array.isArray(record.message))
		return { messages: record.message as string[] };

	return undefined;
};

const fromTarget = (target: unknown): Found => {
	if (typeof target === 'function') {
		try {
			(target as () => unknown)();
		} catch (error) {
			return fromTarget(error);
		}

		throw new AssertionError({
			message:
				'Expected the function to throw an ata validation error, but it returned',
		});
	}

	if (target instanceof AtaValidationException)
		return { errors: target.errors };

	if (
		target instanceof Error &&
		typeof (target as { getResponse?: unknown }).getResponse === 'function'
	) {
		const found = errorsOf(
			(target as unknown as { getResponse: () => unknown }).getResponse(),
		);

		if (found) return found;
	}

	// supertest and fetch give `status`; Nest's `app.inject()` (light-my-request) gives `statusCode` and a string body.
	if (
		typeof target === 'object' &&
		target !== null &&
		('status' in target || 'statusCode' in target) &&
		'body' in target
	) {
		const record = target as {
			status?: number;
			statusCode?: number;
			body: unknown;
		};
		const status = record.status ?? record.statusCode;
		let { body } = record;

		if (typeof body === 'string') {
			try {
				body = JSON.parse(body);
			} catch {
				// Not JSON: reported below as a response without validation errors.
			}
		}

		if (status !== 400) {
			throw new AssertionError({
				actual: status,
				expected: 400,
				message: `Expected a 400 validation response, got ${status}: ${describe_(body)}`,
				operator: '===',
			});
		}

		const found = errorsOf(body);

		if (found) return found;

		throw new AssertionError({
			message: `The 400 response carries no validation errors: ${describe_(body)}`,
		});
	}

	throw new AssertionError({
		message: `Expected an AtaValidationException, a function that throws one, or a 400 response; got ${describe_(target)}`,
	});
};

const messageMatches = (
	actual: string,
	expected: string | RegExp | undefined,
) =>
	expected === undefined ||
	(typeof expected === 'string'
		? actual === expected
		: expected.test(actual));

/** `/items/0/a~1b` as class-validator names it: `items.0.a/b`. */
const dotted = (path: string) =>
	path
		.split('/')
		.slice(1)
		.map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'))
		.join('.');

/**
 * Asserts that a validation failure contains an error at `path` (and, when given, with that `code`, `keyword` and
 * `message`), and returns it. Works with any test runner.
 *
 * `target` is an `AtaValidationException`, a function expected to throw one (e.g. a `validateFixture` call), or a
 * 400 response (`{ status, body }` from supertest or `fetch`) in any error format. With the `'class-validator'` format
 * only `path` and `message` can be checked: that format has no codes or keywords.
 *
 * @example
 * ```ts
 * expectAtaError(await request(app).post('/users').send({ email: 'x' }), { path: '/email', keyword: 'format' });
 *
 * expectAtaError(() => validateFixture(CreateUserDto, {}), { path: '', message: /required property 'name'/ });
 * ```
 */
export const expectAtaError = (target: unknown, expected: ExpectedAtaError) => {
	const found = fromTarget(target);

	if ('errors' in found) {
		const match = found.errors.find(
			(error) =>
				error.path === expected.path &&
				(expected.code === undefined || error.code === expected.code) &&
				(expected.keyword === undefined ||
					error.keyword === expected.keyword) &&
				messageMatches(error.message, expected.message),
		);

		if (match) return match;

		throw new AssertionError({
			actual: found.errors,
			expected,
			message: `No validation error matches ${describe_(expected)}. Errors: ${describe_(found.errors)}`,
			operator: 'includes',
		});
	}

	if (expected.code !== undefined || expected.keyword !== undefined) {
		throw new AssertionError({
			message:
				"The 'class-validator' error format has no codes or keywords: check only `path` and `message`.",
		});
	}

	const prefix = dotted(expected.path);
	const match = found.messages.find((message) => {
		// Root errors carry no path: ata's messages start with "must".
		if (!prefix) {
			return (
				message.startsWith('must ') &&
				messageMatches(message, expected.message)
			);
		}
		if (!message.startsWith(`${prefix} `)) return false;

		return messageMatches(
			message.slice(prefix.length + 1),
			expected.message,
		);
	});

	if (match !== undefined) {
		return {
			code: '',
			keyword: '',
			message: prefix ? match.slice(prefix.length + 1) : match,
			path: expected.path,
		} satisfies AtaError;
	}

	throw new AssertionError({
		actual: found.messages,
		expected,
		message: `No validation message matches ${describe_(expected)}. Messages: ${describe_(found.messages)}`,
		operator: 'includes',
	});
};
