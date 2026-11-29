import 'reflect-metadata';
import { Controller, Get, Injectable, Scope } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, test } from 'vitest';

import { compile } from '../../src/core/compile';
import {
	AtaDTO,
	AtaModule,
	AtaReporter,
	AtaValidationException,
	dto,
	Query,
	t,
} from '../../src/index';
import { expectAtaError, validateFixture } from '../../src/testing';

class CityDto extends AtaDTO(t.object({ name: t.string() })) {}

describe('dto() under t.optional', () => {
	test('an optional nested DTO is still an instance', () => {
		class TripDto extends AtaDTO(
			t.object({ back: t.optional(dto(CityDto)) }),
		) {}

		expect(
			validateFixture(TripDto, { back: { name: 'rio' } }).back,
		).toBeInstanceOf(CityDto);
		expect(validateFixture(TripDto, {}).back).toBeUndefined();
	});
});

describe('AtaReporter', () => {
	test('lists the routes of request-scoped controllers', async () => {
		@Injectable({ scope: Scope.REQUEST })
		class Scoped {}

		@Controller('scoped')
		class ScopedController {
			constructor(readonly scoped: Scoped) {}

			@Get()
			list(@Query(t.object({ page: t.integer() })) query: unknown) {
				return query;
			}
		}

		const ref = await Test.createTestingModule({
			controllers: [ScopedController],
			imports: [AtaModule.forRoot()],
			providers: [Scoped],
		}).compile();
		const app = ref.createNestApplication({ logger: false });

		await app.init();

		expect(app.get(AtaReporter).rows).toEqual([
			expect.objectContaining({ path: '/scoped', target: 'query' }),
		]);

		await app.close();
	});
});

describe('expectAtaError', () => {
	const failure = () => {
		try {
			validateFixture(
				t.object({
					items: t.array(t.object({ sku: t.string() })),
					name: t.string(),
				}),
				{ items: [{}] },
				{ module: { errors: { format: 'class-validator' } } },
			);
		} catch (error) {
			return error as AtaValidationException;
		}

		throw new Error('expected a failure');
	};

	test('reads app.inject() responses (statusCode and a string body)', () => {
		const body = JSON.stringify(failure().getResponse());

		expectAtaError({ body, statusCode: 400 }, { path: '/items/0' });
	});

	test("'' only matches root messages in the class-validator format", () => {
		const response = { body: failure().getResponse(), status: 400 };

		expect(expectAtaError(response, { path: '' }).message).toBe(
			"must have required property 'name'",
		);
		expect(() =>
			expectAtaError(response, { message: /property 'sku'/, path: '' }),
		).toThrow();
	});
});

describe('DTO classes with accessors', () => {
	test('a getter without a setter over a schema property fails at compile time', () => {
		class Clash extends AtaDTO(t.object({ label: t.string() })) {
			// @ts-expect-error the schema declares `label` as a property
			get label() {
				return 'fixed';
			}
		}

		expect(() =>
			compile(
				Clash.schema,
				undefined,
				undefined,
				{ type: 'body' },
				Clash,
			),
		).toThrow(/label.*getter without a setter/);
	});

	test('a setter over a schema property receives the value', () => {
		class Normalized extends AtaDTO(t.object({ email: t.string() })) {
			#email = '';

			override get email() {
				return this.#email;
			}

			override set email(value: string) {
				this.#email = value.toLowerCase();
			}
		}

		const out = compile(
			Normalized.schema,
			undefined,
			undefined,
			{ type: 'body' },
			Normalized,
		)({
			email: 'ANA@X.CO',
		}) as Normalized;

		expect(out.email).toBe('ana@x.co');
		expect(() => new AtaValidationException([])).not.toThrow();
	});
});
