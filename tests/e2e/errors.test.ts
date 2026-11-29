import { Controller, Get, Post } from '@nestjs/common';
import { describe, expect, test } from 'vitest';

import {
	AtaModule,
	type AtaModuleOptions,
	Body,
	Query,
	t,
} from '../../src/index';
import { boot } from './setup';

const User = t.object({
	email: t.string({ format: 'email' }),
	items: t.optional(t.array(t.object({ sku: t.string() }))),
});

@Controller()
class ErrorsController {
	@Post('users')
	create(@Body(User) body: unknown) {
		return body;
	}

	@Get('search')
	search(@Query('page', t.integer()) page: number) {
		return { page };
	}
}

const bootWith = (options: AtaModuleOptions, async = false) =>
	boot(
		[ErrorsController],
		[
			async
				? AtaModule.forRootAsync({ useFactory: () => options })
				: AtaModule.forRoot(options),
		],
	);

describe('error formats over HTTP', () => {
	test.each([false, true])(
		"'problem+json' is served as RFC 9457 (async: %s)",
		async (async) => {
			const api = await bootWith(
				{
					errors: {
						format: 'problem+json',
						problemType: 'https://x.dev/p/validation',
					},
				},
				async,
			);
			const res = await api.post('/users', { email: 'x', items: [{}] });

			expect(res.status).toBe(400);
			expect(res.type).toMatch(/^application\/problem\+json/);
			expect(res.body).toMatchObject({
				detail: 'Validation failed',
				instance: '/users',
				status: 400,
				title: 'Bad Request',
				type: 'https://x.dev/p/validation',
			});
			expect(res.body.errors).toHaveLength(2);

			const query = await api.get('/search?page=x');

			expect(query.body.instance).toBe('/search?page=x');
			expect((await api.post('/users', { email: 'a@b.co' })).status).toBe(
				201,
			);

			await api.close();
		},
	);

	test("'class-validator' answers like Nest's ValidationPipe", async () => {
		const api = await bootWith({ errors: { format: 'class-validator' } });
		const res = await api.post('/users', { email: 'x', items: [{}] });

		expect(res.type).toMatch(/^application\/json/);
		expect(res.body).toEqual({
			error: 'Bad Request',
			message: expect.arrayContaining([
				'email must match format "email"',
				"items.0 must have required property 'sku'",
			]),
			statusCode: 400,
		});

		await api.close();
	});

	test("'ata' stays plain JSON with no filter in the way", async () => {
		const api = await bootWith({});
		const res = await api.post('/users', { email: 'x' });

		expect(res.type).toMatch(/^application\/json/);
		expect(res.body).toMatchObject({
			message: 'Validation failed',
			statusCode: 400,
		});

		await api.close();
	});
});
