/**
 * Requests per second through a real NestJS app (Express adapter), per scenario and contender.
 * Each contender runs in its own server process; autocannon drives it from this process.
 * Load generator and server share the machine, so compare contenders, not absolute numbers.
 *
 * bun run bench:http
 * BENCH_DURATION=10 BENCH_CONNECTIONS=100 BENCH_ROUNDS=3 bun run bench:http
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import autocannon from 'autocannon';

import { baseline, CONTENDERS } from './contenders';
import {
	environment,
	nonNegativeIntegerEnv,
	positiveIntegerEnv,
	RESULTS_DIR,
	resultFile,
} from './shared/env';
import { type Scenario, SCENARIOS } from './shared/scenarios';
import { median } from './shared/stats';
import { formatNumber, table } from './shared/table';
import { verify } from './verify';

const DURATION = positiveIntegerEnv('BENCH_DURATION', 4);
const WARMUP = nonNegativeIntegerEnv('BENCH_WARMUP', 1);
const CONNECTIONS = positiveIntegerEnv('BENCH_CONNECTIONS', 50);
// One round is not enough: run to run, the same server varies by ~5%, and position in the order matters.
const ROUNDS = positiveIntegerEnv('BENCH_ROUNDS', 3);

interface Sample {
	rps: number;
	p50: number;
	p99: number;
}

const start = (name: string) =>
	new Promise<{ server: ChildProcess; port: number }>((resolve, reject) => {
		const server = spawn(
			process.execPath,
			[join(__dirname, 'server.js'), name],
			{
				stdio: ['ignore', 'pipe', 'inherit'],
			},
		);

		server.stdout!.on('data', (chunk: Buffer) => {
			const match = /READY (\d+)/.exec(chunk.toString());

			if (match) resolve({ port: Number(match[1]), server });
		});
		server.once('exit', (code) =>
			reject(new Error(`${name} server exited with ${code}`)),
		);
	});

const load = async (
	port: number,
	scenario: Scenario,
	duration: number,
	validates: boolean,
) => {
	const { body, method, path } = scenario.request;
	const result = await autocannon({
		body: body === undefined ? undefined : JSON.stringify(body),
		connections: CONNECTIONS,
		duration,
		headers: { 'content-type': 'application/json' },
		method,
		url: `http://127.0.0.1:${port}${path}`,
	});
	// Without validation, invalid input is accepted like any other.
	const expectedErrors = validates && scenario.expected === undefined;

	if (
		result.errors ||
		result.timeouts ||
		(expectedErrors ? result['2xx'] : result.non2xx)
	) {
		throw new Error(
			`${scenario.id}: unexpected responses (2xx ${result['2xx']}, non-2xx ${result.non2xx}, errors ${result.errors})`,
		);
	}

	return {
		p50: result.latency.p50,
		p99: result.latency.p99,
		rps: result.requests.average,
	};
};

const main = async () => {
	await verify();

	const samples = new Map<string, Sample[]>();
	const key = (contender: string, scenario: string) =>
		`${contender}\u0000${scenario}`;

	for (let round = 0; round < ROUNDS; round++) {
		const order = CONTENDERS.map(
			(_, i) => CONTENDERS[(i + round) % CONTENDERS.length]!,
		);

		for (const contender of order) {
			const { port, server } = await start(contender.name);

			try {
				for (const scenario of SCENARIOS) {
					if (WARMUP > 0)
						await load(
							port,
							scenario,
							WARMUP,
							contender !== baseline,
						);

					const sample = await load(
						port,
						scenario,
						DURATION,
						contender !== baseline,
					);
					const id = key(contender.name, scenario.id);

					samples.set(id, [...(samples.get(id) ?? []), sample]);
					process.stderr.write(
						`round ${round + 1}/${ROUNDS} ${contender.name} ${scenario.id}: ${formatNumber(sample.rps)} req/s\n`,
					);
				}
			} finally {
				server.removeAllListeners('exit');
				server.kill();
			}
		}
	}

	const sections = SCENARIOS.map((scenario) => {
		const of = (name: string) => samples.get(key(name, scenario.id))!;
		const ata = median(of('ata-nestjs').map((sample) => sample.rps));
		const rows = CONTENDERS.map((contender) => {
			const list = of(contender.name);
			const all = list.map((sample) => sample.rps);
			const rps = median(all);

			return [
				contender.name,
				formatNumber(rps),
				`${formatNumber(Math.min(...all))}–${formatNumber(Math.max(...all))}`,
				`${formatNumber(median(list.map((sample) => sample.p50)))} ms`,
				`${formatNumber(median(list.map((sample) => sample.p99)))} ms`,
				contender.name === 'ata-nestjs'
					? ''
					: `${formatNumber(rps / ata, 2)}x`,
			];
		});

		return `### ${scenario.title}\n\n${table(['Contender', 'req/s', 'range', 'p50', 'p99', 'vs ata-nestjs'], rows)}`;
	});

	const report = [
		'# HTTP benchmark',
		'',
		`NestJS on Express, ${CONNECTIONS} connections, ${WARMUP} s warmup + ${DURATION} s per scenario, ` +
			`median of ${ROUNDS} rounds in rotated order; "range" is the slowest and fastest round. ` +
			'Handlers echo the validated value. Differences inside the range are noise.',
		'',
		...environment(CONTENDERS.flatMap((item) => item.packages)),
		'',
		...sections.flatMap((section) => [section, '']),
	].join('\n');

	mkdirSync(RESULTS_DIR, { recursive: true });
	writeFileSync(join(RESULTS_DIR, resultFile('http')), report);
	console.log(report);
};

main().catch((error: Error) => {
	console.error(error.message);
	process.exit(1);
});
