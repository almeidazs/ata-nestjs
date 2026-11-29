import type { AtaSource } from './options';

/** One validation failure, as sent in the `errors` array of the 400 response. */
export interface AtaError {
	/** Stable ata error code, e.g. `ATA3009`; see https://ata-validator.com/e/ATA3009. */
	code: string;
	/** JSON Pointer to the failing value, e.g. `/email`. Single-field paths start with the field name. */
	path: string;
	/** Human-readable message, e.g. `must match format "email"`. */
	message: string;
	/** JSON Schema keyword that failed, e.g. `format`, `required`, `additionalProperties`. */
	keyword: string;
}

/** Where a validation failure happened; passed to {@link AtaExceptionFactory}. */
export interface AtaErrorMeta {
	/** Request source that was validated. */
	type: AtaSource;
	/** Field name when a single field was validated, e.g. `id` in `@Param('id', schema)`. */
	field?: string;
	/** `AtaDTO` class of the parameter, when the global pipe validated it. */
	metatype?: unknown;
}

/**
 * Builds the exception thrown on invalid input, replacing `AtaValidationException`.
 * Whatever it returns is thrown.
 *
 * @example
 * ```ts
 * AtaModule.forRoot({
 * 	errors: {
 * 		exceptionFactory: (errors, { type }) =>
 * 			new UnprocessableEntityException({ errors, source: type }),
 * 	},
 * });
 * ```
 */
export type AtaExceptionFactory = (
	errors: AtaError[],
	meta: AtaErrorMeta,
) => unknown;

/**
 * Shape of the 400 response body.
 *
 * - `'ata'`: `{ statusCode: 400, error: 'Bad Request', message: 'Validation failed', errors: AtaError[] }`.
 * - `'problem+json'`: RFC 9457 `{ type, title, status, detail, instance, errors }`, served as
 *   `application/problem+json`.
 * - `'class-validator'`: `{ statusCode: 400, message: string[], error: 'Bad Request' }`, like Nest's `ValidationPipe`,
 *   with messages such as `items.0.sku must match pattern "^SKU"`; eases migrating clients.
 */
export type AtaErrorFormat = 'ata' | 'problem+json' | 'class-validator';
