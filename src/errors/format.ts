import type { AtaError, AtaErrorFormat } from '../types/errors';

/** Decodes a JSON Pointer (`/items/0/a~1b`) into dotted segments (`items.0.a/b`), as class-validator names properties. */
const dotted = (path: string) =>
	path
		.split('/')
		.slice(1)
		.map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'))
		.join('.');

/**
 * The 400 response body for `errors` in the configured format.
 *
 * - `'ata'`: `{ statusCode, error, message, errors }`.
 * - `'problem+json'` (RFC 9457): `{ type, title, status, detail, errors }`; the filter adds `instance` and the
 *   `application/problem+json` content type.
 * - `'class-validator'`: `{ statusCode, message: string[], error }`, the shape of Nest's `ValidationPipe`.
 */
export const errorBody = (
	errors: AtaError[],
	format: AtaErrorFormat,
	problemType: string,
): object => {
	switch (format) {
		case 'problem+json':
			return {
				type: problemType,
				title: 'Bad Request',
				status: 400,
				detail: 'Validation failed',
				errors,
			};
		case 'class-validator':
			return {
				statusCode: 400,
				message: errors.map((error) => {
					const path = dotted(error.path);

					return path ? `${path} ${error.message}` : error.message;
				}),
				error: 'Bad Request',
			};
		default:
			return {
				statusCode: 400,
				error: 'Bad Request',
				message: 'Validation failed',
				errors,
			};
	}
};
