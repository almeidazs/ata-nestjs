import type { AtaSource, AtaValidationOptions } from './types/options';

export const ATA_OPTIONS = Symbol('ATA_OPTIONS');

export const ATA_SCHEMA = Symbol.for('ata-nestjs/schema');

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
