import 'reflect-metadata';
import {
	type ExecutionContext,
	type NestInterceptor,
	StreamableFile,
} from '@nestjs/common';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { lastValueFrom, of, Subject } from 'rxjs';
import { describe, expect, test } from 'vitest';

import { Returns, t } from '../../src/index';

const interceptor = (): NestInterceptor => {
	class Host {
		handler() {}
	}
	const descriptor = Object.getOwnPropertyDescriptor(
		Host.prototype,
		'handler',
	)!;
	Returns(t.object({ id: t.integer() }), { validate: false })(
		Host.prototype,
		'handler',
		descriptor,
	);
	const [Interceptor] = Reflect.getMetadata(
		INTERCEPTORS_METADATA,
		descriptor.value,
	) as [new () => NestInterceptor];
	return new Interceptor();
};

describe('response projection operator reuse', () => {
	test('interleaved requests keep independent subscriptions and output objects', async () => {
		const instance = interceptor();
		const context = {} as ExecutionContext;
		const a = new Subject<unknown>();
		const b = new Subject<unknown>();
		const first = lastValueFrom(
			instance.intercept(context, { handle: () => a }) as ReturnType<
				typeof of
			>,
		);
		const second = lastValueFrom(
			instance.intercept(context, { handle: () => b }) as ReturnType<
				typeof of
			>,
		);

		b.next({ id: 2, secret: true });
		a.next({ id: 1, secret: true });
		a.complete();
		b.complete();

		expect(await first).toEqual({ id: 1 });
		expect(await second).toEqual({ id: 2 });
	});

	test('raw response values pass through by identity', async () => {
		const instance = interceptor();
		for (const value of [
			undefined,
			null,
			Buffer.from('a'),
			new StreamableFile(Buffer.from('b')),
		]) {
			const result = await lastValueFrom(
				instance.intercept({} as ExecutionContext, {
					handle: () => of(value),
				}) as ReturnType<typeof of>,
			);
			expect(result).toBe(value);
		}
	});
});
