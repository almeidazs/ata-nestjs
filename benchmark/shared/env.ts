import { readFileSync } from 'node:fs';
import { cpus, platform, release, totalmem } from 'node:os';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..', '..');

const versionOf = (name: string) => {
	const file =
		name === 'ata-nestjs'
			? join(ROOT, 'package.json')
			: join(ROOT, 'node_modules', name, 'package.json');

	return (JSON.parse(readFileSync(file, 'utf8')) as { version: string })
		.version;
};

/** Markdown lines describing the machine and the measured package versions. */
export const environment = (packages: string[]) => [
	`- CPU: ${cpus()[0]?.model.trim()} (${cpus().length} threads), ${Math.round(totalmem() / 2 ** 30)} GB RAM`,
	`- OS: ${platform()} ${release()}`,
	`- Node.js ${process.version}`,
	`- ${[...new Set(['@nestjs/core', '@nestjs/platform-express', ...packages])]
		.map((name) => `${name}@${versionOf(name)}`)
		.join(', ')}`,
];

export const RESULTS_DIR = join(ROOT, 'benchmark', 'results');
