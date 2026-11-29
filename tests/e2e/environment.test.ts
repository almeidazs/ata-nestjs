import { Controller } from '@nestjs/common';
import { version } from '@nestjs/core/package.json';
import { expect, test } from 'vitest';

import { ADAPTER, boot } from './setup';

@Controller()
class EmptyController {}

// Guards the compatibility matrix: a misconfigured run would silently test the default versions.
test(`runs on Nest ${process.env.NEST_MAJOR ?? 'from the project'} with ${ADAPTER}`, async () => {
	if (process.env.NEST_MAJOR)
		expect(version.split('.')[0]).toBe(process.env.NEST_MAJOR);

	const api = await boot([EmptyController]);

	expect(api.app.getHttpAdapter().getType()).toBe(ADAPTER);

	await api.close();
});
