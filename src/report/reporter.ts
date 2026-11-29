import {
	Inject,
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	Optional,
	RequestMethod,
} from '@nestjs/common';
import {
	METHOD_METADATA,
	PATH_METADATA,
	ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants.js';
import {
	ApplicationConfig,
	DiscoveryService,
	MetadataScanner,
	ModuleRef,
} from '@nestjs/core';
import { Validator } from 'ata-validator';

import { ATA_INLINE, ATA_OPTIONS, ATA_PIPE, ATA_SCHEMA } from '../constants';
import { AtaGlobalPipe } from '../pipes/global.pipe';
import { ATA_RETURNS } from '../response/returns';
import type { AtaModuleOptions, AtaSource } from '../types/options';

/** One validated value of one route. */
export interface AtaReportRow {
	/** HTTP method, e.g. `GET`. */
	method: string;
	/**
	 * Route path, global prefix included, e.g. `/api/users/:id`. Prefixes from `RouterModule` and URI versioning are
	 * not included.
	 */
	path: string;
	/** `Controller.handler`. */
	handler: string;
	/** What is validated: a request source, or `'response'` for `@Returns`. */
	target: AtaSource | 'response';
	/** Field name for a single-field parameter, e.g. `id` in `@Param('id', schema)`. */
	field?: string;
	/** How it is validated: an inline schema, an `AtaDTO` through the global pipe, or `@Returns`. */
	via: 'inline' | 'dto' | 'returns';
	/**
	 * Engine ata runs for the schema: `'codegen'` (generated JavaScript, the fast path), `'closure'` or
	 * `'interpreter'` (when code generation is blocked, e.g. by a strict CSP). `'unvalidated'` for an `AtaDTO`
	 * parameter that no global pipe validates.
	 */
	engine: 'codegen' | 'closure' | 'native' | 'interpreter' | 'unvalidated';
}

const SOURCES: Record<number, AtaSource> = {
	[3]: 'body',
	[4]: 'query',
	[5]: 'params',
	[6]: 'headers',
};

const joinPath = (...parts: string[]) =>
	`/${parts
		.flatMap((part) => part.split('/'))
		.filter(Boolean)
		.join('/')}`;

const first = (value: unknown) =>
	(Array.isArray(value) ? value[0] : value) as string | undefined;

/**
 * Lists, once the app has bootstrapped, every value ata-nestjs validates per route and the engine ata runs for it.
 *
 * By default it only warns: when a schema runs on the slower interpreter (code generation blocked) or when an
 * `AtaDTO` parameter has no global pipe to validate it. `AtaModule.forRoot({ report: true })` also logs the full
 * table. Inject it to read the rows, e.g. in tests or to generate docs.
 */
@Injectable()
export class AtaReporter implements OnApplicationBootstrap {
	private readonly logger = new Logger('AtaReporter');
	private computed: AtaReportRow[] = [];

	constructor(
		private readonly discovery: DiscoveryService,
		private readonly scanner: MetadataScanner,
		private readonly moduleRef: ModuleRef,
		@Optional()
		@Inject(ATA_OPTIONS)
		private readonly options?: AtaModuleOptions,
	) {}

	/** Every validated value of every route, as of bootstrap. */
	get rows(): readonly AtaReportRow[] {
		return this.computed;
	}

	onApplicationBootstrap() {
		this.computed = this.collect();

		const slow = this.computed.filter(
			(row) => row.engine === 'interpreter' || row.engine === 'closure',
		);
		const unvalidated = this.computed.filter(
			(row) => row.engine === 'unvalidated',
		);

		if (slow.length) {
			this.logger.warn(
				`${slow.length} schema(s) run on ata's slower ${slow[0]!.engine} engine, usually because code generation is ` +
					`blocked (a strict CSP, --disallow-code-generation-from-strings): ${slow.map(label).join(', ')}`,
			);
		}

		if (unvalidated.length) {
			this.logger.warn(
				`${unvalidated.length} AtaDTO parameter(s) are not validated: no AtaGlobalPipe is registered ` +
					`(AtaModule.forRoot({ globalPipe: true })): ${unvalidated.map(label).join(', ')}`,
			);
		}

		if (this.options?.report) this.logger.log(table(this.computed));
	}

	private collect(): AtaReportRow[] {
		const config = this.config();
		const prefix = config?.getGlobalPrefix() ?? '';
		const globalPipe = (config?.getGlobalPipes() ?? []).some(
			(pipe) => pipe instanceof AtaGlobalPipe,
		);
		const rows: AtaReportRow[] = [];
		// Shared DTOs and inline schemas need only one engine probe in this collection.
		const engines = new Map<object, AtaReportRow['engine']>();
		const engineOf = (schema: object) => {
			const cached = engines.get(schema);

			if (cached !== undefined) return cached;

			const engine = this.engineOf(schema);

			engines.set(schema, engine);

			return engine;
		};

		for (const wrapper of this.discovery.getControllers()) {
			const controller = wrapper.metatype as
				| (new () => object)
				| undefined;

			if (!controller || !wrapper.instance) continue;

			const base =
				first(Reflect.getMetadata(PATH_METADATA, controller)) ?? '';

			for (const name of this.scanner.getAllMethodNames(
				controller.prototype,
			)) {
				const handler = (
					controller.prototype as Record<string, unknown>
				)[name];

				if (typeof handler !== 'function') continue;

				const route = Reflect.getMetadata(
					PATH_METADATA,
					handler,
				) as unknown;

				if (route === undefined) continue;

				const verb = Reflect.getMetadata(METHOD_METADATA, handler) as
					| number
					| undefined;
				const row = {
					handler: `${controller.name}.${name}`,
					method: RequestMethod[verb ?? RequestMethod.GET] ?? 'GET',
					path: joinPath(prefix, base, first(route) ?? ''),
				};
				const args = (Reflect.getMetadata(
					ROUTE_ARGS_METADATA,
					controller,
					name,
				) ?? {}) as Record<
					string,
					{ index: number; data?: unknown; pipes?: unknown[] }
				>;
				const types = (Reflect.getMetadata(
					'design:paramtypes',
					controller.prototype,
					name,
				) ?? []) as unknown[];

				for (const [key, arg] of Object.entries(args)) {
					const pipe = (arg.pipes ?? []).find(
						(candidate) =>
							typeof candidate === 'function' &&
							(candidate as { [ATA_PIPE]?: unknown })[ATA_PIPE],
					) as
						| {
								[ATA_PIPE]: {
									field?: string;
									schema: object;
									source: AtaSource;
								};
						  }
						| undefined;

					if (pipe) {
						const info = pipe[ATA_PIPE];

						rows.push({
							...row,
							engine: engineOf(info.schema),
							...(info.field ? { field: info.field } : {}),
							target: info.source,
							via: 'inline',
						});
						continue;
					}

					// A DTO-typed @Body(), @Query() or @Param(): validated by the global pipe, when there is one.
					const source = SOURCES[Number(key.split(':')[0])];
					const type = types[arg.index] as
						| { [ATA_SCHEMA]?: object; [ATA_INLINE]?: true }
						| undefined;
					const schema = type?.[ATA_SCHEMA];

					if (
						!source ||
						!schema ||
						type[ATA_INLINE] ||
						source === 'headers'
					)
						continue;

					rows.push({
						...row,
						engine: globalPipe ? engineOf(schema) : 'unvalidated',
						...(typeof arg.data === 'string'
							? { field: arg.data }
							: {}),
						target: source,
						via: 'dto',
					});
				}

				const returns = Reflect.getMetadata(ATA_RETURNS, handler) as
					| object
					| undefined;

				if (returns) {
					rows.push({
						...row,
						engine: engineOf(returns),
						target: 'response',
						via: 'returns',
					});
				}
			}
		}

		return rows;
	}

	private config() {
		try {
			return this.moduleRef.get(ApplicationConfig, { strict: false });
		} catch {
			return undefined;
		}
	}

	private engineOf(schema: object): AtaReportRow['engine'] {
		try {
			return new Validator(schema, {
				formats: this.options?.formats,
				schemas: this.options?.schemas,
			}).engine();
		} catch {
			return 'interpreter';
		}
	}
}

const label = (row: AtaReportRow) =>
	`${row.method} ${row.path} ${row.target}${row.field ? `.${row.field}` : ''}`;

const table = (rows: readonly AtaReportRow[]) => {
	const head = ['Method', 'Path', 'Validates', 'Via', 'Engine'];
	const lines = rows.map((row) => [
		row.method,
		row.path,
		`${row.target}${row.field ? `.${row.field}` : ''}`,
		row.via,
		row.engine,
	]);
	const widths = head.map((title, index) =>
		Math.max(title.length, ...lines.map((line) => line[index]!.length)),
	);
	const format = (line: string[]) =>
		line.map((cell, index) => cell.padEnd(widths[index]!)).join('  ');

	return [
		`Validated routes (${rows.length}):`,
		format(head),
		...lines.map(format),
	].join('\n');
};
