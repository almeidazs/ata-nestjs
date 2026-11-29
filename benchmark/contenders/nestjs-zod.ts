import { createZodDto, ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';

import type { Contender } from '../shared/contender';

const CreateUser = z.object({
	age: z.int().min(0).max(150),
	email: z.email(),
	name: z.string().min(1).max(100),
	newsletter: z.boolean().optional(),
	role: z.enum(['admin', 'member']),
});

const CreateOrder = z.object({
	coupon: z.string().optional(),
	customer: z.object({ email: z.email(), id: z.uuid() }),
	items: z
		.array(
			z.object({
				price: z.number().positive(),
				quantity: z.int().min(1).max(1000),
				sku: z.string().regex(/^SKU-\d{4}$/),
			}),
		)
		.min(1)
		.max(100),
});

const ListUsers = z.object({
	limit: z.coerce.number().int().min(1).max(100),
	page: z.coerce.number().int().min(1),
	sort: z.enum(['name', 'createdAt']).optional(),
	tags: z.preprocess(
		(value) =>
			value === undefined || Array.isArray(value) ? value : [value],
		z.array(z.string()).optional(),
	),
});

const FindUser = z.object({ id: z.uuid() });

class CreateUserDto extends createZodDto(CreateUser) {}
class CreateOrderDto extends createZodDto(CreateOrder) {}
class ListUsersDto extends createZodDto(ListUsers) {}
class FindUserDto extends createZodDto(FindUser) {}

export const nestjsZod: Contender = {
	name: 'nestjs-zod',
	packages: ['nestjs-zod', 'zod'],
	// z.object strips unknown keys by default.
	pipe: () => new ZodValidationPipe(),
	types: {
		'create-order': CreateOrderDto,
		'create-user': CreateUserDto,
		'find-user': FindUserDto,
		'list-users': ListUsersDto,
	},
};
