import 'reflect-metadata';
import type { INestApplication, ModuleMetadata, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';

/** HTTP adapter under test: `ADAPTER=fastify` or Express by default (see scripts/test-matrix.ts). */
export const ADAPTER =
	process.env.ADAPTER === 'fastify' ? 'fastify' : 'express';

export interface Response {
	status: number;
	// oxlint-disable-next-line typescript/no-explicit-any -- response bodies are asserted field by field
	body: any;
	/** Response `content-type`; not enumerable, so `toEqual({ body, status })` ignores it. */
	readonly type: string | null;
}

export interface Client {
	app: INestApplication;
	get: (path: string, headers?: Record<string, string>) => Promise<Response>;
	post: (path: string, body: unknown) => Promise<Response>;
	close: () => Promise<void>;
}

/** Boots `controllers` on a random port with the adapter under test. */
export const boot = async (
	controllers: Type[],
	imports: ModuleMetadata['imports'] = [],
): Promise<Client> => {
	const ref = await Test.createTestingModule({
		controllers,
		imports,
	}).compile();
	const app =
		ADAPTER === 'fastify'
			? ref.createNestApplication(
					new (
						await import('@nestjs/platform-fastify')
					).FastifyAdapter(),
					{ logger: false },
				)
			: ref.createNestApplication({ logger: false });

	await app.listen(0, '127.0.0.1');

	const url = (await app.getUrl()).replace('[::1]', '127.0.0.1');
	const send = async (path: string, init: RequestInit): Promise<Response> => {
		const res = await fetch(url + path, init);
		const text = await res.text();

		let body: unknown = text;

		try {
			body = text ? JSON.parse(text) : undefined;
		} catch {
			// Not JSON (a file, a plain string): keep the text.
		}

		return Object.defineProperty({ body, status: res.status }, 'type', {
			value: res.headers.get('content-type'),
		}) as Response;
	};

	return {
		app,
		close: () => app.close(),
		get: (path, headers) => send(path, { headers }),
		// Fastify rejects `content-type: application/json` without a body, so only requests with one send it.
		post: (path, body) =>
			send(path, {
				body: JSON.stringify(body),
				headers: { 'content-type': 'application/json' },
				method: 'POST',
			}),
	};
};
