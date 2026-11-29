import {
	type ArgumentsHost,
	Catch,
	type ExceptionFilter,
} from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { throwError } from 'rxjs';

import { AtaValidationException } from './validation.exception';

/**
 * Serves `'problem+json'` validation errors as RFC 9457 requires: `application/problem+json` and `instance` set to the
 * request path. Registered by `AtaModule` when `errors.format` is `'problem+json'`; other exceptions never reach it.
 */
@Catch(AtaValidationException)
export class AtaProblemFilter implements ExceptionFilter {
	constructor(private readonly adapterHost: HttpAdapterHost) {}

	catch(exception: AtaValidationException, host: ArgumentsHost) {
		const type = host.getType();

		// The filter is global, so it also sees microservice and gateway handlers: answer the way Nest's own
		// filters do there, with the problem body, instead of reaching for an HTTP response that does not exist.
		if (type === 'rpc') return throwError(() => exception.getResponse());

		if (type === 'ws') {
			host.switchToWs()
				.getClient<{ emit?: (event: string, data: unknown) => void }>()
				.emit?.('exception', exception.getResponse());

			return;
		}

		const { httpAdapter } = this.adapterHost;
		const http = host.switchToHttp();
		const response = http.getResponse();
		const body = {
			...(exception.getResponse() as object),
			instance: httpAdapter.getRequestUrl(http.getRequest()),
		};

		httpAdapter.setHeader(
			response,
			'content-type',
			'application/problem+json',
		);
		// A string body keeps the content type: some adapters reset it when serializing an object.
		httpAdapter.reply(
			response,
			JSON.stringify(body),
			exception.getStatus(),
		);
	}
}

class NeverThrown {}

/** Stands in for `AtaProblemFilter` when the format is not `'problem+json'`: it catches nothing. */
@Catch(NeverThrown)
export class AtaInertFilter implements ExceptionFilter {
	catch() {}
}
