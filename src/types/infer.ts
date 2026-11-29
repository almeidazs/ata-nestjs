import type { Infer } from 'ata-validator';

/** Type-only key `dto()` brands a schema node with; it never exists at runtime. */
export declare const DTO_INSTANCE: unique symbol;

/** A schema node made by `dto(SomeDto)`: its value becomes a `SomeDto` instance. */
export interface DtoNode<I> {
	readonly [DTO_INSTANCE]: I;
}

/**
 * `Infer` from ata-validator, with nodes made by `dto()` typed as the DTO instance (methods and getters included)
 * at any depth: object properties, array items and record values.
 */
export type AtaInfer<S> = S extends DtoNode<infer I> ? I : Overlay<Infer<S>, S>;

// Walks the inferred type next to the schema and swaps only where a `dto()` node sits; anything else stays `Infer`'s.
type Overlay<T, S> =
	HasDto<S> extends false
		? T
		: T extends readonly unknown[]
			? S extends { items: infer I }
				? I extends readonly unknown[]
					? T
					: AtaInfer<I>[]
				: T
			: T extends object
				? S extends { properties: infer P }
					? {
							[K in keyof T]: K extends keyof P
								? Swap<T[K], P[K]>
								: T[K];
						}
					: S extends { additionalProperties: infer A }
						? { [K in keyof T]: AtaInfer<A> }
						: T
				: T;

// Keeps `undefined` and `null` the original type allowed (optional or nullable properties).
type Swap<V, S> =
	HasDto<S> extends false ? V : AtaInfer<S> | Extract<V, null | undefined>;

// Whether a `dto()` node sits anywhere in the schema, so plain schemas skip the walk entirely.
type HasDto<S, Depth extends unknown[] = []> = Depth['length'] extends 6
	? false
	: S extends DtoNode<unknown>
		? true
		: S extends { properties: infer P }
			? true extends {
					[K in keyof P]: HasDto<P[K], [...Depth, 0]>;
				}[keyof P]
				? true
				: false
			: S extends { items: infer I }
				? HasDto<I, [...Depth, 0]>
				: S extends { additionalProperties: infer A }
					? HasDto<A, [...Depth, 0]>
					: false;
