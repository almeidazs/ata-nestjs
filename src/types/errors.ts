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
