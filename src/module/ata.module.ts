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

@Module({})
export class AtaModule extends ConfigurableModuleClass {
	static override forRoot(options: typeof OPTIONS_TYPE = {}) {
		return super.forRoot(options);
	}
}
