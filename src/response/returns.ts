import {
	applyDecorators,
	type CallHandler,
	type ExecutionContext,
	Inject,
	Injectable,
	InternalServerErrorException,
	Logger,
	type NestInterceptor,
	Optional,
	SetMetadata,
	StreamableFile,
	UseInterceptors,
} from '@nestjs/common';
import { Validator, type ValidationError } from 'ata-validator';
import { map } from 'rxjs';

import { ATA_OPTIONS, ATA_SCHEMA } from '../constants';
import { createCopier } from '../core/copy';
import { unstrippedPaths } from '../core/shape';
import type { Schema } from '../types/compile';
import type { AtaError } from '../types/errors';
import type { AtaModuleOptions, AtaReturnsOptions } from '../types/options';

/** Metadata key holding the `@Returns` schema of a handler, for tools such as OpenAPI generators. */
export const ATA_RETURNS = Symbol.for('ata-nestjs/returns');

const logger = new Logger('AtaReturns');

/** Bodies that are not JSON (files, buffers, streams) and empty ones: sent as they are. Primitives are validated. */
const isRaw = (value: unknown) =>
	value === undefined ||
	value === null ||
	(typeof value === 'object' &&
		(value instanceof StreamableFile ||
			ArrayBuffer.isView(value) ||
			value instanceof ArrayBuffer ||
			typeof (value as { pipe?: unknown }).pipe === 'function'));

const shouldValidate = (policy: AtaReturnsOptions['validate']) =>
	policy === 'dev' ? process.env.NODE_ENV !== 'production' : policy === true;

/**
 * Declares the response of a handler. Properties the schema does not declare are removed at every depth, with
 * the same generated copy as `additional: 'strip'`, so internal fields (password hashes, foreign keys) do not leak.
 * Subtrees behind `$ref`, `anyOf`, `oneOf`, `allOf`, `not`, `if` or `patternProperties` are not stripped; the
 * interceptor warns about them at bootstrap.
 *
 * Outside production (`validate: 'dev'`, the default) the response is also validated, in its JSON form (`Date` as an
 * ISO string, `toJSON` applied): a mismatch answers 500 with the errors and is logged, so a contract drift shows up
 * in development and tests instead of in clients. `StreamableFile`, buffers, streams, `null` and `undefined` pass
 * untouched.
 *
 * @param schema JSON Schema built with `t` or `defineSchema`, or an `AtaDTO` class.
 * @param options Overrides `AtaModule.forRoot({ returns })` for this handler.
 *
 * @example
 * ```ts
 * @Get(':id')
 * @Returns(PublicUser)
 * find(@Param('id') id: string) {
 * 	return this.users.find(id); // `passwordHash` is dropped
 * }
 * ```
 */
export const Returns = (
	schema: object | { readonly schema: object },
	options?: AtaReturnsOptions,
) => {
	const resolved =
		(schema as { [ATA_SCHEMA]?: object })[ATA_SCHEMA] ?? (schema as object);

	@Injectable()
	class ReturnsInterceptor implements NestInterceptor {
		private readonly copy;
		private readonly validator;
		private readonly strip;

		constructor(
			@Optional() @Inject(ATA_OPTIONS) module?: AtaModuleOptions,
		) {
			this.copy = createCopier(resolved as Schema, { mode: 'strip' });
			const copy = this.copy;
			// map's operator is reusable: its subscription state is created per subscription. The production path
			// needs no request context, so keep its projector and operator rather than allocating both per response.
			this.strip = map((value: unknown) =>
				isRaw(value) ? value : copy ? copy(value) : value,
			);

			const unstripped = unstrippedPaths(resolved);

			if (unstripped.length) {
				logger.warn(
					`@Returns keeps undeclared fields under ${unstripped.join(', ')}: $ref, anyOf, oneOf, allOf, not, if ` +
						'and patternProperties are not stripped. Inline those schemas, or close them with ' +
						'additionalProperties: false, so internal fields cannot leak.',
				);
			}
			this.validator = shouldValidate(
				options?.validate ?? module?.returns?.validate ?? 'dev',
			)
				? new Validator(resolved, {
						formats: module?.formats,
						schemas: module?.schemas,
						useDefaults: false,
					})
				: undefined;
		}

		intercept(context: ExecutionContext, next: CallHandler) {
			const { copy, validator } = this;
			if (!validator) return next.handle().pipe(this.strip);

			return next.handle().pipe(
				map((value: unknown) => {
					if (isRaw(value)) return value;

					const out = copy ? copy(value) : value;

					if (validator) check(validator, out, context);

					return out;
				}),
			);
		}
	}

	return applyDecorators(
		SetMetadata(ATA_RETURNS, resolved),
		UseInterceptors(ReturnsInterceptor),
	);
};

const check = (
	validator: Validator,
	out: unknown,
	context: ExecutionContext,
) => {
	// The contract is the JSON the client receives, not the objects the handler returned.
	const result = validator.validate(JSON.parse(JSON.stringify(out)));

	if (result.valid) return;

	const errors: AtaError[] = result.errors.map((error: ValidationError) => {
		const rich = error as ValidationError & {
			code?: string;
			path?: string;
		};

		return {
			code: rich.code ?? '',
			keyword: error.keyword,
			message: error.message,
			path: rich.path ?? error.instancePath,
		};
	});
	const route = `${context.getClass().name}.${context.getHandler().name}`;

	logger.error(
		`${route} returned a response that does not match its @Returns schema: ${errors
			.map((error) => `${error.path || '/'} ${error.message}`)
			.join('; ')}`,
	);

	throw new InternalServerErrorException({
		statusCode: 500,
		error: 'Internal Server Error',
		message: 'Response does not match @Returns schema',
		errors,
	});
};
