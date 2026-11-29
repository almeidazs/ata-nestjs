import { ValidationPipe } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
	ArrayMaxSize,
	ArrayMinSize,
	IsArray,
	IsBoolean,
	IsEmail,
	IsIn,
	IsInt,
	IsNumber,
	IsOptional,
	IsPositive,
	IsString,
	IsUUID,
	Length,
	Matches,
	Max,
	Min,
	ValidateNested,
} from 'class-validator';

import type { Contender } from '../shared/contender';

class CreateUserDto {
	@IsString() @Length(1, 100) name!: string;
	@IsEmail() email!: string;
	@IsInt() @Min(0) @Max(150) age!: number;
	@IsIn(['admin', 'member']) role!: string;
	@IsOptional() @IsBoolean() newsletter?: boolean;
}

class CustomerDto {
	@IsUUID() id!: string;
	@IsEmail() email!: string;
}

class ItemDto {
	@Matches(/^SKU-\d{4}$/) sku!: string;
	@IsInt() @Min(1) @Max(1000) quantity!: number;
	@IsNumber() @IsPositive() price!: number;
}

class CreateOrderDto {
	@ValidateNested() @Type(() => CustomerDto) customer!: CustomerDto;

	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(100)
	@ValidateNested({ each: true })
	@Type(() => ItemDto)
	items!: ItemDto[];

	@IsOptional() @IsString() coupon?: string;
}

class ListUsersDto {
	@Type(() => Number) @IsInt() @Min(1) page!: number;
	@Type(() => Number) @IsInt() @Min(1) @Max(100) limit!: number;
	@IsOptional() @IsIn(['name', 'createdAt']) sort?: string;

	@IsOptional()
	@Transform(({ value }) => (Array.isArray(value) ? value : [value]))
	@IsString({ each: true })
	tags?: string[];
}

class FindUserDto {
	@IsUUID() id!: string;
}

export const classValidator: Contender = {
	name: 'class-validator',
	packages: ['class-validator', 'class-transformer'],
	// The setup Nest's docs recommend: strip unknown properties, transform into DTO instances.
	pipe: () => new ValidationPipe({ transform: true, whitelist: true }),
	types: {
		'create-order': CreateOrderDto,
		'create-user': CreateUserDto,
		'find-user': FindUserDto,
		'list-users': ListUsersDto,
	},
};
