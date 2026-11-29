import { defineConfig } from 'tsdown';

export default defineConfig({
	clean: true,
	cwd: process.cwd(),
	deps: {
		neverBundle: true,
	},
	dts: true,
	entry: {
		config: 'src/config.ts',
		index: 'src/index.ts',
		testing: 'src/testing.ts',
	},
	fixedExtension: false,
	format: ['esm', 'cjs'],
	minify: true,
	platform: 'node',
	sourcemap: false,
	target: 'node20',
	treeshake: true,
	tsconfig: 'tsconfig.build.json',
});
