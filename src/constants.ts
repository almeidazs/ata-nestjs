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
