import { afterEach, describe, expect, test, vi } from 'vitest';

import { compile } from '../../src/core/compile';
import { AtaDTO, AtaValidationException, dto, t } from '../../src/index';
import type { AtaValidationOptions } from '../../src/types/options';

class CityDto extends AtaDTO(t.object({ name: t.string() })) {
	visited = false;

	get label() {
		return this.name.toUpperCase();
	}
}

const constructed: string[] = [];

class TripDto extends AtaDTO(
	t.object({
		from: dto(CityDto),
		stops: t.array(dto(CityDto)),
		notes: t.optional(t.string()),
	}),
) {
	createdBy = 'system';
	override notes = 'none';

	constructor() {
		super();
		constructed.push('trip');
	}
}

const input = () => ({
	from: { extra: 1, name: 'rio' },
	stops: [{ name: 'sp' }, { extra: 2, name: 'bh' }],
	unknown: true,
});

const run = (
	additional: AtaValidationOptions['additional'],
	value: unknown = input(),
) =>
	compile(
		TripDto.schema,
		{ additional, coerce: false },
		undefined,
		{ type: 'body' },
		TripDto,
	)(value) as TripDto & Record<string, unknown>;

// Code generation blocked, as under a strict CSP.
const withoutCodegen = () =>
	vi.stubGlobal(
		'Function',
		class {
			constructor() {
				throw new EvalError('blocked');
			}
		},
	);

afterEach(() => {
	vi.unstubAllGlobals();
	constructed.length = 0;
});

describe.each([
	['generated code', () => undefined],
	['closures', withoutCodegen],
])('DTO instances with %s', (_, setup) => {
	const build = (
		additional: AtaValidationOptions['additional'],
		value?: unknown,
	) => {
		setup();

		const runner = compile(
			TripDto.schema,
			{ additional, coerce: false },
			undefined,
			{ type: 'body' },
			TripDto,
		);

		vi.unstubAllGlobals();

		return runner(value ?? input()) as TripDto & Record<string, unknown>;
	};

	test.each(['strip', 'allow', 'reject'] as const)(
		"'%s': root and nested dto() nodes are instances",
		(additional) => {
			const value =
				additional === 'reject'
					? { from: { name: 'rio' }, stops: [{ name: 'sp' }] }
					: undefined;
			const trip = build(additional, value);

			expect(trip).toBeInstanceOf(TripDto);
			expect(trip.from).toBeInstanceOf(CityDto);
			expect(trip.from.label).toBe('RIO');
			expect(trip.stops.every((stop) => stop instanceof CityDto)).toBe(
				true,
			);
		},
	);

	test('the constructor runs: field initializers fill what the input does not set', () => {
		const trip = build('strip');

		expect(constructed).toEqual(['trip']);
		expect(trip.createdBy).toBe('system');
		expect(trip.notes).toBe('none');
		expect(trip.from.visited).toBe(false);
		expect(build('strip', { ...input(), notes: 'given' }).notes).toBe(
			'given',
		);
	});

	test("'strip' drops unknown keys inside instances; 'allow' keeps them", () => {
		const stripped = build('strip');

		expect(stripped).not.toHaveProperty('unknown');
		expect(stripped.from).not.toHaveProperty('extra');

		const allowed = build('allow');

		expect(allowed.unknown).toBe(true);
		expect((allowed.from as unknown as Record<string, unknown>).extra).toBe(
			1,
		);
		expect(
			(allowed.stops[1] as unknown as Record<string, unknown>).extra,
		).toBe(2);
	});
});

describe('DTO classes that cannot be built', () => {
	test('a constructor with required parameters fails at compile time, not per request', () => {
		class NeedsArgs extends AtaDTO(t.object({ a: t.string() })) {
			constructor(readonly service: unknown) {
				super();
			}
		}

		expect(() =>
			compile(
				NeedsArgs.schema,
				undefined,
				undefined,
				{ type: 'body' },
				NeedsArgs as never,
			),
		).toThrow(/must not require parameters/);
		expect(() => dto(NeedsArgs as never)).toThrow(
			/must not require parameters/,
		);
	});

	test('validation still runs before any constructor', () => {
		expect(() => run('strip', { from: { name: 1 }, stops: [] })).toThrow(
			AtaValidationException,
		);
		expect(constructed).toEqual([]);
	});
});
