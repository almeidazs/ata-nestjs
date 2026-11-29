import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// `NEST_DIR` points at a node_modules with another Nest version (see scripts/test-matrix.ts); every `@nestjs/*`
// import, from tests and sources alike, resolves there.
const nestDir = process.env.NEST_DIR;

export default defineConfig({
	plugins: [
		// esbuild does not emit decorator metadata, which Nest's DI and `AtaDTO` parameters rely on.
		swc.vite({
			jsc: {
				target: 'es2022',
				transform: { decoratorMetadata: true, legacyDecorator: true },
			},
		}),
	],
	resolve: nestDir
		? {
				alias: [
					{
						find: /^@nestjs\/(.*)$/,
						replacement: `${nestDir}/@nestjs/$1`,
					},
				],
			}
		: undefined,
	test: {
		include: ['tests/**/*.test.ts'],
		pool: 'threads',
	},
});
