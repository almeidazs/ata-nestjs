import {
	t,
	type TComposite,
	type TObjectLike,
	type TOmit,
	type TPartial,
	type TPick,
} from 'ata-validator/t';

import { AtaDTO, type AtaDTOClass } from './ata-dto';

/** Any class built with `AtaDTO` from an object schema, including the mapped types below. */
interface SchemaOf<S extends TObjectLike> {
	readonly schema: S;
}

/**
 * DTO with every property of `dto` optional, e.g. for `PATCH`.
 *
 * @example
 * ```ts
 * export class UpdateUserDto extends PartialType(CreateUserDto) {}
 * ```
 */
export const PartialType = <const S extends TObjectLike>(
	dto: SchemaOf<S>,
): AtaDTOClass<TPartial<S>> => AtaDTO(t.partial(dto.schema));

/**
 * DTO with only the listed properties of `dto`.
 *
 * @example
 * ```ts
 * export class LoginDto extends PickType(CreateUserDto, ['email', 'password']) {}
 * ```
 */
export const PickType = <
	const S extends TObjectLike,
	const K extends ReadonlyArray<Extract<keyof S['properties'], string>>,
>(
	dto: SchemaOf<S>,
	keys: K,
): AtaDTOClass<TPick<S, K>> => AtaDTO(t.pick(dto.schema, keys));

/**
 * DTO with every property of `dto` except the listed ones.
 *
 * @example
 * ```ts
 * export class PublicUserDto extends OmitType(UserDto, ['password']) {}
 * ```
 */
export const OmitType = <
	const S extends TObjectLike,
	const K extends ReadonlyArray<Extract<keyof S['properties'], string>>,
>(
	dto: SchemaOf<S>,
	keys: K,
): AtaDTOClass<TOmit<S, K>> => AtaDTO(t.omit(dto.schema, keys));

/**
 * DTO with the properties of every given DTO; a property declared twice takes the last definition.
 * The result is one flat object schema, so `additional: 'strip'` and `'reject'` apply to all of it.
 *
 * @example
 * ```ts
 * export class CreatePostDto extends IntersectionType(PostDto, TimestampsDto) {}
 * ```
 */
export const IntersectionType = <
	const D extends ReadonlyArray<SchemaOf<TObjectLike>>,
>(
	...dtos: D
): AtaDTOClass<TComposite<{ [I in keyof D]: D[I]['schema'] }>> =>
	AtaDTO(
		t.composite(
			dtos.map((dto) => dto.schema) as { [I in keyof D]: D[I]['schema'] },
		),
	);
