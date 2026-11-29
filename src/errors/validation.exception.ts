import { BadRequestException } from '@nestjs/common';

import type { AtaError } from '../types/errors';

/**
 * Thrown on invalid input (unless `errors.exceptionFactory` is set). Responds with:
 *
 * ```json
 * { "statusCode": 400, "error": "Bad Request", "message": "Validation failed", "errors": [] }
 * ```
 */
export class AtaValidationException extends BadRequestException {
	/** @param errors The validation failures, also sent as `errors` in the response. */
	constructor(readonly errors: AtaError[]) {
		super({
			statusCode: 400,
			error: 'Bad Request',
			message: 'Validation failed',
			errors,
		});
	}
}
