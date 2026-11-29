import type { AtaSource } from './options';

export interface AtaError {
	code: string;
	path: string;
	message: string;
	keyword: string;
}

export interface AtaErrorMeta {
	type: AtaSource;
	field?: string;
	metatype?: unknown;
}

export type AtaExceptionFactory = (
	errors: AtaError[],
	meta: AtaErrorMeta,
) => unknown;
