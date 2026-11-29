import type { FormatChecker } from 'ata-validator';

import type { AtaErrorFormat, AtaExceptionFactory } from './errors';

/** Request source a schema validates. */
export type AtaSource = 'body' | 'query' | 'params' | 'headers';

/**
 * How a value is validated. Precedence: decorator > `defaults[source]` in the module > library default.
 *
 * | Option            | body    | query    | params  | headers |
 * | ----------------- | ------- | -------- | ------- | ------- |
 * | `coerce`          | `false` | `true`   | `true`  | `true`  |
 * | `additional`      | `strip` | `reject` | `allow` | `allow` |
 * | `arrayFromSingle` | `false` | `true`   | `false` | `false` |
 * | `errors`          | `all`   | `all`    | `all`   | `all`   |
 */
export interface AtaValidationOptions {
	/** Coerce strings into the schema's primitive types (`"42"` -> `42`, `"true"` -> `true`). */
	coerce?: boolean;
	/**
	 * What to do with properties an object does not declare, at every depth: the root, nested objects, array items
	 * and tuple items. Applies to objects with `properties` that do not set `additionalProperties` or
	 * `patternProperties` themselves; objects inside `anyOf`, `oneOf`, `allOf` or behind `$ref` keep their own rules.
	 *
	 * - `'allow'`: keep them.
	 * - `'strip'`: remove them; the result is a copy, the input is not modified.
	 * - `'reject'`: fail with an `additionalProperties` error.
	 */
	additional?: 'allow' | 'strip' | 'reject';
	/** Wrap a single value into an array for root properties typed as `array` (`?tag=a` -> `{ tag: ['a'] }`). */
	arrayFromSingle?: boolean;
	/**
	 * How much error detail the 400 response carries.
	 *
	 * - `'all'`: every error.
	 * - `'first'`: only the first error; stops detailed collection early where schema error order can be preserved.
	 *   Other schemas use the original collector. The specialized collector compiles on the first rejection.
	 * - `'none'`: `errors: []`; skips error collection and, without coercion, stripping or defaults, uses ata's boolean fast path.
	 */
	errors?: 'all' | 'first' | 'none';
}

/** Options for `AtaModule.forRoot` and the factory of `AtaModule.forRootAsync`. */
export interface AtaModuleOptions {
	/** Validation options per request source; override the library defaults. */
	defaults?: Partial<Record<AtaSource, AtaValidationOptions>>;
	/** How validation failures are reported. */
	errors?: {
		/** Shape of the 400 response body; see {@link AtaErrorFormat}. Defaults to `'ata'`. */
		format?: AtaErrorFormat;
		/**
		 * `type` of a `'problem+json'` body: a URI that identifies the problem, e.g.
		 * `'https://api.example.com/problems/validation'`. Defaults to `'about:blank'`.
		 */
		problemType?: string;
		/** Replaces `AtaValidationException`; see {@link AtaExceptionFactory}. */
		exceptionFactory?: AtaExceptionFactory;
	};
	/**
	 * Logs, at bootstrap, the table of every validated value per route and the engine ata runs for it. Warnings (a
	 * schema on the slower interpreter, an `AtaDTO` parameter no global pipe validates) are logged either way.
	 */
	report?: boolean;
	/** Defaults for `@Returns`. */
	returns?: AtaReturnsOptions;
	/** Schemas available to `$ref`, by `$id`. */
	schemas?: Record<string, object> | object[];
	/** Custom `format` checkers, e.g. `{ cpf: (value) => isCpf(value) }`. */
	formats?: Record<string, FormatChecker>;
}

/** Options for `@Returns`, per handler or as `AtaModule.forRoot({ returns })`. */
export interface AtaReturnsOptions {
	/**
	 * Whether the response is validated after stripping: `true`, `false`, or `'dev'` (the default) to validate only
	 * when `NODE_ENV` is not `'production'`. Stripping always happens.
	 */
	validate?: boolean | 'dev';
}
