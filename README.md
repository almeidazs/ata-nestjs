# ata-nestjs

NestJS validation powered by [ata-validator](https://www.npmjs.com/package/ata-validator): JSON Schema compiled to plain JavaScript once at bootstrap, typed end to end with `Infer`.

## Install

```bash
bun add ata-nestjs ata-validator
```

Peer dependencies: `@nestjs/common`, `@nestjs/core` (10 or 11), `reflect-metadata`, `rxjs`.

## Usage

```ts
import { Body, Query, Param, Headers, AtaDTO, t, type Infer } from 'ata-nestjs';

const CreateUser = t.object({
	name: t.string({ minLength: 1 }),
	email: t.string({ format: 'email' }),
});

@Controller('users')
export class UsersController {
	// 1. Inline schema
	@Post()
	create(@Body(CreateUser) body: Infer<typeof CreateUser>) {}

	// 2. Single field
	@Get(':id')
	find(@Param('id', t.string({ format: 'uuid' })) id: string) {}

	// 3. DTO class, validated by the global pipe; `body` is a CreateUserDto instance
	@Post('dto')
	create2(@Body() body: CreateUserDto) {}

	// 4. Per-route options
	@Get()
	list(@Query(ListQuery, { additional: 'strip', errors: 'none' }) q: Infer<typeof ListQuery>) {}
}

export class CreateUserDto extends AtaDTO(CreateUser) {}
```

`t`, `Infer` and `defineSchema` are re-exported from `ata-validator`.

Every decorator accepts `(schema, options?)` for the whole source and `(field, schema, options?)` for a single field. Without a schema it behaves like the Nest decorator. `Headers` also runs pipes, unlike Nest's `@Headers()`; header names are lowercase. `AtaBody`, `AtaQuery`, `AtaParam` and `AtaHeaders` are aliases for when you don't want to shadow Nest's names.

## DTOs

`AtaDTO(schema)` returns a class whose instance type is `Infer<typeof schema>`, so the type is written once. A parameter typed with it receives an instance: `body instanceof CreateUserDto` holds and methods or getters declared on the class work. The constructor does not run, so field initializers do not apply, and nested objects stay plain.

Derive DTOs like with `@nestjs/mapped-types`:

```ts
import { IntersectionType, OmitType, PartialType, PickType } from 'ata-nestjs';

export class UpdateUserDto extends PartialType(CreateUserDto) {}
export class LoginDto extends PickType(CreateUserDto, ['email']) {}
export class PublicUserDto extends OmitType(UserDto, ['password']) {}
export class AuditedUserDto extends IntersectionType(CreateUserDto, AuditDto) {}
```

An inline schema on a parameter typed with a DTO wins: `@Body(Loose, { additional: 'allow' }) body: UserDto` is validated once, by `Loose` and its options, and still receives a `UserDto` instance.

## Module

Configure once in the root module. It is global.

```ts
@Module({
	imports: [
		AtaModule.forRoot({
			globalPipe: true,
			defaults: {
				body: { coerce: false, additional: 'strip' },
				query: { coerce: true, additional: 'reject', arrayFromSingle: true },
				params: { coerce: true },
				headers: { coerce: true, additional: 'allow' },
			},
			errors: { format: 'ata', exceptionFactory: undefined },
			schemas: [],
			formats: {},
		}),
	],
})
export class AppModule {}
```

`AtaModule.forRootAsync({ globalPipe, imports, inject, useFactory })` takes the same options from a factory. `globalPipe` stays outside the factory because it decides which providers are registered.

The module is optional: without it, decorators use the library defaults below.

- `globalPipe`: registers `AtaGlobalPipe`, which validates `@Body()`, `@Query()` and `@Param()` parameters typed with an `AtaDTO` class and ignores everything else. It can run alongside class-validator's `ValidationPipe` during a migration. It reads the parameter type from `emitDecoratorMetadata` (on in Nest's default `tsconfig`). `@Headers()` typed with an `AtaDTO` is validated by the decorator itself, with or without the global pipe.
- `schemas`: schemas available to `$ref`.
- `formats`: custom `format` checkers, `(value: string) => boolean`.

## Options

Precedence: decorator > `defaults[source]` in the module > library default.

| Option            | Values                          | body    | query    | params  | headers |
| ----------------- | ------------------------------- | ------- | -------- | ------- | ------- |
| `coerce`          | `boolean`                       | `false` | `true`   | `true`  | `true`  |
| `additional`      | `'allow' \| 'strip' \| 'reject'` | `strip` | `reject` | `allow` | `allow` |
| `arrayFromSingle` | `boolean`                       | `false` | `true`   | `false` | `false` |
| `errors`          | `'all' \| 'first' \| 'none'`     | `all`   | `all`    | `all`   | `all`   |

- `additional` applies at every depth: the root, nested objects, record values, array and tuple items (tuples as the root's `$schema` dialect defines them, 2020-12 by default). It governs objects with `properties` that do not set `additionalProperties` or `patternProperties` themselves; objects inside `anyOf`, `oneOf`, `allOf` or behind `$ref` keep their own rules.
- `'strip'` returns a copy with the declared keys only, generated per schema, instead of deleting keys (which slows objects down on V8). `'reject'` fails with an `additionalProperties` error pointing at the object.
- `arrayFromSingle` wraps a single value (`?tag=a`) into an array for root properties typed as `array`.
- `errors: 'none'` skips error collection. Without coercion, stripping, defaults or a DTO, it validates with ata's boolean fast path.
- Coercion and defaults change the request object in place.

## Errors

Invalid input throws `AtaValidationException` (a `BadRequestException`):

```json
{
	"statusCode": 400,
	"error": "Bad Request",
	"message": "Validation failed",
	"errors": [{ "code": "ATA3009", "path": "/email", "message": "must match format \"email\"", "keyword": "format" }]
}
```

With `errors: 'none'`, `errors` is `[]`. Single-field paths start with the field name (`/id`).

`exceptionFactory(errors, { type, field?, metatype? })` replaces the exception; whatever it returns is thrown.

## Performance

Against the NestJS validation setups people actually run, on the same inputs, verified to do the same work, on Node.js 24:

| Pipe cost per call                          | ata-nestjs | nestjs-zod     | class-validator |
| ------------------------------------------- | ---------: | -------------: | --------------: |
| Flat body, 5 fields                         | 146 ns     | 442 ns (3.0x)  | 9.0 µs (62x)    |
| Nested body, 20 items, extras at every depth | 3.2 µs    | 8.5 µs (2.7x)  | 118 µs (37x)    |
| Query string with coercion                  | 109 ns     | 389 ns (3.6x)  | 6.3 µs (58x)    |
| UUID route param                            | 143 ns     | 179 ns (1.3x)  | 3.1 µs (21x)    |
| Invalid body, 400 with 4 errors             | 1.9 µs     | 10.7 µs (5.7x) | 15.4 µs (8.1x)  |

Every row includes stripping unknown keys at every depth and returning a DTO instance. Through a full Nest app on Express, small requests are bound by the framework and every fast validator lands near no validation at all; ata-nestjs stays there on every valid scenario, serves 12% more nested-body requests than nestjs-zod and 3.8x more than class-validator, and 1.4x / 1.6x more 400s.

Methodology, fairness rules and full tables: [`benchmark/`](./benchmark). Reproduce with `bun run bench` and `bun run bench:http`.

## Development

```bash
bun run test          # unit, end-to-end and property-based tests on Node.js
bun run test:bun      # the same suite on Bun
bun run test:matrix   # Nest 10 and 11 x Express and Fastify x Node.js and Bun, in parallel
bun run check         # types, lint, tests and package build
```

The end-to-end tests boot real Nest apps; `ADAPTER=fastify` switches the HTTP adapter and `NEST_DIR` points `@nestjs/*` at another install (`tests/compat/nest10`, set up by `test:matrix`).

## License

[Apache-2.0](./LICENSE)
