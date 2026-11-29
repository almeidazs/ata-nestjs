/**
 * Cost of serializing a response to its declared shape: an entity with internal fields at every depth, alone and as a
 * list of 20. Each contender runs the way it ships for NestJS, through the same rxjs `map` a Nest interceptor uses:
 *
 * - ata-nestjs: the `@Returns` interceptor in production mode (strip only).
 * - class-transformer: `plainToInstance(Dto, value, { excludeExtraneousValues: true })` then `instanceToPlain`,
 *   the usual way to drop undeclared fields with `@Expose`.
 * - nestjs-zod: `schema.parse(value)`, what `ZodSerializerInterceptor` does (z.object strips unknown keys).
 *
 * bun run bench:returns
 */
import 'reflect-metadata';
import { deepStrictEqual } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type {
	CallHandler,
	ExecutionContext,
	NestInterceptor,
} from '@nestjs/common';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { Returns, t } from 'ata-nestjs';
import {
	Expose,
	instanceToPlain,
	plainToInstance,
	Type,
} from 'class-transformer';
import { map, of } from 'rxjs';
import { z } from 'zod';

import {
	environment,
	measureOptions,
	positiveIntegerEnv,
	RESULTS_DIR,
	resultFile,
} from './shared/env';
import { measure, median } from './shared/stats';
import { formatNumber, table } from './shared/table';

const ROUNDS = positiveIntegerEnv('BENCH_ROUNDS', 3);
const OPTIONS = measureOptions();

class UserEntity {
	id = 1;
	name = 'Ana Souza';
	email = 'ana.souza@example.com';
	passwordHash = '$argon2id$v=19$m=65536,t=3,p=4$c2FsdA$aGFzaA';
	createdAt = '2026-01-02T03:04:05.000Z';
	deletedAt = null;
	address = {
		city: 'Rio',
		geo: { lat: -22.9, lng: -43.2 },
		street: 'Rua A',
		zip: '20000-000',
	};
	tags = [
		{ internalId: 1, label: 'admin' },
		{ internalId: 2, label: 'beta' },
		{ internalId: 3, label: 'staff' },
	];
}

const expectedUser = {
	address: { city: 'Rio', street: 'Rua A' },
	createdAt: '2026-01-02T03:04:05.000Z',
	email: 'ana.souza@example.com',
	id: 1,
	name: 'Ana Souza',
	tags: [{ label: 'admin' }, { label: 'beta' }, { label: 'staff' }],
};

const scenarios = {
	'one user': {
		expected: expectedUser,
		input: () => new UserEntity(),
		list: false,
	},
	'20 users': {
		expected: Array.from({ length: 20 }, () => expectedUser),
		input: () => Array.from({ length: 20 }, () => new UserEntity()),
		list: true,
	},
} as const;

type ScenarioName = keyof typeof scenarios;
type Serialize = (value: unknown) => unknown;

// ata-nestjs ---------------------------------------------------------------------------------------------------------

const AtaUser = t.object({
	address: t.object({ city: t.string(), street: t.string() }),
	createdAt: t.string({ format: 'date-time' }),
	email: t.string({ format: 'email' }),
	id: t.integer(),
	name: t.string(),
	tags: t.array(t.object({ label: t.string() })),
});

/** The interceptor `@Returns` attaches, built the way Nest builds it. */
const returnsInterceptor = (schema: object): NestInterceptor => {
	class Host {
		handler() {}
	}

	const descriptor = Object.getOwnPropertyDescriptor(
		Host.prototype,
		'handler',
	)!;

	Returns(schema)(Host.prototype, 'handler', descriptor);

	const [Interceptor] = Reflect.getMetadata(
		INTERCEPTORS_METADATA,
		descriptor.value,
	) as [new (options?: object) => NestInterceptor];

	return new Interceptor(undefined);
};

// class-transformer --------------------------------------------------------------------------------------------------

class AddressCT {
	@Expose() city!: string;
	@Expose() street!: string;
}

class TagCT {
	@Expose() label!: string;
}

class UserCT {
	@Expose() id!: number;
	@Expose() name!: string;
	@Expose() email!: string;
	@Expose() createdAt!: string;
	@Expose() @Type(() => AddressCT) address!: AddressCT;
	@Expose() @Type(() => TagCT) tags!: TagCT[];
}

// zod ----------------------------------------------------------------------------------------------------------------

const ZodUser = z.object({
	address: z.object({ city: z.string(), street: z.string() }),
	createdAt: z.string(),
	email: z.string(),
	id: z.number().int(),
	name: z.string(),
	tags: z.array(z.object({ label: z.string() })),
});

// --------------------------------------------------------------------------------------------------------------------

const viaInterceptor = (interceptor: NestInterceptor): Serialize => {
	const context = {} as ExecutionContext;

	return (value) => {
		let out: unknown;

		(
			interceptor.intercept(context, {
				handle: () => of(value),
			} as CallHandler) as ReturnType<CallHandler['handle']>
		).subscribe((result) => {
			out = result;
		});

		return out;
	};
};

const viaMap =
	(serialize: Serialize): Serialize =>
	(value) => {
		let out: unknown;

		of(value)
			.pipe(map(serialize))
			.subscribe((result) => {
				out = result;
			});

		return out;
	};

const contenders: Record<string, (list: boolean) => Serialize> = {
	'ata-nestjs': (list) => {
		// Production mode: strip only, as `@Returns` runs by default with NODE_ENV=production.
		process.env.NODE_ENV = 'production';

		return viaInterceptor(
			returnsInterceptor(list ? t.array(AtaUser) : AtaUser),
		);
	},
	'class-transformer': () =>
		viaMap((value) =>
			instanceToPlain(
				plainToInstance(UserCT, value, {
					excludeExtraneousValues: true,
				}),
			),
		),
	'nestjs-zod': (list) => {
		const schema = list ? z.array(ZodUser) : ZodUser;

		return viaMap((value) => schema.parse(value));
	},
	'no serialization': () => viaMap((value) => value),
};

const verify = () => {
	for (const [name, make] of Object.entries(contenders)) {
		if (name === 'no serialization') continue;

		for (const [scenario, { expected, input, list }] of Object.entries(
			scenarios,
		)) {
			const out = JSON.parse(JSON.stringify(make(list)(input())));

			try {
				deepStrictEqual(out, expected);
			} catch (error) {
				throw new Error(
					`${name} / ${scenario} does not produce the expected response:\n${error}`,
				);
			}
		}
	}
};

const main = () => {
	verify();

	const results = new Map<string, number[]>();
	const names = Object.keys(contenders);

	for (let round = 0; round < ROUNDS; round++) {
		for (const scenario of Object.keys(scenarios)) {
			const order = names.map(
				(_, i) => names[(i + round) % names.length]!,
			);

			for (const name of order) {
				const ns = Number(
					execFileSync(
						process.execPath,
						[__filename, 'child', name, scenario],
						{
							encoding: 'utf8',
						},
					),
				);
				const key = `${name}\u0000${scenario}`;

				results.set(key, [...(results.get(key) ?? []), ns]);
				process.stderr.write(
					`round ${round + 1}/${ROUNDS} ${scenario} ${name}: ${ns.toFixed(0)} ns\n`,
				);
			}
		}
	}

	const sections = Object.keys(scenarios).map((scenario) => {
		const of_ = (name: string) =>
			median(results.get(`${name}\u0000${scenario}`)!);
		const ata = of_('ata-nestjs');
		const rows = names.map((name) => {
			const rounds = results.get(`${name}\u0000${scenario}`)!;
			const ns = of_(name);
			const versus =
				name === 'ata-nestjs' || name === 'no serialization'
					? ''
					: ns >= ata
						? `${formatNumber(ns / ata, 1)}x slower`
						: `${formatNumber(ata / ns, 1)}x faster`;

			return [
				name,
				formatNumber(ns),
				`${formatNumber(Math.min(...rounds))}–${formatNumber(Math.max(...rounds))}`,
				formatNumber(1e9 / ns),
				versus,
			];
		});

		return `### ${scenario}\n\n${table(['Contender', 'ns/op', 'round range (ns/op)', 'ops/s', 'vs ata-nestjs'], rows)}`;
	});

	const report = [
		'# Response benchmark',
		'',
		'Dropping undeclared fields from an entity (internal fields at the root, in a nested object and in every array ' +
			`item), through an rxjs \`map\` as a Nest interceptor runs. Median of ${ROUNDS} rounds x ${OPTIONS.samples} ` +
			`samples of ${OPTIONS.sampleMs} ms, after ${OPTIONS.warmupMs} ms warmup, one child process per measurement ` +
			'using the reported runtime; output verified equal before measuring. ' +
			'"no serialization" is the floor: building the entity and the rxjs pipeline. ' +
			'Round range shows the fastest and slowest round; small differences within that spread may be noise.',
		'',
		...environment([
			'ata-nestjs',
			'ata-validator',
			'class-transformer',
			'nestjs-zod',
			'zod',
		]),
		'',
		...sections.flatMap((section) => [section, '']),
	].join('\n');

	mkdirSync(RESULTS_DIR, { recursive: true });
	writeFileSync(join(RESULTS_DIR, resultFile('returns')), report);
	console.log(report);
};

const [mode, name, scenario] = process.argv.slice(2);

if (mode === 'child') {
	const { input, list } = scenarios[scenario as ScenarioName];
	const serialize = contenders[name!]!(list);

	void measure(() => serialize(input()), OPTIONS).then((ns) =>
		process.stdout.write(String(ns)),
	);
} else {
	main();
}
