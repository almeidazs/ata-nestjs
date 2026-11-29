import 'reflect-metadata';
import {
	type ArgumentsHost,
	type CallHandler,
	Logger,
	type NestInterceptor,
} from '@nestjs/common';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import type { HttpAdapterHost } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { afterEach, describe, expect, test, vi } from 'vitest';

import {
	AtaProblemFilter,
	AtaValidationException,
	defineSchema,
	Returns,
	t,
} from '../../src/index';

const environment = process.env.NODE_ENV;

afterEach(() => {
	process.env.NODE_ENV = environment;
});

const interceptorFor = (schema: object): NestInterceptor => {
	class Host {
		handler() {}
	}

	const descriptor = Object.getOwnPropertyDescriptor(
		Host.prototype,
		'handler',
	)!;

	Returns(schema)(Host.prototype, 'handler', descriptor);

	const [Interceptor] = Reflect.getMetadata(
		INTERCEPTORS_METADATA,
		descriptor.value,
	) as [new () => NestInterceptor];

	return new Interceptor();
};

const respond = (interceptor: NestInterceptor, value: unknown) =>
	lastValueFrom(
		interceptor.intercept(
			{
				getClass: () => class Ctrl {},
				getHandler: () => function handler() {},
			} as never,
			{ handle: () => of(value) } as CallHandler,
		) as never,
	);

describe('@Returns with primitives', () => {
	test('a primitive that breaks the schema is caught outside production', async () => {
		process.env.NODE_ENV = 'test';

		await expect(
			respond(interceptorFor(t.object({ a: t.string() })), 'oops'),
		).rejects.toThrow('Response does not match @Returns schema');
		await expect(respond(interceptorFor(t.string()), 'fine')).resolves.toBe(
			'fine',
		);
		await expect(respond(interceptorFor(t.integer()), 7)).resolves.toBe(7);
	});
});

describe('AtaProblemFilter outside HTTP', () => {
	const exception = new AtaValidationException(
		[{ code: 'X', keyword: 'k', message: 'm', path: '/a' }],
		'problem+json',
	);
	// A microservice app has no HTTP adapter.
	const filter = new AtaProblemFilter({
		httpAdapter: undefined,
	} as unknown as HttpAdapterHost);

	test('rpc: answers with the problem body as the error, like Nest RPC filters', async () => {
		const host = { getType: () => 'rpc' } as unknown as ArgumentsHost;
		const result = filter.catch(exception, host) as unknown as ReturnType<
			typeof of
		>;

		await expect(lastValueFrom(result)).rejects.toMatchObject({
			status: 400,
			title: 'Bad Request',
		});
	});

	test('ws: emits the problem body as an exception event, like Nest WS filters', () => {
		const events: unknown[] = [];
		const host = {
			getType: () => 'ws',
			switchToWs: () => ({
				getClient: () => ({
					emit: (...args: unknown[]) => events.push(args),
				}),
			}),
		} as unknown as ArgumentsHost;

		filter.catch(exception, host);

		expect(events).toEqual([
			['exception', expect.objectContaining({ status: 400 })],
		]);
	});
});

describe('@Returns on schemas it cannot strip everywhere', () => {
	test('warns at bootstrap about every subtree that keeps unknown fields', () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => {});

		interceptorFor(
			defineSchema({
				$defs: {
					Address: {
						properties: { city: { type: 'string' } },
						type: 'object',
					},
				},
				properties: {
					address: { $ref: '#/$defs/Address' },
					contact: {
						anyOf: [{ type: 'string' }, { type: 'object' }],
					},
					name: { type: 'string' },
				},
				type: 'object',
			}),
		);
		interceptorFor(
			t.object({
				name: t.string(),
				tags: t.array(t.object({ a: t.string() })),
			}),
		);

		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toMatch(
			/\/address.*\/contact|\/contact.*\/address/,
		);

		warn.mockRestore();
	});
});
