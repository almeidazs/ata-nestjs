import { BadRequestException } from '@nestjs/common';

import type { AtaError } from '../types/errors';

export class AtaValidationException extends BadRequestException {
	constructor(readonly errors: AtaError[]) {
		super({
			statusCode: 400,
			error: 'Bad Request',
			message: 'Validation failed',
			errors,
		});
	}
}
