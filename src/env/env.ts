import { type Infer, Validator, type ValidationError } from 'ata-validator';
import type { TObjectLike } from 'ata-validator/t';

/** One invalid environment variable: its name and why, never its value. */
export interface AtaEnvIssue {
	name: string;
	message: string;
}

/** Thrown by `env()` when the environment does not match the schema; `issues` lists every invalid variable. */
export class AtaEnvError extends Error {
	constructor(readonly issues: AtaEnvIssue[]) {
		super(
			`Invalid environment variables:\n${issues
				.map((issue) => `  ${issue.name}: ${issue.message}`)
				.join('\n')}`,
		);
		this.name = 'AtaEnvError';
	}
}

export interface AtaEnvOptions {
	/** Separator for variables declared as arrays: `TAGS=a,b` becomes `['a', 'b']`. Defaults to `','`. */
	separator?: string;
}

const isArraySchema = (schema: unknown) => {
	const type = (schema as { type?: unknown } | undefined)?.type;

	return type === 'array' || (Array.isArray(type) && type.includes('array'));
};

/** Name of the variable an error is about: the first path segment, or the missing property for `required`. */
const nameOf = (error: ValidationError) => {
	const path =
		(error as ValidationError & { path?: string }).path ??
		error.instancePath;
	const [first] = path.split('/').slice(1);

	return first ?? String(error.params.missingProperty ?? '(root)');
};

/**
 * Validates environment variables against an object schema and returns them typed, coerced and with defaults filled.
 * Made for `ConfigModule.forRoot({ validate: env(Env) })`, and usable on its own: `env(Env)(process.env)`.
 *
 * Before validating, only declared variables are kept, an empty string counts as unset (`FOO=` in a `.env` file), and
 * variables declared as arrays are split on `separator`. Strings are coerced like query strings: `'8080'` to `8080`,
 * `'true'`/`'1'` to `true`, `'false'`/`'0'` to `false`.
 *
 * On failure it throws `AtaEnvError` listing every invalid variable and the reason, never the value, which may be a
 * secret.
 *
 * @example
 * ```ts
 * const Env = t.object({
 * 	DATABASE_URL: t.string({ format: 'uri' }),
 * 	PORT: t.integer({ default: 3000 }),
 * 	DEBUG: t.optional(t.boolean()),
 * });
 *
 * @Module({ imports: [ConfigModule.forRoot({ validate: env(Env) })] })
 * export class AppModule {}
 * ```
 */
export const env = <const S extends TObjectLike>(
	schema: S,
	{ separator = ',' }: AtaEnvOptions = {},
) => {
	const properties = schema.properties as Record<string, unknown>;
	const keys = Object.keys(properties);
	const arrays = new Set(
		keys.filter((key) => isArraySchema(properties[key])),
	);
	const validator = new Validator(schema, { coerceTypes: true });

	return (config: Record<string, unknown>): Infer<S> => {
		const input: Record<string, unknown> = {};

		for (const key of keys) {
			const value = config[key];

			if (value === undefined || value === '') continue;

			input[key] =
				arrays.has(key) && typeof value === 'string'
					? value.split(separator).map((item) => item.trim())
					: value;
		}

		const result = validator.validate(input);

		if (!result.valid) {
			throw new AtaEnvError(
				result.errors.map((error) => ({
					message: error.message,
					name: nameOf(error),
				})),
			);
		}

		return result.data as Infer<S>;
	};
};
