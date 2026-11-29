import { LIB_DEFAULTS } from '../constants';
import type {
	AtaModuleOptions,
	AtaSource,
	AtaValidationOptions,
} from '../types/options';

export const resolveOptions = (
	source: AtaSource,
	module: AtaModuleOptions | undefined,
	route: AtaValidationOptions | undefined,
): Required<AtaValidationOptions> => ({
	...LIB_DEFAULTS[source],
	...module?.defaults?.[source],
	...route,
});
