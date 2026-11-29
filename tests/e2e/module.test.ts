import { Controller, Get, ImATeapotException } from '@nestjs/common';
import { describe, expect, test } from 'vitest';

import { AtaModule, type AtaModuleOptions, Query, t } from '../../src/index';
import { boot } from './setup';

const ListQuery = t.object({ page: t.integer({ minimum: 1 }) });

@Controller()
class ModuleController {
	@Get('list')
	list(@Query(ListQuery) query: unknown) {
		return query;
	}

	@Get('even')
	even(@Query('n', t.string({ format: 'even-length' })) n: string) {
		return { n };
	}
}

const options: AtaModuleOptions = {
	defaults: { query: { additional: 'allow' } },
	errors: {
		exceptionFactory: (errors, meta) =>
			new ImATeapotException({
				errors,
				field: meta.field,
				type: meta.type,
			}),
	},
	formats: { 'even-length': (value) => value.length % 2 === 0 },
};

describe('AtaModule', () => {
	test('forRoot() works without options', async () => {
		const api = await boot([ModuleController], [AtaModule.forRoot()]);

		expect((await api.get('/list?page=1')).status).toBe(200);
		expect((await api.get('/list?page=1&x=1')).status).toBe(400);

		await api.close();
	});

	test.each([
		['forRoot', () => AtaModule.forRoot(options)],
		[
			'forRootAsync',
			() => AtaModule.forRootAsync({ useFactory: async () => options }),
		],
	])(
		'%s applies defaults, exceptionFactory and formats',
		async (_, module) => {
			const api = await boot([ModuleController], [module()]);

			expect((await api.get('/list?page=1&x=1')).body).toEqual({
				page: 1,
				x: '1',
			});

			const bad = await api.get('/list?page=0');

			expect(bad.status).toBe(418);
			expect(bad.body).toMatchObject({ type: 'query' });
			expect((await api.get('/even?n=ab')).body).toEqual({ n: 'ab' });
			expect((await api.get('/even?n=abc')).body).toMatchObject({
				field: 'n',
				type: 'query',
			});

			await api.close();
		},
	);
});
