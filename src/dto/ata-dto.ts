import type { Infer } from 'ata-validator';

import { ATA_SCHEMA } from '../constants';

/** Class whose instance type is `Infer<S>`; validated by the global pipe. */
export const AtaDTO = <const S extends object>(schema: S) => {
	abstract class Dto {
		static readonly schema = schema;
		static readonly [ATA_SCHEMA] = schema;
	}

	return Dto as unknown as { new (): Infer<S>; readonly schema: S };
};
