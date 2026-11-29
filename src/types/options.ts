import type { FormatChecker } from 'ata-validator';

import type { AtaExceptionFactory } from './errors';

export type AtaSource = 'body' | 'query' | 'params' | 'headers';

export interface AtaValidationOptions {
	/** Coerce strings into the schema's primitive types (`"42"` -> `42`). */
	coerce?: boolean;
	/** What to do with root properties the schema does not declare. */
	additional?: 'allow' | 'strip' | 'reject';
	/** Wrap a single value into an array for root properties typed as array. */
	arrayFromSingle?: boolean;
	/** How much error detail the 400 response carries. */
	errors?: 'all' | 'first' | 'none';
}

export interface AtaModuleOptions {
	defaults?: Partial<Record<AtaSource, AtaValidationOptions>>;
	errors?: { format?: 'ata'; exceptionFactory?: AtaExceptionFactory };
	schemas?: Record<string, object> | object[];
	formats?: Record<string, FormatChecker>;
}
