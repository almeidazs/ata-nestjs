import { expect, test } from 'vitest';

import pkg from '../../package.json';
import { version } from '../../src/index';

test('version matches package.json', () => {
	expect(version).toBe(pkg.version);
});
