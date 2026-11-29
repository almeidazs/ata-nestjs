import type { Contender } from '../shared/contender';
import { ataNestjs } from './ata-nestjs';
import { classValidator } from './class-validator';
import { nestjsZod } from './nestjs-zod';

class Unvalidated {}

/** Upper bound: what the same app costs with no validation at all. */
export const baseline: Contender = {
	name: 'no validation',
	packages: [],
	pipe: () => ({ transform: (value: unknown) => value }),
	types: {
		'create-order': Unvalidated,
		'create-user': Unvalidated,
		'find-user': Unvalidated,
		'list-users': Unvalidated,
	},
};

export const CONTENDERS: Contender[] = [
	ataNestjs,
	classValidator,
	nestjsZod,
	baseline,
];

export const contender = (name: string) => {
	const found = CONTENDERS.find((item) => item.name === name);

	if (!found) throw new Error(`Unknown contender: ${name}`);

	return found;
};
