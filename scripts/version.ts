import pkg from '../package.json';

const file = Bun.file('src/index.ts');
const source = await file.text();
const block = `/** Your current version of [${pkg.name}](https://www.npmjs.com/package/${pkg.name}) */\nexport const version = '${pkg.version}';`;
const pattern = /(\/\*\*(?:(?!\*\/)[^])*\*\/\n)?export const version = .*/;

await Bun.write(
	file,
	pattern.test(source)
		? source.replace(pattern, block)
		: `${block}\n${source}`,
);
