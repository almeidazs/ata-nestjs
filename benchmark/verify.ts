/**
 * Parity check: every contender must return the expected value for valid input and reject invalid input,
 * through its pipe and over HTTP. A benchmark of validators that do different work measures nothing.
 *
 * bun run bench:verify
 */
import 'reflect-metadata';
import { deepStrictEqual } from 'node:assert';

import { baseline, CONTENDERS } from './contenders';
import { createApp } from './shared/app';
import { metadataFor } from './shared/contender';
import { SCENARIOS } from './shared/scenarios';

const plain = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

export const verify = async () => {
	const failures: string[] = [];

	for (const contender of CONTENDERS.filter((item) => item !== baseline)) {
		const pipe = contender.pipe();
		const app = await createApp(contender);

		await app.listen(0, '127.0.0.1');

		const url = await app.getUrl();

		for (const scenario of SCENARIOS) {
			const label = `${contender.name} / ${scenario.id}`;
			let output: unknown;
			let rejected = false;

			try {
				output = await pipe.transform(
					scenario.input(),
					metadataFor(contender, scenario),
				);
			} catch {
				rejected = true;
			}

			const { body, method, path } = scenario.request;
			const response = await fetch(url + path, {
				body: body === undefined ? undefined : JSON.stringify(body),
				headers: { 'content-type': 'application/json' },
				method,
			});
			const responseBody = (await response.json()) as unknown;

			try {
				if (scenario.expected === undefined) {
					if (!rejected)
						throw new Error('pipe accepted invalid input');
					if (response.status !== 400)
						throw new Error(
							`HTTP ${response.status}, expected 400`,
						);
				} else {
					if (rejected) throw new Error('pipe rejected valid input');
					deepStrictEqual(plain(output), scenario.expected);
					if (response.status >= 300)
						throw new Error(`HTTP ${response.status}`);
					deepStrictEqual(responseBody, scenario.expected);
				}
			} catch (error) {
				failures.push(`${label}: ${(error as Error).message}`);
			}
		}

		await app.close();
	}

	if (failures.length) {
		throw new Error(
			`Contenders do not do the same work:\n- ${failures.join('\n- ')}`,
		);
	}
};

if (require.main === module) {
	verify().then(
		() =>
			console.log(
				`Parity OK: ${CONTENDERS.length - 1} contenders x ${SCENARIOS.length} scenarios, pipe and HTTP.`,
			),
		(error: Error) => {
			console.error(error.message);
			process.exit(1);
		},
	);
}
