import { ATA_CLASS, ATA_SCHEMA } from '../constants';
import { assertConstructible } from '../core/copy';
import type { AtaInfer, DtoNode } from '../types/infer';

/**
 * Creates a DTO base class from a schema. The instance type is `AtaInfer<S>`, so the type is written once,
 * and the schema is available as `static schema`.
 *
 * Parameters typed with the class are validated by `AtaGlobalPipe` (`@Body()`, `@Query()`, `@Param()`)
 * or by `@Headers()` itself, and receive an instance of the class: `body instanceof CreateUserDTO`, methods and
 * getters work. The constructor runs, including field initializers; nested objects stay plain unless the schema
 * uses `dto(NestedDto)` at that node.
 *
 * Derive DTOs with `PartialType`, `PickType`, `OmitType` and `IntersectionType`.
 *
 * @param schema JSON Schema built with `t` or `defineSchema`.
 *
 * @example
 * ```ts
 * export class CreateUserDTO extends AtaDTO(t.object({ name: t.string() })) {}
 *
 * @Post()
 * create(@Body() body: CreateUserDTO) {}
 * ```
 */
/**
 * A class made by `AtaDTO`: instances are `AtaInfer<S>`, the schema is `static schema`.
 *
 * Exported functions name this type in their signatures, so declaration files reference it instead of expanding
 * `AtaInfer` (which, inlined, makes declaration emit run out of memory).
 */
export interface AtaDTOClass<S> {
	new (): AtaInfer<S>;
	readonly schema: S;
}

export const AtaDTO = <const S extends object>(schema: S): AtaDTOClass<S> => {
	abstract class Dto {
		static readonly schema = schema;
		static readonly [ATA_SCHEMA] = schema;
	}

	return Dto as unknown as AtaDTOClass<S>;
};

/**
 * Uses a DTO class inside another schema: the value at that node becomes an instance of the class, at any depth,
 * and its type is the class instance.
 *
 * @example
 * ```ts
 * class AddressDto extends AtaDTO(t.object({ city: t.string() })) {
 * 	get label() {
 * 		return this.city.toUpperCase();
 * 	}
 * }
 *
 * class UserDto extends AtaDTO(
 * 	t.object({ address: dto(AddressDto), previous: t.array(dto(AddressDto)) }),
 * ) {}
 *
 * // body.address instanceof AddressDto, body.address.label works
 * ```
 */
export const dto = <
	C extends (abstract new () => object) & { readonly schema: object },
>(
	cls: C,
): C['schema'] & DtoNode<InstanceType<C>> => {
	assertConstructible(cls);

	return { ...cls.schema, [ATA_CLASS]: cls } as never;
};
