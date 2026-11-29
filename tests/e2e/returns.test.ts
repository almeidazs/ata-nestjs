import { Readable } from 'node:stream';

import { Controller, Get, StreamableFile } from '@nestjs/common';
import { afterEach, describe, expect, test } from 'vitest';

import { AtaDTO, AtaModule, Returns, t } from '../../src/index';
import { boot } from './setup';

const PublicUser = t.object({
	address: t.object({ city: t.string() }),
	createdAt: t.string({ format: 'date-time' }),
	id: t.integer(),
	name: t.string(),
	tags: t.array(t.object({ label: t.string() })),
});

class PublicUserDto extends AtaDTO(PublicUser) {}

/** What an ORM hands back: a class instance, a Date, internal fields at every depth. */
class UserEntity {
	id = 1;
	name = 'Ana';
	passwordHash = 'secret';
	createdAt = new Date('2026-01-02T03:04:05.000Z');
	address = { city: 'Rio', geo: { lat: 1 } };
	tags = [{ internalId: 9, label: 'admin' }];
}

const expected = {
	address: { city: 'Rio' },
	createdAt: '2026-01-02T03:04:05.000Z',
	id: 1,
	name: 'Ana',
	tags: [{ label: 'admin' }],
};

@Controller()
class ReturnsController {
	@Get('user')
	@Returns(PublicUser)
	user() {
		return new UserEntity();
	}

	@Get('user/async')
	@Returns(PublicUserDto)
	async userAsync() {
		return new UserEntity();
	}

	@Get('users')
	@Returns(t.array(PublicUser))
	users() {
		return [new UserEntity(), new UserEntity()];
	}

	@Get('broken')
	@Returns(PublicUser)
	broken() {
		return { ...new UserEntity(), id: 'not a number' };
	}

	@Get('broken/unchecked')
	@Returns(PublicUser, { validate: false })
	brokenUnchecked() {
		return { ...new UserEntity(), id: 'not a number' };
	}

	@Get('file')
	@Returns(PublicUser)
	file() {
		return new StreamableFile(Readable.from(['raw']));
	}

	@Get('empty')
	@Returns(PublicUser)
	empty() {
		return null;
	}
}

const environment = process.env.NODE_ENV;

afterEach(() => {
	process.env.NODE_ENV = environment;
});

describe('@Returns', () => {
	test('strips undeclared fields at every depth and serializes dates', async () => {
		const api = await boot([ReturnsController]);

		expect(await api.get('/user')).toEqual({ body: expected, status: 200 });
		expect((await api.get('/user/async')).body).toEqual(expected);
		expect((await api.get('/users')).body).toEqual([expected, expected]);

		await api.close();
	});

	test('passes files and empty responses through', async () => {
		const api = await boot([ReturnsController]);

		expect((await api.get('/file')).body).toBe('raw');
		expect((await api.get('/empty')).status).toBe(200);

		await api.close();
	});

	test('outside production, a response that breaks the schema answers 500 with the errors', async () => {
		process.env.NODE_ENV = 'test';

		const api = await boot([ReturnsController]);
		const res = await api.get('/broken');

		expect(res.status).toBe(500);
		expect(res.body).toMatchObject({
			message: 'Response does not match @Returns schema',
			statusCode: 500,
		});
		expect(res.body.errors).toEqual([
			expect.objectContaining({ keyword: 'type', path: '/id' }),
		]);
		expect((await api.get('/broken/unchecked')).status).toBe(200);

		await api.close();
	});

	test('in production it only strips, unless told to validate', async () => {
		process.env.NODE_ENV = 'production';

		const api = await boot([ReturnsController]);

		expect((await api.get('/broken')).body).toMatchObject({
			id: 'not a number',
		});
		expect((await api.get('/broken')).body).not.toHaveProperty(
			'passwordHash',
		);

		await api.close();

		const strict = await boot(
			[ReturnsController],
			[AtaModule.forRoot({ returns: { validate: true } })],
		);

		expect((await strict.get('/broken')).status).toBe(500);
		expect((await strict.get('/broken/unchecked')).status).toBe(200);

		await strict.close();
	});
});
