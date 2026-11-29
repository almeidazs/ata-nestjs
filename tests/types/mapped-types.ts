// Compile-time checks, run by `bun run check:types`.
import {
	AtaDTO,
	dto,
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

// `dto()` nodes are typed as the class instance, at any depth.
class CityDto extends AtaDTO(t.object({ city: t.string() })) {
	get label() {
		return this.city.toUpperCase();
	}
}

class TripDto extends AtaDTO(
	t.object({
		from: dto(CityDto),
		stops: t.array(dto(CityDto)),
		back: t.optional(dto(CityDto)),
		name: t.string(),
	}),
) {}

declare const trip: TripDto;

export const fromLabel: string = trip.from.label;
export const stopLabel: string = trip.stops[0]!.label;
export const backLabel: string | undefined = trip.back?.label;
export const tripName: string = trip.name;

// @ts-expect-error `back` is optional
export const backRequired: string = trip.back.label;
