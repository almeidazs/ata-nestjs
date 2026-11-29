import { Controller, Get, Logger, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, test, vi } from 'vitest';

import {
	AtaDTO,
	AtaModule,
	type AtaModuleOptions,
	AtaReporter,
	Body,
	Headers,
	Param,
	Query,
	Returns,
	t,
} from '../../src/index';

class CreateUserDto extends AtaDTO(t.object({ name: t.string() })) {}

const User = t.object({ id: t.integer(), name: t.string() });

@Controller('users')
class UsersController {
	@Post()
	@Returns(User)
	create(@Body() body: CreateUserDto) {
		return body;
	}

	@Get(':id')
	find(
		@Param('id', t.string({ format: 'uuid' })) id: string,
		@Headers('x-tenant', t.string()) tenant: string,
	) {
		return { id, tenant };
	}

	@Get()
	list(@Query(t.object({ page: t.integer() })) query: unknown) {
		return query;
	}

	@Get('plain/route')
	plain() {
		return 'no validation here';
	}
}

const bootWith = async (
	options: AtaModuleOptions & { globalPipe?: boolean },
) => {
	const ref = await Test.createTestingModule({
		controllers: [UsersController],
		imports: [AtaModule.forRoot(options)],
	}).compile();
	const app = ref.createNestApplication({ logger: false });

	app.setGlobalPrefix('api');
	await app.init();

	return app;
};

afterEach(() => vi.restoreAllMocks());

describe('AtaReporter', () => {
	test('lists every validated value per route with its engine', async () => {
		const app = await bootWith({ globalPipe: true });
		const rows = app.get(AtaReporter).rows;

		expect(rows).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					method: 'POST',
					path: '/api/users',
					target: 'body',
					via: 'dto',
				}),
				expect.objectContaining({
					method: 'POST',
					path: '/api/users',
					target: 'response',
					via: 'returns',
				}),
				expect.objectContaining({
					field: 'id',
					path: '/api/users/:id',
					target: 'params',
					via: 'inline',
				}),
				expect.objectContaining({
					field: 'x-tenant',
					target: 'headers',
					via: 'inline',
				}),
				expect.objectContaining({
					method: 'GET',
					path: '/api/users',
					target: 'query',
					via: 'inline',
				}),
			]),
		);
		expect(rows).toHaveLength(5);
		expect(rows.every((row) => row.engine === 'codegen')).toBe(true);
		expect(
			rows.find((row) => row.handler === 'UsersController.find'),
		).toBeDefined();

		await app.close();
	});

	test('warns about DTO parameters no global pipe validates', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => {});
		const app = await bootWith({});

		expect(
			app.get(AtaReporter).rows.find((row) => row.via === 'dto')?.engine,
		).toBe('unvalidated');
		expect(warn.mock.calls.flat().join('\n')).toMatch(
			/not validated: no AtaGlobalPipe.*POST \/api\/users body/s,
		);

		await app.close();
	});

	test('logs the table with report: true, and nothing on a clean app without it', async () => {
		const log = vi
			.spyOn(Logger.prototype, 'log')
			.mockImplementation(() => {});
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => {});
		const quiet = await bootWith({ globalPipe: true });

		expect(log.mock.calls.flat().join('\n')).not.toMatch(
			/Validated routes/,
		);
		expect(warn).not.toHaveBeenCalled();
		await quiet.close();

		const verbose = await bootWith({ globalPipe: true, report: true });
		const output = log.mock.calls.flat().join('\n');

		expect(output).toMatch(/Validated routes \(5\):/);
		expect(output).toMatch(
			/GET\s+\/api\/users\/:id\s+params\.id\s+inline\s+codegen/,
		);
		await verbose.close();
	});

	test('reports the interpreter when code generation is blocked', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => {});
		const app = await bootWith({ globalPipe: true });
		const reporter = app.get(AtaReporter);

		vi.spyOn(
			reporter as unknown as { engineOf: () => string },
			'engineOf',
		).mockReturnValue('interpreter');
		reporter.onApplicationBootstrap();

		expect(warn.mock.calls.flat().join('\n')).toMatch(
			/slower interpreter engine/,
		);

		await app.close();
	});
});
