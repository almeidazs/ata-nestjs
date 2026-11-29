import 'reflect-metadata';
import {
	Body,
	Controller,
	Get,
	type INestApplication,
	Module,
	Param,
	Post,
	Query,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import type { Contender } from './contender';

/**
 * The same controller for every contender: Nest's own decorators, the contender's DTO as the parameter type,
 * and the contender's pipe registered globally. Handlers echo the validated value.
 */
export const createApp = async (
	contender: Contender,
): Promise<INestApplication> => {
	@Controller()
	class BenchController {
		@Post('users')
		createUser(@Body() body: unknown) {
			return body;
		}

		@Post('orders')
		createOrder(@Body() body: unknown) {
			return body;
		}

		@Get('users')
		listUsers(@Query() query: unknown) {
			return query;
		}

		@Get('users/:id')
		findUser(@Param() params: unknown) {
			return params;
		}
	}

	// What `emitDecoratorMetadata` writes for `body: CreateUserDto`, set per contender.
	const paramType = (method: keyof BenchController, type: unknown) =>
		Reflect.defineMetadata(
			'design:paramtypes',
			[type],
			BenchController.prototype,
			method,
		);

	paramType('createUser', contender.types['create-user']);
	paramType('createOrder', contender.types['create-order']);
	paramType('listUsers', contender.types['list-users']);
	paramType('findUser', contender.types['find-user']);

	@Module({ controllers: [BenchController] })
	class BenchModule {}

	const app = await NestFactory.create(BenchModule, { logger: false });

	app.useGlobalPipes(contender.pipe());

	return app;
};
