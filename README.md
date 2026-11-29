<h1 align="center">ata-nestjs</h1>

<h3 align="center">NestJS validation at the speed of compiled JSON Schema</h3>

<p align="center">
  Validation, DTOs and response contracts for <a href="https://nestjs.com">NestJS</a>, powered by <a href="https://www.npmjs.com/package/ata-validator">ata-validator</a>.
</p>

<p align="center">
  Write the schema once. Get the type, the runtime check and the contract from it.<br/>
  <strong>3x faster than nestjs-zod. Up to 90x faster than class-validator.</strong>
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
  The type is inferred from the schema, and the schema is compiled to plain JavaScript once, at bootstrap.
</p>

```bash
npm install ata-nestjs ata-validator
```

<br/>

<h2 align="center">What you stop writing</h2>

<div align="center">

| | class-validator | ata-nestjs |
| --- | --- | --- |
| A DTO | a class with a decorator per property | `AtaDTO(schema)`, type inferred |
| Query coercion | `@Type(() => Number)` on each field | on by default for query, params and headers |
| Unknown fields | `whitelist: true` and nested DTO classes | stripped at every depth, without `delete` |
| Nested DTOs | `@ValidateNested()` + `@Type(() => AddressDto)` | `dto(AddressDto)`, an instance at any depth |
| Derived DTOs | `@nestjs/mapped-types` | `PartialType`, `PickType`, `OmitType`, `IntersectionType` |
| Response leaks | `@Exclude()` on the fields you remember | `@Returns(PublicUser)` keeps only what it declares |
| Env checks | a hand-written `validate` function | `ConfigModule.forRoot({ validate: env(Env) })` |
| Error bodies | one fixed shape | `ata`, RFC 9457 `problem+json`, or class-validator's own |
| Testing a DTO | boot a module, or call the validator by hand | `validateFixture(Dto, input)`, `expectAtaError(res, { path })` |

</div>

<br/>

<h2 align="center">Responses that cannot leak</h2>

```ts
@Get(':id')
@Returns(PublicUser)
find(@Param('id') id: string) {
	return this.users.findOne(id); // passwordHash, internal ids: gone, at every depth
}
```

<p align="center">
  In development the response is also checked against its contract,<br/>
  so a drift shows up in your tests, not in your clients.
</p>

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

<h2 align="center">Performance</h2>

<p align="center">The same requests, verified to do the same work, on Bun 1.4:</p>

<div align="center">

| | ata-nestjs | nestjs-zod | class-validator |
| --- | ---: | ---: | ---: |
| Flat body | **157 ns** | 2.9x slower | 82x slower |
| Nested body, 20 items | **3.3 µs** | 2.8x slower | 59x slower |
| Query with coercion | **122 ns** | 3.4x slower | 96x slower |
| UUID route param | **89 ns** | 1.9x slower | 45x slower |
| 400 with 4 errors | **1.2 µs** | 3.6x slower | 16x slower |
| `@Returns`, 20 users | **2.8 µs** | 3.7x slower | 155x slower\* |

</div>

<p align="center">
  Through a full Nest app, valid requests run at the speed of no validation at all,<br/>
  with 7.8x the throughput of class-validator on nested bodies and 2.1x on 400s.
</p>

<p align="center">
  * class-transformer with <code>excludeExtraneousValues</code>. Node.js numbers, methodology and full tables in <a href="./benchmark">benchmark/</a>.
</p>

<br/>

<h2 align="center">Runs where you do</h2>

<p align="center">
  NestJS 10 and 11 · Express and Fastify · Node.js and Bun<br/>
  Every combination tested on every change.
</p>
