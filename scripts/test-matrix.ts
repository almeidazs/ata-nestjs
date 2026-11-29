/**
 * Runs the whole suite on every supported combination, in parallel:
 * Nest 10 and 11 x Express and Fastify x Node.js and Bun.
 *
 * Nest 11 comes from the project's own dependencies; Nest 10 from tests/compat/nest10, installed on first use.
 *
 * bun run test:matrix
 */
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const NEST10 = join(ROOT, 'tests', 'compat', 'nest10');

interface Combination {
	nest: '10' | '11';
	adapter: 'express' | 'fastify';
	runtime: 'node' | 'bun';
}

const combinations: Combination[] = (['11', '10'] as const).flatMap((nest) =>
	(['express', 'fastify'] as const).flatMap((adapter) =>
		(['node', 'bun'] as const).map((runtime) => ({
			adapter,
			nest,
			runtime,
		})),
	),
);

if (!existsSync(join(NEST10, 'node_modules'))) {
	console.log('Installing Nest 10 into tests/compat/nest10...');

	const install = Bun.spawnSync(['bun', 'install', '--frozen-lockfile'], {
		cwd: NEST10,
		stdio: ['ignore', 'inherit', 'inherit'],
	});

	if (install.exitCode !== 0) process.exit(install.exitCode ?? 1);
}

// Every combination runs at once: split the cores between them, or 8 suites x all cores oversubscribe the CPU and
// the heavier tests time out.
const WORKERS = Math.max(
	1,
	Math.floor(availableParallelism() / combinations.length),
);

const run = async ({ adapter, nest, runtime }: Combination) => {
	const vitest = [
		'vitest',
		'run',
		'--reporter=dot',
		`--maxWorkers=${WORKERS}`,
	];
	const started = performance.now();
	const child = Bun.spawn(
		runtime === 'bun'
			? ['bun', '--bun', ...vitest]
			: [
					'node',
					join(ROOT, 'node_modules', '.bin', 'vitest'),
					...vitest.slice(1),
				],
		{
			cwd: ROOT,
			env: {
				...process.env,
				ADAPTER: adapter,
				NO_COLOR: '1',
				NEST_MAJOR: nest,
				...(nest === '10'
					? { NEST_DIR: join(NEST10, 'node_modules') }
					: {}),
			},
			stderr: 'pipe',
			stdout: 'pipe',
		},
	);
	const output =
		(await new Response(child.stdout).text()) +
		(await new Response(child.stderr).text());
	const code = await child.exited;
	const tests = /Tests\s+(.+?)\s*$/m.exec(output)?.[1] ?? '?';

	return { code, ms: performance.now() - started, output, tests };
};

const started = performance.now();
const results = await Promise.all(
	combinations.map(async (combination) => ({
		combination,
		...(await run(combination)),
	})),
);

for (const { code, combination, ms, tests } of results) {
	const label = `Nest ${combination.nest} + ${combination.adapter.padEnd(7)} on ${combination.runtime.padEnd(4)}`;

	console.log(
		`${code === 0 ? 'PASS' : 'FAIL'}  ${label}  ${tests}  (${(ms / 1000).toFixed(1)} s)`,
	);
}

const failed = results.filter((result) => result.code !== 0);

for (const { combination, output } of failed) {
	console.log(
		`\n--- Nest ${combination.nest} + ${combination.adapter} on ${combination.runtime} ---\n${output}`,
	);
}

console.log(
	`\n${results.length - failed.length}/${results.length} combinations passed in ${((performance.now() - started) / 1000).toFixed(1)} s`,
);
process.exit(failed.length ? 1 : 0);
