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

	// 3. DTO class, validated by the global pipe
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
  Nest runs global pipes before parameter pipes, so a parameter with an inline schema should be typed with `Infer<...>`, not an `AtaDTO` class; otherwise it is validated twice and the global defaults apply first.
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

- `additional` applies to the root object only. `'strip'` and `'reject'` close it with `additionalProperties: false` unless the schema already decides; nested objects follow their own schema.
- `arrayFromSingle` wraps a single value (`?tag=a`) into an array for root properties typed as `array`.
- `errors: 'none'` skips error collection. Without coercion, stripping or defaults, it validates with ata's boolean fast path.
- Coercion, stripping and defaults change the request object in place; nothing is copied.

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

## License

[Apache-2.0](./LICENSE)
