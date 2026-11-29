import { AtaDTO, AtaGlobalPipe, t } from 'ata-nestjs';

import type { Contender } from '../shared/contender';

const CreateUser = t.object({
	age: t.integer({ maximum: 150, minimum: 0 }),
	email: t.string({ format: 'email' }),
	name: t.string({ maxLength: 100, minLength: 1 }),
	newsletter: t.optional(t.boolean()),
	role: t.enum(['admin', 'member']),
});

const CreateOrder = t.object({
	coupon: t.optional(t.string()),
	customer: t.object({
		email: t.string({ format: 'email' }),
		id: t.string({ format: 'uuid' }),
	}),
	items: t.array(
		t.object({
			price: t.number({ exclusiveMinimum: 0 }),
			quantity: t.integer({ maximum: 1000, minimum: 1 }),
			sku: t.string({ pattern: '^SKU-\\d{4}$' }),
		}),
		{ maxItems: 100, minItems: 1 },
	),
});

const ListUsers = t.object({
	limit: t.integer({ maximum: 100, minimum: 1 }),
	page: t.integer({ minimum: 1 }),
	sort: t.optional(t.enum(['name', 'createdAt'])),
	tags: t.optional(t.array(t.string())),
});

const FindUser = t.object({ id: t.string({ format: 'uuid' }) });

class CreateUserDto extends AtaDTO(CreateUser) {}
class CreateOrderDto extends AtaDTO(CreateOrder) {}
class ListUsersDto extends AtaDTO(ListUsers) {}
class FindUserDto extends AtaDTO(FindUser) {}

export const ataNestjs: Contender = {
	name: 'ata-nestjs',
	packages: ['ata-nestjs', 'ata-validator'],
	// Other contenders strip unknown query keys; ata-nestjs rejects them by default.
	pipe: () =>
		new AtaGlobalPipe({ defaults: { query: { additional: 'strip' } } }),
	types: {
		'create-order': CreateOrderDto,
		'create-user': CreateUserDto,
		'find-user': FindUserDto,
		'list-users': ListUsersDto,
	},
};
