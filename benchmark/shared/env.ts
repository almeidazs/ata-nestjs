import {
	execFileSync,
	type ExecFileSyncOptionsWithStringEncoding,
} from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus, getPriority, platform, release, totalmem } from 'node:os';
import { join } from 'node:path';

import type { MeasureOptions } from './stats';

const ROOT = join(__dirname, '..', '..', '..');

const integerEnv = (name: string, fallback: number, minimum: number) => {
	const raw = process.env[name];
	const value = raw === undefined ? fallback : Number(raw);

	if (
		raw?.trim() === '' ||
		!Number.isFinite(value) ||
		!Number.isInteger(value) ||
		value < minimum
	) {
		throw new Error(
			`${name} must be a ${minimum === 0 ? 'non-negative' : 'positive'} finite integer, got ${JSON.stringify(raw)}`,
		);
	}

	return value;
};

export const positiveIntegerEnv = (name: string, fallback: number) =>
	integerEnv(name, fallback, 1);

export const nonNegativeIntegerEnv = (name: string, fallback: number) =>
	integerEnv(name, fallback, 0);

/** Timing overrides for pipe, response and error measurements; defaults retain the full benchmark budget. */
export const measureOptions = (): MeasureOptions => ({
	sampleMs: positiveIntegerEnv('BENCH_SAMPLE_MS', 200),
	samples: positiveIntegerEnv('BENCH_SAMPLES', 10),
	warmupMs: nonNegativeIntegerEnv('BENCH_WARMUP_MS', 500),
});

const versionOf = (name: string) => {
	const file =
		name === 'ata-nestjs'
			? join(ROOT, 'package.json')
			: join(ROOT, 'node_modules', name, 'package.json');

	return (JSON.parse(readFileSync(file, 'utf8')) as { version: string })
		.version;
};

const bun = (process.versions as { bun?: string }).bun;

/** The runtime the benchmark runs on: Bun reports a Node.js `process.version` too, so check it first. */
export const RUNTIME = bun ? `Bun ${bun}` : `Node.js ${process.version}`;

/** Report file for this runtime: `pipes.md` on Node.js, `pipes.bun.md` on Bun. */
export const resultFile = (name: string) => `${name}${bun ? '.bun' : ''}.md`;

const provenance = () => {
	const lines = [`- Measured at (UTC): ${new Date().toISOString()}`];

	try {
		const options: ExecFileSyncOptionsWithStringEncoding = {
			cwd: ROOT,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
		};
		const head = execFileSync('git', ['rev-parse', 'HEAD'], options).trim();
		const dirty =
			execFileSync('git', ['status', '--porcelain'], options).trim() !==
			'';

		lines.push(`- Git HEAD: ${head}; dirty: ${dirty}`);
	} catch {
		lines.push('- Git HEAD: unknown; dirty: unknown');
	}

	try {
		const affinity = /^Cpus_allowed_list:\s*(.+)$/m
			.exec(readFileSync('/proc/self/status', 'utf8'))?.[1]
			?.trim();

		if (affinity) lines.push(`- CPU affinity: ${affinity}`);
	} catch {
		// Linux exposes affinity here; reports on other platforms omit it.
	}

	try {
		lines.push(`- Process priority: ${getPriority()}`);
	} catch {
		// Some runtimes and platforms do not expose the current process priority.
	}

	return lines;
};

/** Markdown lines describing the machine and the measured package versions. */
export const environment = (packages: string[]) => [
	...provenance(),
	`- CPU: ${cpus()[0]?.model.trim()} (${cpus().length} threads), ${Math.round(totalmem() / 2 ** 30)} GB RAM`,
	`- OS: ${platform()} ${release()}`,
	`- ${RUNTIME}`,
	`- ${[...new Set(['@nestjs/core', '@nestjs/platform-express', ...packages])]
		.map((name) => `${name}@${versionOf(name)}`)
		.join(', ')}`,
];

export const RESULTS_DIR = join(ROOT, 'benchmark', 'results');
