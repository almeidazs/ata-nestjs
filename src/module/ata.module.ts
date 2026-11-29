import { ConfigurableModuleBuilder, Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';

import { ATA_OPTIONS } from '../constants';
import { AtaGlobalPipe } from '../pipes/global.pipe';
import type { AtaModuleOptions } from '../types/options';

const { ConfigurableModuleClass, OPTIONS_TYPE } =
	new ConfigurableModuleBuilder<AtaModuleOptions>({
		optionsInjectionToken: ATA_OPTIONS,
	})
		.setClassMethodName('forRoot')
		.setExtras({ globalPipe: false }, (definition, { globalPipe }) => ({
			...definition,
			exports: [...(definition.exports ?? []), ATA_OPTIONS],
			global: true,
			providers: globalPipe
				? [
						...(definition.providers ?? []),
						{ provide: APP_PIPE, useClass: AtaGlobalPipe },
					]
				: definition.providers,
		}))
		.build();

/**
 * Global module that configures validation once for the whole app.
 *
 * - `forRoot(options?)`: static {@link AtaModuleOptions}.
 * - `forRootAsync({ imports, inject, useFactory })`: options from a factory, e.g. read from `ConfigService`.
 *
 * Both accept `globalPipe: true` to register {@link AtaGlobalPipe}, which validates parameters typed with an `AtaDTO` class.
 * It stays outside the async factory because it decides which providers are registered.
 *
 * The module is optional: without it, decorators use the library defaults.
 *
 * @example
 * ```ts
 * @Module({
 * 	imports: [
 * 		AtaModule.forRoot({
 * 			globalPipe: true,
 * 			defaults: { query: { additional: 'strip' } },
 * 		}),
 * 	],
 * })
 * export class AppModule {}
 * ```
 */
@Module({})
export class AtaModule extends ConfigurableModuleClass {
	/** Configures validation with static options. */
	static override forRoot(options: typeof OPTIONS_TYPE = {}) {
		return super.forRoot(options);
	}
}
