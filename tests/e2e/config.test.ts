import { Controller, Get } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { afterEach, describe, expect, test } from 'vitest';

// A value import, as users write it: the class is what decorator metadata points at.
import { AtaConfigService } from '../../src/config';
import { AtaEnvError, defineSchema, env, t } from '../../src/index';
import { boot } from './setup';

const Env = t.object({
	APP_FEATURES: t.optional(t.array(t.string())),
	APP_PORT: defineSchema({ default: 3000, type: 'integer' }),
	APP_SECRET: t.string({ minLength: 8 }),
	APP_VERBOSE: t.optional(t.boolean()),
});

@Controller()
class ConfigController {
	// The type alias resolves to ConfigService for Nest's injection.
	constructor(private readonly config: AtaConfigService<typeof Env>) {}

	@Get('config')
	read() {
		const port: number = this.config.get('APP_PORT', { infer: true });

		return {
			features: this.config.get('APP_FEATURES', { infer: true }),
			port,
			verbose: this.config.get('APP_VERBOSE', { infer: true }),
		};
	}
}

const keys = ['APP_FEATURES', 'APP_PORT', 'APP_SECRET', 'APP_VERBOSE'];
const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
	for (const key of keys) {
		if (saved[key] === undefined) delete process.env[key];
		else process.env[key] = saved[key];
	}
});

// Async: `ConfigModule.forRoot` validates while the module is declared, so a bad environment throws right there.
const bootWith = async (vars: Record<string, string>) => {
	Object.assign(process.env, vars);

	return boot(
		[ConfigController],
		[
			ConfigModule.forRoot({
				ignoreEnvFile: true,
				isGlobal: true,
				validate: env(Env),
			}),
		],
	);
};

describe('env() with ConfigModule', () => {
	test('ConfigService reads coerced, defaulted variables', async () => {
		const api = await bootWith({
			APP_FEATURES: 'a, b',
			APP_PORT: '',
			APP_SECRET: 'long-enough',
			APP_VERBOSE: 'true',
		});

		expect((await api.get('/config')).body).toEqual({
			features: ['a', 'b'],
			port: 3000,
			verbose: true,
		});

		await api.close();
	});

	test('an invalid environment stops the bootstrap without leaking values', async () => {
		const error = await bootWith({
			APP_PORT: 'eighty',
			APP_SECRET: 'short',
		}).then(
			() => undefined,
			(e: unknown) => e,
		);

		expect(error).toBeInstanceOf(AtaEnvError);
		expect(
			(error as AtaEnvError).issues.map((issue) => issue.name).sort(),
		).toEqual(['APP_PORT', 'APP_SECRET']);
		expect(String(error)).not.toContain('eighty');
		expect(String(error)).not.toContain('short\n');
	});
});
