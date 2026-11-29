// Compile-time checks, run by `bun run check:types`.
import {
	AtaDTO,
	env,
	type Infer,
	IntersectionType,
	OmitType,
	PartialType,
	PickType,
	t,
} from '../../src/index';

const User = t.object({
	age: t.integer(),
	email: t.string(),
	nickname: t.optional(t.string()),
});

class UserDto extends AtaDTO(User) {}
class AddressDto extends AtaDTO(t.object({ city: t.string() })) {}

class UpdateUserDto extends PartialType(UserDto) {}
class LoginDto extends PickType(UserDto, ['email', 'nickname']) {}
class PublicUserDto extends OmitType(UserDto, ['email']) {}
class UserWithAddressDto extends IntersectionType(UserDto, AddressDto) {}

export const checks = [
	{} satisfies UpdateUserDto,
	{ email: 'a' } satisfies LoginDto,
	{ age: 1 } satisfies PublicUserDto,
	{ age: 1, city: 'x', email: 'a' } satisfies UserWithAddressDto,
	{ age: 1, email: 'a' } satisfies Infer<typeof User> as UserDto,
];

// @ts-expect-error `age` stays required
export const missingAge: PublicUserDto = {};

// @ts-expect-error only declared keys can be picked
PickType(UserDto, ['unknown']);

// @ts-expect-error `city` comes from the second DTO
export const missingCity: UserWithAddressDto = { age: 1, email: 'a' };

// `env()` returns the schema's type.
const Env = t.object({ PORT: t.integer(), DEBUG: t.optional(t.boolean()) });
const config = env(Env)({});

export const port: number = config.PORT;
export const debug: boolean | undefined = config.DEBUG;

// @ts-expect-error undeclared variables are not part of the type
export const home = config.HOME;
