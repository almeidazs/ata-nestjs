<h1 align="center">ata-nestjs</h1>

<h3 align="center">NestJS validation at the speed of compiled JSON Schema</h3>

<p align="center">
  Validation, DTOs and response contracts for <a href="https://nestjs.com">NestJS</a>, powered by <a href="https://www.npmjs.com/package/ata-validator">ata-validator</a>.
</p>

<p align="center">
  Write the schema once. Get the type, the runtime check and the contract from it.<br/>
  <strong>Compiled validation, generated DTO copies and reusable response projection.</strong>
</p>

<br/>

<h2 align="center">The whole idea</h2>

```ts
import { AtaDTO, Body, Param, Query, t, type Infer } from 'ata-nestjs';

const CreateUser = t.object({
	name: t.string({ minLength: 1 }),
	email: t.string({ format: 'email' }),
});

const ListUsers = t.object({
	page: t.integer({ minimum: 1 }),
	tags: t.optional(t.array(t.string())),
});

export class CreateUserDto extends AtaDTO(CreateUser) {}

@Controller('users')
export class UsersController {
	@Post()
	create(@Body() body: CreateUserDto) {} // validated, stripped, an instance of the class

	@Get(':id')
	find(@Param('id', t.string({ format: 'uuid' })) id: string) {}

	@Get()
	list(@Query(ListUsers) query: Infer<typeof ListUsers>) {} // "?page=2&tags=a" arrives as { page: 2, tags: ['a'] }
}
```

<p align="center">
  No decorator on every property. No <code>class-transformer</code>. No second schema for the types.<br/>
  The type is inferred from the schema. Each pipe configuration caches its validator and generated copier;<br/>
  global DTO runners initialize on first use and are reused by later requests.
</p>

```bash
npm install ata-nestjs ata-validator
```

Register `AtaModule.forRoot({ globalPipe: true })` to validate DTO-typed parameters globally. Inline schema decorators also work without the module.

<br/>

<h2 align="center">What you stop writing</h2>

<div align="center">

| | class-validator | ata-nestjs |
| --- | --- | --- |
| A DTO | a class with a decorator per property | `AtaDTO(schema)`, type inferred |
| Query coercion | `@Type(() => Number)` on each field | on by default for query, params and headers |
| Unknown fields | `whitelist: true` and nested DTO classes | schema-driven `strip`, `reject` or `allow` |
| Nested DTOs | `@ValidateNested()` + `@Type(() => AddressDto)` | `dto(AddressDto)`, an instance at any depth |
| Derived DTOs | `@nestjs/mapped-types` | `PartialType`, `PickType`, `OmitType`, `IntersectionType` |
| Response leaks | `@Exclude()` on the fields you remember | `@Returns(PublicUser)` keeps only what it declares |
| Env checks | a hand-written `validate` function | `ConfigModule.forRoot({ validate: env(Env) })` |
| Error bodies | one fixed shape | `ata`, RFC 9457 `problem+json`, or class-validator's own |
| Testing a DTO | boot a module, or call the validator by hand | `validateFixture(Dto, input)`, `expectAtaError(res, { path })` |

</div>

<br/>

<h2 align="center">Declare response fields</h2>

```ts
@Get(':id')
@Returns(PublicUser)
find(@Param('id') id: string) {
	return this.users.findOne(id); // passwordHash, internal ids: gone, at every depth
}
```

<p align="center">
  With the default <code>validate: 'dev'</code>, responses are checked against their JSON contract unless<br/>
  <code>NODE_ENV=production</code>. Production keeps stripping and reuses the projection operator.
</p>

`@Returns` strips declared object, array, tuple and record paths. Subtrees behind `$ref`, unions and other unsupported keywords keep their own rules; a bootstrap warning names those paths. Inline schemas that need stripping, or explicitly project those subtrees before returning them. Set `{ validate: true }` to check responses in production too; validation includes JSON normalization for values such as `Date` and `toJSON`.

<br/>

<h2 align="center">An environment checked at boot</h2>

```ts
import { ConfigModule } from '@nestjs/config';
import { env, t } from 'ata-nestjs';
import { AtaConfigService } from 'ata-nestjs/config';

const Env = t.object({
	DATABASE_URL: t.string({ format: 'uri' }),
	PORT: t.integer({ default: 3000 }),
	DEBUG: t.optional(t.boolean()),
});

@Module({
	imports: [ConfigModule.forRoot({ isGlobal: true, validate: env(Env) })],
})
export class AppModule {}

@Injectable()
export class Server {
	constructor(private readonly config: AtaConfigService<typeof Env>) {}

	get port() {
		return this.config.get('PORT', { infer: true }); // number, 3000 when unset
	}
}
```

<p align="center">
  Every invalid variable listed at once, coerced from strings, and never a secret printed in the error.
</p>

<br/>

<h2 align="center">Configure once</h2>

```ts
import { AtaModule } from 'ata-nestjs';

@Module({
	imports: [
		AtaModule.forRoot({
			globalPipe: true, // every AtaDTO parameter, validated
			defaults: { query: { additional: 'strip' } },
			errors: { format: 'problem+json' },
		}),
	],
})
export class AppModule {}
```

<p align="center">
  Per-source defaults, per-route overrides, custom formats and your own exception when you need one.<br/>
  It runs next to class-validator's <code>ValidationPipe</code>, so you can migrate one controller at a time.
</p>

<br/>

<h2 align="center">Choose error detail</h2>

```ts
@Post()
create(@Body(CreateUser, { errors: 'first' }) body: Infer<typeof CreateUser>) {}
```

| Policy | Response detail | Collection |
| --- | --- | --- |
| `all` (default) | Every error | Full detailed collection |
| `first` | The same first error as `all` | Stops detailed collection early for compatible schemas; otherwise uses the original collector |
| `none` | `errors: []` | Skips detailed error collection |

The specialized `first` collector is compiled on the first rejected value and shared by schema identity. References, composition, custom formats or registries, and arrays with multiple error sites retain the original collection path to preserve error order. The [error-policy benchmark](./benchmark/README.md#error-policies) covers both the optimized and fallback cases.

DTO constructors and field initializers run when instances are created. Nested objects become class instances where the schema uses `dto(NestedDto)`; use an inline schema with `Infer` when plain data is enough. Runner caches belong to each application pipe, and cached inline pipe classes use weak DTO keys so unused applications and dynamic DTOs can be collected.

<br/>

<h2 align="center">Performance</h2>

<p align="center">Built-package measurements on Bun 1.4.4; request outputs are verified before timing:</p>

<div align="center">

| | ata-nestjs | nestjs-zod | class-validator |
| --- | ---: | ---: | ---: |
| Flat body | **213 ns** | 567 ns | 75.1 µs |
| Nested body, 20 items | **4.96 µs** | 21.3 µs | 833 µs |
| Query with coercion | **175 ns** | 551 ns | 46.1 µs |
| UUID route param | **174 ns** | 310 ns | 22.5 µs |
| 400 with 4 errors | **3.59 µs** | 19.9 µs | 103 µs |
| `@Returns`, 20 users | **7.94 µs** | 29.2 µs | 1.45 ms\* |

</div>

<p align="center">
  * Response projection uses class-transformer with <code>excludeExtraneousValues</code>.<br/>
  ata-nestjs runs with response validation disabled in production; Zod validates while projecting.
</p>

These are per-call measurements, including input construction and the benchmark's await or RxJS overhead. The response row excludes final JSON encoding. The refreshed reports use three rounds, five 50 ms samples per round and 150 ms warmup, with low priority on one CPU. See the [Node.js and Bun reports](./benchmark/README.md#reading-the-results) for round ranges, versions and run metadata.

The [HTTP reports](./benchmark/README.md#reading-the-results) measure the complete Nest/Express path with five connections and short samples. The load generator shares the pinned CPU with the server, so their throughput describes that constrained setup. Small differences inside the recorded ranges do not establish a speedup.

The [error-policy reports](./benchmark/README.md#error-policies) compare `all`, `first` and `none` on the current package. The separate [before/after diagnostic](./benchmark/results/quick-wins.json) records the optimization work on Node.js: compatible 64-field rejection fell from 14.2 to 4.5 µs, with sampled allocations falling from 14.3 to 1.3 KB per call. Those source measurements describe that fixture; compilation and bootstrap gains in the same file are separate from request latency.

<br/>

<h2 align="center">Runs where you do</h2>

<p align="center">
  NestJS 10 and 11 · Express and Fastify · Node.js and Bun<br/>
  Every combination tested on every change.
</p>
