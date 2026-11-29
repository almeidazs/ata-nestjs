import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import {
	Controller,
	Get,
	type INestApplication,
	type ModuleMetadata,
	Post,
	ImATeapotException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';

import {
	AtaDTO,
	AtaModule,
	Body,
	Headers,
	type Infer,
	Param,
	Query,
	t,
} from '../src/index';

const CreateUser = t.object({
	name: t.string({ minLength: 1 }),
	email: t.string({ format: 'email' }),
});

const ListQuery = t.object({
	page: t.integer({ minimum: 1 }),
	tags: t.optional(t.array(t.string())),
});

class CreateUserDto extends AtaDTO(CreateUser) {}

class CountHeadersDto extends AtaDTO(t.object({ 'x-count': t.integer() })) {}

@Controller()
class UsersController {
	@Post('inline')
	inline(@Body(CreateUser) body: Infer<typeof CreateUser>) {
		return body;
	}

	@Get('users/:id')
	find(@Param('id', t.string({ format: 'uuid' })) id: string) {
		return { id };
	}

	@Post('dto')
	dto(@Body() body: CreateUserDto) {
		return body;
	}

	@Get('list')
	list(@Query(ListQuery) query: Infer<typeof ListQuery>) {
		return query;
	}

	@Get('list-strip')
	listStrip(
		@Query(ListQuery, { additional: 'strip', errors: 'none' })
		query: Infer<typeof ListQuery>,
	) {
		return query;
	}

	@Get('first')
	first(@Query(ListQuery, { errors: 'first' }) query: unknown) {
		return query;
	}

	@Get('page')
	page(
		@Query('page', t.integer()) page: number,
		@Query('q', t.optional(t.string())) q?: string,
	) {
		return { page, q };
	}

	@Get('headers-dto')
	headersDto(@Headers() headers: CountHeadersDto) {
		return { count: headers['x-count'] };
	}

	@Get('headers')
	headers(@Headers('x-count', t.integer()) count: number) {
		return { count };
	}
}

const boot = async (imports: ModuleMetadata['imports']) => {
	const ref = await Test.createTestingModule({
		controllers: [UsersController],
		imports,
	}).compile();
	const app = ref.createNestApplication({ logger: false });

	await app.listen(0);

	return app;
};

const client =
	(app: INestApplication) => async (path: string, init?: RequestInit) => {
		const res = await fetch(`${await app.getUrl()}${path}`, {
			...init,
			headers: { 'content-type': 'application/json', ...init?.headers },
		});

		return { body: await res.json(), status: res.status };
	};

const post = (body: unknown): RequestInit => ({
	body: JSON.stringify(body),
	method: 'POST',
});

describe('with AtaModule.forRoot({ globalPipe: true })', () => {
	let app: INestApplication;
	let call: ReturnType<typeof client>;

	beforeAll(async () => {
		app = await boot([AtaModule.forRoot({ globalPipe: true })]);
		call = client(app);
	});

	afterAll(() => app.close());

	test('inline body validates and strips extras', async () => {
		const ok = await call(
			'/inline',
			post({ email: 'a@b.co', extra: 1, name: 'A' }),
		);

		expect(ok).toEqual({
			body: { email: 'a@b.co', name: 'A' },
			status: 201,
		});

		const bad = await call('/inline', post({ email: 'nope', name: '' }));

		expect(bad.status).toBe(400);
		expect(bad.body).toMatchObject({
			error: 'Bad Request',
			message: 'Validation failed',
			statusCode: 400,
		});
		expect(
			bad.body.errors.map((e: { path: string }) => e.path).sort(),
		).toEqual(['/email', '/name']);
	});

	test('single param field prefixes the error path', async () => {
		const id = '3f1c2b9e-8a4d-4c1e-9f7a-2b6d8e0c1a5f';

		expect(await call(`/users/${id}`)).toEqual({
			body: { id },
			status: 200,
		});

		const bad = await call('/users/nope');

		expect(bad.status).toBe(400);
		expect(bad.body.errors).toEqual([
			expect.objectContaining({ keyword: 'format', path: '/id' }),
		]);
	});

	test('AtaDTO is validated by the global pipe', async () => {
		expect(
			(await call('/dto', post({ email: 'a@b.co', name: 'A' }))).status,
		).toBe(201);
		expect((await call('/dto', post({ name: 'A' }))).status).toBe(400);
	});

	test('query coerces, wraps single values, and rejects extras', async () => {
		expect(await call('/list?page=2&tags=a')).toEqual({
			body: { page: 2, tags: ['a'] },
			status: 200,
		});

		const extra = await call('/list?page=2&other=1');

		expect(extra.status).toBe(400);
		expect(extra.body.errors[0].keyword).toBe('additionalProperties');
	});

	test('route options override defaults', async () => {
		expect(await call('/list-strip?page=1&other=1')).toEqual({
			body: { page: 1 },
			status: 200,
		});

		const bad = await call('/list-strip?page=0');

		expect(bad.status).toBe(400);
		expect(bad.body.errors).toEqual([]);
	});

	test("errors: 'first' keeps one error", async () => {
		const bad = await call('/first?page=0&other=1');

		expect(bad.body.errors).toHaveLength(1);
	});

	test('headers typed with an AtaDTO are validated', async () => {
		expect(
			await call('/headers-dto', { headers: { 'x-count': '7' } }),
		).toEqual({
			body: { count: 7 },
			status: 200,
		});
		expect(
			(await call('/headers-dto', { headers: { 'x-count': 'x' } }))
				.status,
		).toBe(400);
	});

	test('single query fields coerce and honor t.optional', async () => {
		expect(await call('/page?page=3')).toEqual({
			body: { page: 3 },
			status: 200,
		});

		const missing = await call('/page');

		expect(missing.status).toBe(400);
		expect(missing.body.errors[0].keyword).toBe('required');
	});

	test('headers decorator validates and coerces', async () => {
		expect(await call('/headers', { headers: { 'x-count': '7' } })).toEqual(
			{
				body: { count: 7 },
				status: 200,
			},
		);
		expect(
			(await call('/headers', { headers: { 'x-count': 'x' } })).status,
		).toBe(400);
	});
});

describe('without the global pipe', () => {
	test('AtaDTO is not validated and inline still works', async () => {
		const app = await boot([AtaModule.forRoot({})]);
		const call = client(app);

		expect((await call('/dto', post({ name: 1 }))).status).toBe(201);
		expect((await call('/inline', post({ name: 1 }))).status).toBe(400);

		await app.close();
	});

	test('works with no AtaModule at all, using library defaults', async () => {
		const app = await boot([]);

		expect((await client(app)('/list?page=1&tags=a')).body).toEqual({
			page: 1,
			tags: ['a'],
		});

		await app.close();
	});
});

describe('module options', () => {
	test('forRoot() works without options', async () => {
		const app = await boot([AtaModule.forRoot()]);

		expect((await client(app)('/list?page=1')).status).toBe(200);

		await app.close();
	});

	test('forRootAsync defaults and exceptionFactory apply', async () => {
		const app = await boot([
			AtaModule.forRootAsync({
				globalPipe: true,
				useFactory: () => ({
					defaults: { query: { additional: 'allow' } },
					errors: {
						exceptionFactory: (errors, meta) =>
							new ImATeapotException({ errors, type: meta.type }),
					},
				}),
			}),
		]);
		const call = client(app);

		expect((await call('/list?page=1&other=1')).body).toEqual({
			other: '1',
			page: 1,
		});

		const bad = await call('/list?page=0');

		expect(bad.status).toBe(418);
		expect(bad.body.type).toBe('query');

		await app.close();
	});
});
