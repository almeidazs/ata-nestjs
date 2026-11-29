/** Boots the benchmark app for one contender and prints `READY <port>`. Run by `http.ts`. */
import { contender } from './contenders';
import { createApp } from './shared/app';

const main = async () => {
	const app = await createApp(contender(process.argv[2]!));

	await app.listen(0, '127.0.0.1');

	const { port } = app.getHttpServer().address() as { port: number };

	process.stdout.write(`READY ${port}\n`);
};

void main();
