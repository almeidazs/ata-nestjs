import { BadRequestException } from '@nestjs/common';

import type { AtaError, AtaErrorFormat } from '../types/errors';
import { errorBody } from './format';

/**
 * Thrown on invalid input (unless `errors.exceptionFactory` is set). The response body follows `errors.format`;
 * with the default `'ata'`:
 *
 * ```json
 * { "statusCode": 400, "error": "Bad Request", "message": "Validation failed", "errors": [] }
 * ```
 */
export class AtaValidationException extends BadRequestException {
	/**
	 * @param errors The validation failures, also sent in the response.
	 * @param format Shape of the response body; see `AtaErrorFormat`.
	 * @param problemType `type` of a `'problem+json'` body.
	 */
	constructor(
		readonly errors: AtaError[],
		readonly format: AtaErrorFormat = 'ata',
		problemType = 'about:blank',
	) {
		super(errorBody(errors, format, problemType));
	}
}
