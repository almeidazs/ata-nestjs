import 'reflect-metadata';
import { Logger, RequestMethod } from '@nestjs/common';
import {
	METHOD_METADATA,
	PATH_METADATA,
	ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import {
	ApplicationConfig,
	type DiscoveryService,
	MetadataScanner,
	type ModuleRef,
} from '@nestjs/core';
import { Validator } from 'ata-validator';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { ATA_CLASS, ATA_PIPE, ATA_SCHEMA } from '../../src/constants';
import { createCopier } from '../../src/core/copy';
import { AtaGlobalPipe } from '../../src/pipes/global.pipe';
import { AtaReporter } from '../../src/report/reporter';
import { ATA_RETURNS } from '../../src/response/returns';
import type { Schema } from '../../src/types/compile';

const reporterFor = (schema: object, separate?: object) => {
	class Dto {
		static [ATA_SCHEMA] = schema;
	}
	class InlinePipe {
		static [ATA_PIPE] = { schema, source: 'body' };
	}
	class Routes {
		shared() {}
		separate() {}
	}

	Reflect.defineMetadata(PATH_METADATA, 'routes', Routes);
	Reflect.defineMetadata(PATH_METADATA, 'shared', Routes.prototype.shared);
	Reflect.defineMetadata(
		METHOD_METADATA,
		RequestMethod.POST,
		Routes.prototype.shared,
	);
	Reflect.defineMetadata(ATA_RETURNS, schema, Routes.prototype.shared);
	Reflect.defineMetadata(
		'design:paramtypes',
		[Object, Dto],
		Routes.prototype,
		'shared',
	);
	Reflect.defineMetadata(
		ROUTE_ARGS_METADATA,
		{
			'3:0': { index: 0, pipes: [InlinePipe] },
			'4:1': { index: 1 },
		},
		Routes,
		'shared',
	);

	if (separate) {
		Reflect.defineMetadata(
			PATH_METADATA,
			'separate',
			Routes.prototype.separate,
		);
		Reflect.defineMetadata(
			ATA_RETURNS,
			separate,
			Routes.prototype.separate,
		);
	}

	const config = new ApplicationConfig();

	config.setGlobalPrefix('api');
	config.addGlobalPipe(
		Object.create(AtaGlobalPipe.prototype) as AtaGlobalPipe,
	);

	return new AtaReporter(
		{
			getControllers: () => [
				{ instance: new Routes(), metatype: Routes },
			],
		} as unknown as DiscoveryService,
		new MetadataScanner(),
		{ get: () => config } as unknown as ModuleRef,
	);
};

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('reporter engine probes', () => {
	test('probes shared request and response schemas once by identity per collection', () => {
		const schema = { type: 'string' };
		const engine = vi.spyOn(Validator.prototype, 'engine');
		const reporter = reporterFor(schema, { ...schema });

		reporter.onApplicationBootstrap();

		expect(engine).toHaveBeenCalledTimes(2);
		expect(reporter.rows).toEqual([
			{
				engine: 'codegen',
				handler: 'Routes.shared',
				method: 'POST',
				path: '/api/routes/shared',
				target: 'body',
				via: 'inline',
			},
			{
				engine: 'codegen',
				handler: 'Routes.shared',
				method: 'POST',
				path: '/api/routes/shared',
				target: 'query',
				via: 'dto',
			},
			{
				engine: 'codegen',
				handler: 'Routes.shared',
				method: 'POST',
				path: '/api/routes/shared',
				target: 'response',
				via: 'returns',
			},
			{
				engine: 'codegen',
				handler: 'Routes.separate',
				method: 'GET',
				path: '/api/routes/separate',
				target: 'response',
				via: 'returns',
			},
		]);

		reporter.onApplicationBootstrap();

		expect(engine).toHaveBeenCalledTimes(4);
	});

	test('shares the interpreter fallback but retries on the next collection', () => {
		const engine = vi
			.spyOn(Validator.prototype, 'engine')
			.mockImplementation(() => {
				throw new Error('engine unavailable');
			});
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => {});
		const reporter = reporterFor({ type: 'string' });

		reporter.onApplicationBootstrap();

		expect(engine).toHaveBeenCalledTimes(1);
		expect(reporter.rows.map((row) => row.engine)).toEqual([
			'interpreter',
			'interpreter',
			'interpreter',
		]);
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining('3 schema(s)'),
		);

		engine.mockReturnValue('codegen');
		reporter.onApplicationBootstrap();

		expect(engine).toHaveBeenCalledTimes(2);
		expect(reporter.rows.every((row) => row.engine === 'codegen')).toBe(
			true,
		);
	});
});

describe.each(['generated code', 'closures'])(
	'copier plans with %s',
	(engine) => {
		test.each(['strip', 'keep'] as const)(
			'preserves %s behavior across open and closed object plans',
			(mode) => {
				class Root {}
				class Child {}
				const schema = {
					properties: {
						closed: {
							additionalProperties: false,
							properties: { id: { type: 'integer' } },
							required: ['id'],
							type: 'object',
							[ATA_CLASS]: Child,
						},
						open: {
							properties: { name: { type: 'string' } },
							required: ['name'],
							type: 'object',
							[ATA_CLASS]: Child,
						},
					},
					required: ['closed', 'open'],
					type: 'object',
				} as Schema;

				if (engine === 'closures') {
					vi.stubGlobal(
						'Function',
						class {
							constructor() {
								throw new EvalError('Code generation blocked');
							}
						},
					);
				}

				const copy = createCopier(schema, { mode, rootClass: Root })!;
				const input = JSON.parse(
					'{"closed":{"id":1,"extra":true},"open":{"name":"Ada","extra":true,"__proto__":{"polluted":true}},"extra":true}',
				) as object;
				const output = copy(input) as { closed: object; open: object };

				expect(output).toBeInstanceOf(Root);
				expect(output.closed).toBeInstanceOf(Child);
				expect(output.open).toBeInstanceOf(Child);
				expect(output.closed).toEqual({ id: 1 });
				expect(output).not.toBe(input);
				expect(Object.getPrototypeOf(output.open)).toBe(
					Child.prototype,
				);

				if (mode === 'strip') {
					expect(output).toEqual({
						closed: { id: 1 },
						open: { name: 'Ada' },
					});
				} else {
					expect(output).toHaveProperty('extra', true);
					expect(output.open).toHaveProperty('extra', true);
					expect(Object.hasOwn(output.open, '__proto__')).toBe(true);
					expect(
						Object.getOwnPropertyDescriptor(
							output.open,
							'__proto__',
						)?.value,
					).toEqual({
						polluted: true,
					});
				}
			},
		);
	},
);
