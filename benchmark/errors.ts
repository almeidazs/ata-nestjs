/**
 * Error-policy costs through the built package's public AtaPipe API. Each
 * policy/scenario/round runs in its own process under the invoking runtime.
 */
import 'reflect-metadata';
import { deepStrictEqual, equal, ok } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ArgumentMetadata, PipeTransform } from '@nestjs/common';
import { AtaPipe, AtaValidationException, t } from 'ata-nestjs';

import {
	environment,
	measureOptions,
	positiveIntegerEnv,
	RESULTS_DIR,
	resultFile,
	RUNTIME,
} from './shared/env';
import { measure, median } from './shared/stats';
import { formatNumber, table } from './shared/table';

const POLICIES = ['all', 'first', 'none'] as const;
type Policy = (typeof POLICIES)[number];
const ROUNDS = positiveIntegerEnv('BENCH_ROUNDS', 3);
const OPTIONS = measureOptions();
const METADATA: ArgumentMetadata = { type: 'body', metatype: Object };

const scenarios = [
	{
		id: 'flat64',
		title: '64 present fields failing minimum',
		schema: t.object(
			Object.fromEntries(
				Array.from({ length: 64 }, (_, index) => [
					`field${index}`,
					t.integer({ minimum: 1 }),
				]),
			),
		),
		input: Object.fromEntries(
			Array.from({ length: 64 }, (_, index) => [`field${index}`, 0]),
		),
		errors: 64,
		note: 'Eligible for bounded first-error collection; all fields are present.',
	},
	{
		id: 'nested128',
		title: '64 nested rows, two failures per row',
		schema: t.object({
			rows: t.array(
				t.object({
					n: t.integer({ minimum: 1 }),
					s: t.string({ minLength: 1 }),
				}),
			),
		}),
		input: { rows: Array.from({ length: 64 }, () => ({ n: 0, s: '' })) },
		errors: 128,
		note: 'First-error collection falls back to the full collector: array items have multiple error schema paths.',
	},
];
type Scenario = (typeof scenarios)[number];

const pipeFor = (schema: object, errors: Policy): PipeTransform => {
	const Pipe = AtaPipe(schema, {
		additional: 'allow',
		arrayFromSingle: false,
		coerce: false,
		errors,
	});
	return new Pipe();
};

const failure = async (pipe: PipeTransform, input: unknown) => {
	try {
		await pipe.transform(input, METADATA);
	} catch (error) {
		ok(
			error instanceof AtaValidationException,
			'expected AtaValidationException',
		);
		return error.errors;
	}
	throw new Error('invalid benchmark input was accepted');
};

const expectedCount = (policy: Policy, scenario: Scenario) =>
	policy === 'all' ? scenario.errors : policy === 'first' ? 1 : 0;

const verify = async () => {
	for (const scenario of scenarios) {
		const all = await failure(
			pipeFor(scenario.schema, 'all'),
			scenario.input,
		);
		equal(all.length, scenario.errors, `${scenario.id}: all errors`);
		const first = await failure(
			pipeFor(scenario.schema, 'first'),
			scenario.input,
		);
		deepStrictEqual(
			first,
			all.slice(0, 1),
			`${scenario.id}: exact first error`,
		);
		deepStrictEqual(
			await failure(pipeFor(scenario.schema, 'none'), scenario.input),
			[],
		);
	}

	// Public behavior distinguishes short-circuit collection from slicing an
	// already collected list. Keep this getter probe outside the timed fixtures.
	const schema = t.object({
		first: t.integer({ minimum: 1 }),
		later: t.optional(t.integer({ minimum: 1 })),
	});
	const reads = new Map<Policy, number>();
	for (const policy of ['all', 'first'] as const) {
		let laterReads = 0;
		const issues = await failure(pipeFor(schema, policy), {
			first: 0,
			get later() {
				laterReads++;
				return 0;
			},
		});
		equal(issues.length, policy === 'all' ? 2 : 1);
		reads.set(policy, laterReads);
	}
	ok(
		reads.get('first')! < reads.get('all')!,
		'first must stop before collecting later field errors',
	);
};

const child = async (policyName: string, scenarioId: string) => {
	ok(
		POLICIES.includes(policyName as Policy),
		`unknown policy: ${policyName}`,
	);
	const policy = policyName as Policy;
	const scenario = scenarios.find((item) => item.id === scenarioId);
	ok(scenario, `unknown scenario: ${scenarioId}`);
	const pipe = pipeFor(scenario.schema, policy);
	// Validate the contract and finish lazy first-rejection compilation before
	// warmup/timing. The measured operation still constructs and throws errors.
	equal(
		(await failure(pipe, scenario.input)).length,
		expectedCount(policy, scenario),
	);
	const ns = await measure(
		() => pipe.transform(scenario.input, METADATA),
		OPTIONS,
	);
	process.stdout.write(String(ns));
};

const main = async () => {
	await verify();
	const results = new Map<string, number[]>();
	const key = (policy: Policy, scenario: Scenario) =>
		`${scenario.id}\u0000${policy}`;
	for (let round = 0; round < ROUNDS; round++) {
		for (const scenario of scenarios) {
			const order = POLICIES.map(
				(_, index) => POLICIES[(index + round) % POLICIES.length]!,
			);
			for (const policy of order) {
				const ns = Number(
					execFileSync(
						process.execPath,
						[__filename, 'child', policy, scenario.id],
						{ encoding: 'utf8' },
					),
				);
				ok(
					Number.isFinite(ns) && ns > 0,
					'child must return positive ns/op',
				);
				results.set(key(policy, scenario), [
					...(results.get(key(policy, scenario)) ?? []),
					ns,
				]);
				process.stderr.write(
					`round ${round + 1}/${ROUNDS} ${scenario.id} ${policy}: ${ns.toFixed(0)} ns\n`,
				);
			}
		}
	}

	const sections = scenarios.map((scenario) => {
		const rows = POLICIES.map((policy) => {
			const rounds = results.get(key(policy, scenario))!;
			const ns = median(rounds);
			return [
				policy,
				String(expectedCount(policy, scenario)),
				formatNumber(ns),
				`${formatNumber(Math.min(...rounds))}–${formatNumber(Math.max(...rounds))}`,
				formatNumber(1e9 / ns),
			];
		});
		return [
			`### ${scenario.title}`,
			'',
			scenario.note,
			'',
			table(
				[
					'Policy',
					'Returned errors',
					'Median ns/op',
					'Round range ns/op',
					'ops/s',
				],
				rows,
			),
			'',
		].join('\n');
	});
	const report = [
		'# Error-policy benchmark',
		'',
		`Built-package public \`AtaPipe.transform(input, metadata)\` on ${RUNTIME}. ` +
			`Median of ${ROUNDS} rotated rounds × ${OPTIONS.samples} samples; ` +
			`${OPTIONS.sampleMs} ms per sample and ${OPTIONS.warmupMs} ms warmup. ` +
			'Each measurement uses a separate process through process.execPath.',
		'',
		'Invalid plain-object inputs are prebuilt and reused; input allocation is excluded. ' +
			'Every policy uses body validation with coerce=false, additional=allow and arrayFromSingle=false. ' +
			'Exception construction and throwing are included. Rejection, all error counts, exact first-error parity ' +
			'and empty none-errors are verified before measurement. An untimed public getter probe also verifies ' +
			'that first can stop detailed collection before a later field.',
		'',
		'These policies have different contracts: all returns every detail, first returns one detail, and none omits details. ' +
			'First has a bounded supported schema grammar and preserves schema-order behavior through fallback. ' +
			'Its one-time lazy first-rejection compilation is completed before warmup and excluded from these warm results. ' +
			'The round range is the minimum–maximum round median, not a confidence interval.',
		'',
		...environment(['ata-nestjs', 'ata-validator']),
		'',
		...sections,
	].join('\n');
	mkdirSync(RESULTS_DIR, { recursive: true });
	writeFileSync(join(RESULTS_DIR, resultFile('errors')), report);
	console.log(report);
};

const [mode, policy, scenario] = process.argv.slice(2);
void (mode === 'child' ? child(policy!, scenario!) : main()).catch(
	(error: Error) => {
		console.error(error.message);
		process.exitCode = 1;
	},
);
