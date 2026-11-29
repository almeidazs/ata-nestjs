import {
	Body as NestBody,
	Controller,
	Get,
	Post,
	Query as NestQuery,
} from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import {
	AtaDTO,
	AtaModule,
	Body,
	dto,
	Headers,
	IntersectionType,
	OmitType,
	PartialType,
	PickType,
	t,
} from '../../src/index';
import { boot, type Client } from './setup';

const User = t.object({
	address: t.optional(t.object({ city: t.string() })),
	age: t.integer({ minimum: 0 }),
	email: t.string({ format: 'email' }),
	name: t.string({ minLength: 1 }),
});

class UserDto extends AtaDTO(User) {
	get label() {
		return `${this.name} <${this.email}>`;
	}
}

class AddressDto extends AtaDTO(t.object({ city: t.string() })) {
	get shout() {
		return this.city.toUpperCase();
	}
}

class ShippingDto extends AtaDTO(
	t.object({ to: dto(AddressDto), stops: t.array(dto(AddressDto)) }),
) {
	priority = 'normal';
}

class UpdateUserDto extends PartialType(UserDto) {}
class LoginDto extends PickType(UserDto, ['email']) {}
class PublicUserDto extends OmitType(UserDto, ['email']) {}
class AuditDto extends AtaDTO(t.object({ by: t.string() })) {}
class AuditedUserDto extends IntersectionType(UserDto, AuditDto) {}
class SearchDto extends AtaDTO(t.object({ page: t.integer({ minimum: 1 }) })) {}
class CountHeadersDto extends AtaDTO(t.object({ 'x-count': t.integer() })) {}

const Loose = t.object({ name: t.string() });

const describeInstance = (value: object) => ({
	instance: value.constructor.name,
	keys: Object.keys(value).sort(),
});

@Controller()
class DtoController {
	@Post('users')
	create(@NestBody() body: UserDto) {
		return { ...describeInstance(body), body, label: body.label };
	}

	@Post('users/ata')
	createAta(@Body() body: UserDto) {
		return { ...describeInstance(body), body };
	}

	@Post('users/update')
	update(@Body() body: UpdateUserDto) {
		return { ...describeInstance(body), body };
	}

	@Post('login')
	login(@Body() body: LoginDto) {
		return body;
	}

	@Post('public')
	public(@Body() body: PublicUserDto) {
		return body;
	}

	@Post('audited')
	audited(@Body() body: AuditedUserDto) {
		return body;
	}

	// Inline schema on a DTO-typed parameter: validated once, by the inline schema and options.
	@Post('inline')
	inline(@Body(Loose, { additional: 'allow' }) body: UserDto) {
		return {
			...describeInstance(body),
			body,
			isDto: body instanceof UserDto,
		};
	}

	@Post('loose')
	loose(@Body(Loose, { additional: 'allow' }) body: UserDto) {
		return {
			instance: body instanceof UserDto,
			label: body.label,
			polluted: ({} as Record<string, unknown>).polluted ?? null,
		};
	}

	@Post('shipping')
	shipping(@Body() body: ShippingDto) {
		return {
			priority: body.priority,
			stops: body.stops.map((stop) => [
				stop.constructor.name,
				stop.shout,
			]),
			to: [body.to.constructor.name, body.to.shout],
		};
	}

	@Get('search')
	search(@NestQuery() query: SearchDto) {
		return { instance: query instanceof SearchDto, query };
	}

	@Get('headers')
	headers(@Headers() headers: CountHeadersDto) {
		return {
			count: headers['x-count'],
			instance: headers instanceof CountHeadersDto,
		};
	}
}

const valid = { age: 30, email: 'ana@x.co', name: 'Ana' };

describe('AtaDTO with the global pipe', () => {
	let api: Client;

	beforeAll(async () => {
		api = await boot(
			[DtoController],
			[AtaModule.forRoot({ globalPipe: true })],
		);
	});

	afterAll(() => api.close());

	test("Nest's @Body() gets a validated, stripped instance", async () => {
		const res = await api.post('/users', {
			...valid,
			address: { city: 'Rio', zip: 'x' },
			extra: 1,
		});

		expect(res).toEqual({
			body: {
				body: { ...valid, address: { city: 'Rio' } },
				instance: 'UserDto',
				keys: ['address', 'age', 'email', 'name'],
				label: 'Ana <ana@x.co>',
			},
			status: 201,
		});
		expect((await api.post('/users', { name: '' })).status).toBe(400);
	});

	test('@Body() from ata-nestjs behaves the same', async () => {
		expect(
			(await api.post('/users/ata', { ...valid, extra: 1 })).body,
		).toEqual({
			body: valid,
			instance: 'UserDto',
			keys: ['age', 'email', 'name'],
		});
	});

	test('PartialType makes every property optional', async () => {
		expect(
			(await api.post('/users/update', { age: 31, extra: 1 })).body,
		).toEqual({
			body: { age: 31 },
			instance: 'UpdateUserDto',
			keys: ['age'],
		});
		expect((await api.post('/users/update', { age: -1 })).status).toBe(400);
	});

	test('PickType, OmitType and IntersectionType derive the schema', async () => {
		expect((await api.post('/login', { ...valid })).body).toEqual({
			email: 'ana@x.co',
		});
		expect((await api.post('/login', { name: 'x' })).status).toBe(400);
		expect((await api.post('/public', { ...valid })).body).toEqual({
			age: 30,
			name: 'Ana',
		});
		expect(
			(await api.post('/audited', { ...valid, by: 'root' })).body,
		).toEqual({
			...valid,
			by: 'root',
		});
		expect((await api.post('/audited', valid)).status).toBe(400);
	});

	test('an inline schema wins over the DTO and validates once', async () => {
		// The DTO alone would reject this body (no email, no age) and strip `extra`.
		const res = await api.post('/inline', { extra: 1, name: 'Ana' });

		expect(res).toEqual({
			body: {
				body: { extra: 1, name: 'Ana' },
				instance: 'UserDto',
				isDto: true,
				keys: ['extra', 'name'],
			},
			status: 201,
		});
		expect((await api.post('/inline', { name: 1 })).status).toBe(400);
	});

	test('a "__proto__" key in the body never replaces the instance prototype', async () => {
		const res = await api.post(
			'/loose',
			JSON.parse(
				'{"name":"Ana","email":"a@x.co","__proto__":{"label":"admin","polluted":true}}',
			),
		);

		// Fastify rejects the body outright (`onProtoPoisoning: 'error'`); Express parses it as an own key.
		if (res.status === 201) {
			expect(res.body).toEqual({
				instance: true,
				label: 'Ana <a@x.co>',
				polluted: null,
			});
		} else {
			expect(res.status).toBe(400);
		}
	});

	test('nested dto() nodes become instances, and field initializers apply', async () => {
		expect(
			(
				await api.post('/shipping', {
					extra: 1,
					stops: [{ city: 'sp', x: 1 }],
					to: { city: 'rio', x: 1 },
				})
			).body,
		).toEqual({
			priority: 'normal',
			stops: [['AddressDto', 'SP']],
			to: ['AddressDto', 'RIO'],
		});
	});

	test('query DTOs coerce and become instances', async () => {
		expect((await api.get('/search?page=2')).body).toEqual({
			instance: true,
			query: { page: 2 },
		});
		expect((await api.get('/search?page=0')).status).toBe(400);
	});

	test('@Headers() typed with an AtaDTO is validated and an instance', async () => {
		expect((await api.get('/headers', { 'x-count': '7' })).body).toEqual({
			count: 7,
			instance: true,
		});
		expect((await api.get('/headers', { 'x-count': 'x' })).status).toBe(
			400,
		);
	});
});

describe('AtaDTO without the global pipe', () => {
	test('DTOs are not validated; inline schemas and headers still are', async () => {
		const api = await boot([DtoController], [AtaModule.forRoot()]);

		expect((await api.post('/users/ata', { name: 1 })).status).toBe(201);
		expect((await api.post('/inline', { name: 1 })).status).toBe(400);
		expect((await api.get('/headers', { 'x-count': 'x' })).status).toBe(
			400,
		);

		await api.close();
	});

	test('no AtaModule at all uses the library defaults', async () => {
		const api = await boot([DtoController]);

		expect(
			(await api.post('/inline', { extra: 1, name: 'A' })).body.body,
		).toEqual({
			extra: 1,
			name: 'A',
		});

		await api.close();
	});
});
