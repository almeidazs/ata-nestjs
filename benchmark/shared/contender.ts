import type { PipeTransform, Type } from '@nestjs/common';

import type { ScenarioId } from './scenarios';

/** One validation library, wired the way its docs recommend for NestJS: DTO classes and a global pipe. */
export interface Contender {
	name: string;
	/** Packages whose installed versions go in the report. */
	packages: string[];
	/** The global pipe; the pipe benchmark calls it directly, the HTTP benchmark registers it. */
	pipe: () => PipeTransform;
	/** Parameter type per scenario, i.e. the `metatype` Nest hands to the pipe. */
	types: Record<Exclude<ScenarioId, 'invalid-user'>, Type>;
}

/** The `ArgumentMetadata` Nest builds for the scenario's parameter. */
export const metadataFor = (
	contender: Contender,
	scenario: { id: ScenarioId; source: 'body' | 'query' | 'param' },
) => ({
	data: undefined,
	metatype:
		contender.types[
			scenario.id === 'invalid-user' ? 'create-user' : scenario.id
		],
	type: scenario.source,
});
