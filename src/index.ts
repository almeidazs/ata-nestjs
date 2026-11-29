/** Your current version of [ata-nestjs](https://www.npmjs.com/package/ata-nestjs) */
export const version = '0.1.0';

// `t`, `defineSchema` and `Infer` keep ata-validator's own documentation.
export { defineSchema, type Infer } from 'ata-validator';
export { t } from 'ata-validator/t';

export { ATA_OPTIONS } from './constants';
export {
	AtaBody,
	AtaHeaders,
	AtaParam,
	AtaQuery,
	Body,
	Headers,
	Param,
	Query,
} from './decorators/params';
export { AtaDTO, type AtaDTOClass, dto } from './dto/ata-dto';
export {
	IntersectionType,
	OmitType,
	PartialType,
	PickType,
} from './dto/mapped-types';
export {
	AtaEnvError,
	type AtaEnvIssue,
	type AtaEnvOptions,
	env,
} from './env/env';
export { AtaProblemFilter } from './errors/problem.filter';
export { AtaValidationException } from './errors/validation.exception';
export { AtaModule } from './module/ata.module';
export { AtaPipe } from './pipes/ata.pipe';
export { AtaGlobalPipe } from './pipes/global.pipe';
export { type AtaReportRow, AtaReporter } from './report/reporter';
export { ATA_RETURNS, Returns } from './response/returns';
export type { AtaParamDecorator } from './types/decorators';
export type { AtaInfer } from './types/infer';
export type {
	AtaError,
	AtaErrorFormat,
	AtaErrorMeta,
	AtaExceptionFactory,
} from './types/errors';
export type {
	AtaModuleOptions,
	AtaReturnsOptions,
	AtaSource,
	AtaValidationOptions,
} from './types/options';
