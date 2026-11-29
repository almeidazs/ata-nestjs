/**
 * Cost of the validation pipe alone: `pipe.transform(input, metadata)` as Nest calls it, per scenario and contender.
 * Each measurement runs in its own child process, so JIT state and GC pressure never leak between contenders,
 * and the whole matrix repeats `BENCH_ROUNDS` times in a rotated order; the report takes the median.
 *
 * bun run bench
 */
import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { CONTENDERS, contender as findContender } from './contenders';
import { metadataFor } from './shared/contender';
import {
	environment,
	measureOptions,
	positiveIntegerEnv,
	RESULTS_DIR,
	resultFile,
} from './shared/env';
import { SCENARIOS } from './shared/scenarios';
import { measure, median } from './shared/stats';
import { formatNumber, table } from './shared/table';
import { verify } from './verify';

const ROUNDS = positiveIntegerEnv('BENCH_ROUNDS', 3);
const OPTIONS = measureOptions();

const child = async (name: string, scenarioId: string) => {
	const contender = findContender(name);
	const scenario = SCENARIOS.find((item) => item.id === scenarioId)!;
	const pipe = contender.pipe();
	const metadata = metadataFor(contender, scenario);
	const { input } = scenario;

	process.stdout.write(
		String(await measure(() => pipe.transform(input(), metadata), OPTIONS)),
	);
};

const main = async () => {
	await verify();

	const results = new Map<string, number[]>();
	const key = (contender: string, scenario: string) =>
		`${contender}\u0000${scenario}`;

	for (let round = 0; round < ROUNDS; round++) {
		for (const scenario of SCENARIOS) {
			// Rotate the order each round so no contender always runs first or last.
			const order = CONTENDERS.map(
				(_, i) => CONTENDERS[(i + round) % CONTENDERS.length]!,
			);

			for (const contender of order) {
				const ns = Number(
					execFileSync(
						process.execPath,
						[__filename, 'child', contender.name, scenario.id],
						{
							encoding: 'utf8',
						},
					),
				);

				results.set(key(contender.name, scenario.id), [
					...(results.get(key(contender.name, scenario.id)) ?? []),
					ns,
				]);
				process.stderr.write(
					`round ${round + 1}/${ROUNDS} ${scenario.id} ${contender.name}: ${ns.toFixed(0)} ns\n`,
				);
			}
		}
	}

	const sections = SCENARIOS.map((scenario) => {
		const ata = median(results.get(key('ata-nestjs', scenario.id))!);
		const rows = CONTENDERS.map((contender) => {
			const rounds = results.get(key(contender.name, scenario.id))!;
			const ns = median(rounds);
			const versus =
				contender.name === 'ata-nestjs' ||
				contender.name === 'no validation'
					? ''
					: ns >= ata
						? `${formatNumber(ns / ata, 1)}x slower`
						: `${formatNumber(ata / ns, 1)}x faster`;

			return [
				contender.name,
				formatNumber(ns),
				`${formatNumber(Math.min(...rounds))}–${formatNumber(Math.max(...rounds))}`,
				formatNumber(1e9 / ns),
				versus,
			];
		});

		return `### ${scenario.title}\n\n${table(['Contender', 'ns/op', 'round range (ns/op)', 'ops/s', 'vs ata-nestjs'], rows)}`;
	});

	const report = [
		'# Pipe benchmark',
		'',
		'`pipe.transform(input, metadata)` as Nest calls it, median of ' +
			`${ROUNDS} rounds x ${OPTIONS.samples} samples of ${OPTIONS.sampleMs} ms, after ${OPTIONS.warmupMs} ms warmup, ` +
			'one child process per measurement using the reported runtime. ' +
			'"no validation" is the harness floor: building the input and awaiting the call. ' +
			'Round range shows the fastest and slowest round; small differences within that spread may be noise.',
		'',
		...environment(CONTENDERS.flatMap((item) => item.packages)),
		'',
		...sections.flatMap((section) => [section, '']),
	].join('\n');

	mkdirSync(RESULTS_DIR, { recursive: true });
	writeFileSync(join(RESULTS_DIR, resultFile('pipes')), report);
	console.log(report);
};

const [mode, name, scenario] = process.argv.slice(2);

if (mode === 'child') {
	void child(name!, scenario!);
} else {
	main().catch((error: Error) => {
		console.error(error.message);
		process.exit(1);
	});
}
