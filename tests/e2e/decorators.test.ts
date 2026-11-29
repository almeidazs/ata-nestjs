import {
	Controller,
	Get,
	Param as NestParam,
	ParseIntPipe,
	Post,
} from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import {
	AtaModule,
	Body,
	defineSchema,
	Headers,
	type Infer,
	Param,
	Query,
	t,
} from '../../src/index';
import { boot, type Client } from './setup';

const ID = '3f1c2b9e-8a4d-4c1e-9f7a-2b6d8e0c1a5f';

const CreateUser = t.object({
	email: t.string({ format: 'email' }),
	name: t.string({ minLength: 1 }),
});

const Order = t.object({
	customer: t.object({ id: t.string({ format: 'uuid' }) }),
	items: t.array(
		t.object({ qty: t.integer({ minimum: 1 }), sku: t.string() }),
	),
	note: t.optional(t.string()),
});

const ListQuery = t.object({
	page: t.integer({ minimum: 1 }),
	tags: t.optional(t.array(t.string())),
});

@Controller()
class DecoratorsController {
	@Post('users')
	create(@Body(CreateUser) body: Infer<typeof CreateUser>) {
		return body;
	}

	@Post('orders')
	order(@Body(Order) body: Infer<typeof Order>) {
		return body;
	}

	@Post('orders/reject')
	orderReject(@Body(Order, { additional: 'reject' }) body: unknown) {
		return body;
	}

	@Post('orders/allow')
	orderAllow(@Body(Order, { additional: 'allow' }) body: unknown) {
		return body;
	}

	@Post('customer')
	customer(
		@Body('customer', t.object({ id: t.string() })) customer: unknown,
	) {
		return { customer };
	}

	@Get('users/:id')
	find(@Param('id', t.string({ format: 'uuid' })) id: string) {
		return { id };
	}

	@Get('params/:a/:b')
	params(
		@Param(t.object({ a: t.integer(), b: t.boolean() })) params: unknown,
	) {
		return params;
	}

	@Get('nest-pipe/:id')
	nestPipe(@Param('id', ParseIntPipe) id: number) {
		return { id, type: typeof id };
	}

	@Get('native/:id')
	native(@NestParam('id') id: string) {
		return { id };
	}

	@Get('list')
	list(@Query(ListQuery) query: Infer<typeof ListQuery>) {
		return query;
	}

	@Get('list/strip')
	listStrip(
		@Query(ListQuery, { additional: 'strip', errors: 'none' })
		query: unknown,
	) {
		return query;
	}

	@Get('list/first')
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

	@Get('size')
	size(
		@Query('size', defineSchema({ default: 20, type: 'integer' }))
		size: number,
	) {
		return { size };
	}

	@Get('tags')
	tags(@Query('tags', t.array(t.string())) tags: string[]) {
		return { tags };
	}

	@Get('headers')
	headers(@Headers('x-count', t.integer()) count: number) {
		return { count };
	}

	@Get('headers/all')
	allHeaders(
		@Headers(t.object({ 'x-count': t.integer() }))
		headers: Record<string, unknown>,
	) {
		return { count: headers['x-count'], host: typeof headers.host };
	}
}

describe('decorators', () => {
	let api: Client;

	beforeAll(async () => {
		api = await boot([DecoratorsController], [AtaModule.forRoot()]);
	});

	afterAll(() => api.close());

	describe('@Body', () => {
		test('validates and strips unknown keys', async () => {
			expect(
				await api.post('/users', {
					email: 'a@b.co',
					extra: 1,
					name: 'A',
				}),
			).toEqual({ body: { email: 'a@b.co', name: 'A' }, status: 201 });
		});

		test('answers 400 with every error', async () => {
			const res = await api.post('/users', { email: 'nope', name: '' });

			expect(res.status).toBe(400);
			expect(res.body).toMatchObject({
				error: 'Bad Request',
				message: 'Validation failed',
				statusCode: 400,
			});
			expect(
				res.body.errors.map((e: { path: string }) => e.path).sort(),
			).toEqual(['/email', '/name']);
		});

		test('strips unknown keys at every depth', async () => {
			const res = await api.post('/orders', {
				customer: { id: ID, internal: true },
				extra: 1,
				items: [
					{ qty: 1, secret: 'x', sku: 'A' },
					{ qty: 2, sku: 'B' },
				],
			});

			expect(res).toEqual({
				body: {
					customer: { id: ID },
					items: [
						{ qty: 1, sku: 'A' },
						{ qty: 2, sku: 'B' },
					],
				},
				status: 201,
			});
		});

		test("additional: 'reject' rejects unknown keys at every depth", async () => {
			const valid = {
				customer: { id: ID },
				items: [{ qty: 1, sku: 'A' }],
			};

			expect((await api.post('/orders/reject', valid)).status).toBe(201);

			const nested = await api.post('/orders/reject', {
				...valid,
				items: [{ qty: 1, secret: 'x', sku: 'A' }],
			});

			expect(nested.status).toBe(400);
			expect(nested.body.errors[0]).toMatchObject({
				keyword: 'additionalProperties',
				path: '/items/0',
			});
		});

		test("additional: 'allow' keeps unknown keys", async () => {
			const body = {
				customer: { id: ID, internal: true },
				extra: 1,
				items: [{ qty: 1, secret: 'x', sku: 'A' }],
			};

			expect((await api.post('/orders/allow', body)).body).toEqual(body);
		});

		test('a single field strips its own unknown keys', async () => {
			expect(
				await api.post('/customer', { customer: { id: 'c', x: 1 } }),
			).toEqual({ body: { customer: { id: 'c' } }, status: 201 });
			expect(
				(await api.post('/customer', {})).body.errors[0],
			).toMatchObject({
				keyword: 'required',
				path: '/customer',
			});
		});
	});

	describe('@Param', () => {
		test('a single field points errors at its path', async () => {
			expect(await api.get(`/users/${ID}`)).toEqual({
				body: { id: ID },
				status: 200,
			});

			const res = await api.get('/users/nope');

			expect(res.status).toBe(400);
			expect(res.body.errors).toEqual([
				expect.objectContaining({ keyword: 'format', path: '/id' }),
			]);
		});

		test('the whole object coerces', async () => {
			expect((await api.get('/params/7/true')).body).toEqual({
				a: 7,
				b: true,
			});
			expect((await api.get('/params/x/true')).status).toBe(400);
		});

		test("Nest pipes pass through, as with Nest's @Param", async () => {
			expect((await api.get('/nest-pipe/42')).body).toEqual({
				id: 42,
				type: 'number',
			});
			expect((await api.get('/nest-pipe/x')).status).toBe(400);
		});

		test("Nest's own decorators are untouched", async () => {
			expect((await api.get('/native/anything')).body).toEqual({
				id: 'anything',
			});
		});
	});

	describe('@Query', () => {
		test('coerces, wraps a single value and rejects unknown keys by default', async () => {
			expect(await api.get('/list?page=2&tags=a')).toEqual({
				body: { page: 2, tags: ['a'] },
				status: 200,
			});

			const extra = await api.get('/list?page=2&other=1');

			expect(extra.status).toBe(400);
			expect(extra.body.errors[0].keyword).toBe('additionalProperties');
		});

		test('keeps repeated values as an array', async () => {
			expect((await api.get('/list?page=1&tags=a&tags=b')).body).toEqual({
				page: 1,
				tags: ['a', 'b'],
			});
		});

		test('route options override the defaults', async () => {
			expect(await api.get('/list/strip?page=1&other=1')).toEqual({
				body: { page: 1 },
				status: 200,
			});

			const res = await api.get('/list/strip?page=0');

			expect(res.status).toBe(400);
			expect(res.body.errors).toEqual([]);
		});

		test("errors: 'first' keeps one error", async () => {
			expect(
				(await api.get('/list/first?page=0&other=1')).body.errors,
			).toHaveLength(1);
		});

		test('single fields coerce, honor t.optional and fill defaults', async () => {
			expect(await api.get('/page?page=3')).toEqual({
				body: { page: 3 },
				status: 200,
			});
			expect((await api.get('/page?page=3&q=x')).body).toEqual({
				page: 3,
				q: 'x',
			});
			expect((await api.get('/page')).body.errors[0]).toMatchObject({
				keyword: 'required',
				path: '/page',
			});
			expect((await api.get('/size')).body).toEqual({ size: 20 });
			expect((await api.get('/size?size=5')).body).toEqual({ size: 5 });
		});

		test('a single array field wraps one value', async () => {
			expect((await api.get('/tags?tags=a')).body).toEqual({
				tags: ['a'],
			});
			expect((await api.get('/tags?tags=a&tags=b')).body).toEqual({
				tags: ['a', 'b'],
			});
		});
	});

	describe('@Headers', () => {
		test('a single header validates and coerces', async () => {
			expect(await api.get('/headers', { 'x-count': '7' })).toEqual({
				body: { count: 7 },
				status: 200,
			});
			expect((await api.get('/headers', { 'x-count': 'x' })).status).toBe(
				400,
			);
		});

		test('all headers keep the ones the schema does not declare', async () => {
			expect(
				(await api.get('/headers/all', { 'x-count': '2' })).body,
			).toEqual({ count: 2, host: 'string' });
		});
	});
});
