/**
 * `ata-nestjs/config`: `@nestjs/config` integration, kept out of the main entry so the package does not need it.
 *
 * @module
 */
import { ConfigService } from '@nestjs/config';
import type { Infer } from 'ata-validator';

/**
 * `ConfigService` typed by the schema given to `env()`: `get` knows every variable, its type and that it is set.
 *
 * It is also a value (`ConfigService` itself), so it works as a constructor parameter type: decorator metadata needs
 * a value to point at, which a plain type alias would not give it. Import it with `import`, not `import type`.
 *
 * @example
 * ```ts
 * import { AtaConfigService } from 'ata-nestjs/config';
 *
 * constructor(private readonly config: AtaConfigService<typeof Env>) {}
 *
 * const port = this.config.get('PORT', { infer: true }); // number
 * ```
 */
export type AtaConfigService<S> = ConfigService<Infer<S>, true>;

export const AtaConfigService = ConfigService as unknown as new <S>(
	...args: ConstructorParameters<typeof ConfigService>
) => AtaConfigService<S>;

export {
	AtaEnvError,
	type AtaEnvIssue,
	type AtaEnvOptions,
	env,
} from './env/env';
