import type { Infer } from 'ata-validator';

import { ATA_SCHEMA } from '../constants';

/**
 * Creates a DTO base class from a schema. The instance type is `Infer<S>`, so the type is written once,
 * and the schema is available as `static schema`.
 *
 * Parameters typed with the class are validated by `AtaGlobalPipe` (`@Body()`, `@Query()`, `@Param()`)
 * or by `@Headers()` itself, and receive an instance of the class: `body instanceof CreateUserDTO`, methods and
 * getters work. The constructor does not run, so field initializers do not apply; nested objects stay plain.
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
export const AtaDTO = <const S extends object>(schema: S) => {
	abstract class Dto {
		static readonly schema = schema;
		static readonly [ATA_SCHEMA] = schema;
	}

	return Dto as unknown as { new (): Infer<S>; readonly schema: S };
};
