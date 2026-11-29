import type { AtaSource, AtaValidationOptions } from './types/options';

/**
 * Injection token for the `AtaModuleOptions` given to `AtaModule.forRoot` / `forRootAsync`.
 *
 * @example
 * ```ts
 * constructor(@Inject(ATA_OPTIONS) private readonly options: AtaModuleOptions) {}
 * ```
 */
export const ATA_OPTIONS = Symbol('ATA_OPTIONS');

/** Static key under which an `AtaDTO` class stores its schema. */
export const ATA_SCHEMA = Symbol.for('ata-nestjs/schema');

/** Static info an `AtaPipe` class carries for the bootstrap report: schema, source and field. */
export const ATA_PIPE = Symbol.for('ata-nestjs/pipe');

/** Marks a schema node made by `dto()` with the class its value becomes an instance of. */
export const ATA_CLASS = Symbol.for('ata-nestjs/class');

/** Marks the stand-in parameter type of an `AtaDTO` parameter that has its own inline schema; the global pipe skips it. */
export const ATA_INLINE = Symbol.for('ata-nestjs/inline');

/** Validation options used when neither the decorator nor the module sets one. */
export const LIB_DEFAULTS: Record<AtaSource, Required<AtaValidationOptions>> = {
	body: {
		coerce: false,
		additional: 'strip',
		arrayFromSingle: false,
		errors: 'all',
	},
	query: {
		coerce: true,
		additional: 'reject',
		arrayFromSingle: true,
		errors: 'all',
	},
	params: {
		coerce: true,
		additional: 'allow',
		arrayFromSingle: false,
		errors: 'all',
	},
	headers: {
		coerce: true,
		additional: 'allow',
		arrayFromSingle: false,
		errors: 'all',
	},
};
