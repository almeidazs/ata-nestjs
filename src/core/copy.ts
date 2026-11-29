import type { Schema } from '../types/compile';
import { isStrippable } from './shape';

export type Copier = (value: unknown) => unknown;

/**
 * `Object.assign`, except that an own `__proto__` key (`JSON.parse` creates one from `"__proto__"` in a body) is copied
 * as a key: assigning it would replace the target's prototype with an object from the request.
 */
export const assignOwn = (target: object, source: object) => {
	if (!Object.hasOwn(source, '__proto__'))
		return Object.assign(target, source);

	for (const key of Object.keys(source)) {
		Object.defineProperty(target, key, {
			configurable: true,
			enumerable: true,
			value: (source as Record<string, unknown>)[key],
			writable: true,
		});
	}

	return target;
};

const isNode = (value: unknown): value is Schema =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

// Same rule as the reshape in shape.ts: record values are walked only without `patternProperties`.
const isRecord = (node: Schema) =>
	isNode(node.additionalProperties) && node.patternProperties === undefined;

const isArraySchema = (node: Schema) =>
	node.items !== undefined || node.prefixItems !== undefined;

/** One step of the copy, written once as code and once as closures for where code generation is blocked. */
interface Plan {
	/** Generated expression that copies `access`, or `undefined` when the value is kept as is. */
	code: (access: string) => string | undefined;
	/** The same copy as a closure, or `undefined` when the value is kept as is. */
	run: Copier | undefined;
	/** Name of the generated function. */
	name?: string;
}

const KEEP: Plan = { code: () => undefined, run: undefined };

/**
 * Builds the deep copy behind `additional: 'strip'`: a new object per strippable node holding only its declared keys,
 * new arrays only where an item needs copying, and everything else shared by reference.
 *
 * Copying instead of deleting keeps V8 objects in fast mode (a `delete` costs ~3.5x per object on Node).
 * Generated code gives each node one hidden class: required keys in a literal, optional keys behind a check.
 * Where code generation is blocked, closures do the same work.
 *
 * `proto` becomes the prototype of the root copy, so an `AtaDTO` parameter is an instance of its class.
 * Returns `undefined` when there is nothing to strip, or when a declared `__proto__` key could only be written
 * as the prototype.
 */
export const createCopier = (
	schema: Schema,
	proto?: object,
): Copier | undefined => {
	const functions: string[] = [];
	const legacy =
		typeof schema.$schema === 'string' &&
		/draft-0\d|2019-09/.test(schema.$schema);
	let count = 0;
	let unsafe = false;

	const plan = (node: unknown, root: boolean): Plan => {
		if (!isNode(node)) return KEEP;
		if (isStrippable(node)) return objectPlan(node, root);
		if (isArraySchema(node)) return arrayPlan(node);
		if (isRecord(node)) return recordPlan(node);

		return KEEP;
	};

	const objectPlan = (node: Schema, root: boolean): Plan => {
		const properties = node.properties as Schema;
		const keys = Object.keys(properties);

		if (keys.includes('__proto__')) unsafe = true;

		const required = new Set(node.required as string[] | undefined);
		const children = keys.map((key) => ({
			inherited: key in Object.prototype,
			key,
			plan: plan(properties[key], false),
			required: required.has(key),
		}));
		const withProto = root && proto !== undefined;
		const name = `o${count++}`;
		const read = (key: string) => `v[${JSON.stringify(key)}]`;
		// `v.constructor !== undefined` is true for any object: names on Object.prototype need an own-key check.
		const present = (key: string) =>
			key in Object.prototype
				? `Object.hasOwn(v, ${JSON.stringify(key)}) && ${read(key)} !== undefined`
				: `${read(key)} !== undefined`;
		const value = (child: (typeof children)[number]) =>
			child.plan.code(read(child.key)) ?? read(child.key);
		const requiredKeys = children.filter((child) => child.required);
		const optionalKeys = children.filter((child) => !child.required);
		const create = withProto
			? [
					'const o = Object.create(P);',
					...requiredKeys.map(
						(child) =>
							`o[${JSON.stringify(child.key)}] = ${value(child)};`,
					),
				]
			: [
					`const o = { ${requiredKeys
						.map(
							(child) =>
								`${JSON.stringify(child.key)}: ${value(child)}`,
						)
						.join(', ')} };`,
				];

		functions.push(
			[
				`function ${name}(v) {`,
				"if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;",
				...create,
				...optionalKeys.map(
					(child) =>
						`if (${present(child.key)}) o[${JSON.stringify(child.key)}] = ${value(child)};`,
				),
				'return o;',
				'}',
			].join('\n'),
		);

		return {
			code: (access) => `${name}(${access})`,
			name,
			run: (input) => {
				if (
					typeof input !== 'object' ||
					input === null ||
					Array.isArray(input)
				) {
					return input;
				}

				const source = input as Record<string, unknown>;
				const out: Record<string, unknown> = withProto
					? (Object.create(proto) as Record<string, unknown>)
					: {};

				for (const child of children) {
					const item = source[child.key];

					if (
						child.required ||
						(item !== undefined &&
							(!child.inherited ||
								Object.hasOwn(source, child.key)))
					) {
						out[child.key] = child.plan.run
							? child.plan.run(item)
							: item;
					}
				}

				return out;
			},
		};
	};

	// A record (`additionalProperties` is a schema): every own key stays, declared ones through their own plan and the
	// rest through the value plan. Nothing to do unless some value needs copying.
	const recordPlan = (node: Schema): Plan => {
		const properties = (
			isNode(node.properties) ? node.properties : {}
		) as Schema;
		const declared = Object.keys(properties).map((key) => ({
			key,
			plan: plan(properties[key], false),
		}));
		const rest = plan(node.additionalProperties, false);

		if (
			rest.run === undefined &&
			declared.every((entry) => entry.plan.run === undefined)
		) {
			return KEEP;
		}

		const name = `r${count++}`;
		const is = (key: string) => `k === ${JSON.stringify(key)}`;
		const copied = declared.filter((entry) => entry.plan.run !== undefined);
		const kept = declared.filter((entry) => entry.plan.run === undefined);
		// Declared keys use their own plan, then the value plan applies to the rest.
		const pick = [
			...copied.map(
				(entry) => `${is(entry.key)} ? ${entry.plan.code('v[k]')} : `,
			),
			rest.run && kept.length
				? `${kept.map((entry) => is(entry.key)).join(' || ')} ? v[k] : `
				: '',
			rest.code('v[k]') ?? 'v[k]',
		].join('');

		functions.push(
			[
				`function ${name}(v) {`,
				"if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;",
				'const o = {};',
				'for (const k in v) {',
				'if (!Object.hasOwn(v, k)) continue;',
				`const x = ${pick};`,
				// `o.__proto__ = x` would set the prototype.
				"if (k === '__proto__') Object.defineProperty(o, k, { configurable: true, enumerable: true, value: x, writable: true });",
				'else o[k] = x;',
				'}',
				'return o;',
				'}',
			].join('\n'),
		);

		const plans = new Map(declared.map((entry) => [entry.key, entry.plan]));

		return {
			code: (access) => `${name}(${access})`,
			name,
			run: (input) => {
				if (
					typeof input !== 'object' ||
					input === null ||
					Array.isArray(input)
				) {
					return input;
				}

				const source = input as Record<string, unknown>;
				const out: Record<string, unknown> = {};

				for (const key of Object.keys(source)) {
					const step = plans.has(key) ? plans.get(key)! : rest;
					const value = step.run
						? step.run(source[key])
						: source[key];

					if (key === '__proto__') {
						Object.defineProperty(out, key, {
							configurable: true,
							enumerable: true,
							value,
							writable: true,
						});
					} else {
						out[key] = value;
					}
				}

				return out;
			},
		};
	};

	const arrayPlan = (node: Schema): Plan => {
		// The tuple keywords of the root's dialect, as ata reads them: `prefixItems` + `items` from 2020-12 on (the
		// default), `items: [...]` + `additionalItems` up to 2019-09. The other dialect's keywords are ignored.
		const tuple = legacy
			? Array.isArray(node.items)
				? node.items
				: []
			: Array.isArray(node.prefixItems)
				? node.prefixItems
				: [];
		const rest = legacy
			? Array.isArray(node.items)
				? node.additionalItems
				: node.items
			: Array.isArray(node.items)
				? undefined
				: node.items;
		const heads = tuple.map((item) => plan(item, false));
		const tail = plan(rest, false);

		if (
			tail.run === undefined &&
			heads.every((head) => head.run === undefined)
		) {
			return KEEP;
		}

		const name = `a${count++}`;
		const item = (index: number) => {
			const head = heads[index];

			return head?.code('v[i]') ?? 'v[i]';
		};
		const each =
			heads.length === 0
				? (tail.code('v[i]') ?? 'v[i]')
				: `${heads.map((_, index) => `i === ${index} ? ${item(index)} : `).join('')}${tail.code('v[i]') ?? 'v[i]'}`;

		functions.push(
			[
				`function ${name}(v) {`,
				'if (!Array.isArray(v)) return v;',
				'const n = v.length;',
				'const r = new Array(n);',
				`for (let i = 0; i < n; i++) r[i] = ${each};`,
				'return r;',
				'}',
			].join('\n'),
		);

		return {
			code: (access) => `${name}(${access})`,
			name,
			run: (input) => {
				if (!Array.isArray(input)) return input;

				return input.map((value, index) => {
					const step = index < heads.length ? heads[index]! : tail;

					return step.run ? step.run(value) : value;
				});
			},
		};
	};

	const root = plan(schema, true);

	if (unsafe || root.run === undefined) return undefined;

	try {
		return new Function(
			'P',
			`${functions.join('\n')}\nreturn ${root.name};`,
		)(proto) as Copier;
	} catch {
		return root.run;
	}
};

/**
 * Builds the instance for an `AtaDTO` parameter whose root the strip copy does not create ('allow', 'reject'):
 * a new object with the DTO prototype and the declared keys, written as generated code (~4x faster on Node than
 * `Object.assign(Object.create(proto), value)`, and free when V8 elides the allocation).
 *
 * With `extras`, unknown keys are kept: a `for...in` count spots them and only then falls back to `assignOwn`.
 * Returns `undefined` when the root declares no properties, declares `__proto__`, or code generation is blocked.
 */
export const createInstancer = (
	schema: Schema,
	proto: object,
	extras: boolean,
): Copier | undefined => {
	if (!isNode(schema.properties)) return undefined;

	const keys = Object.keys(schema.properties);

	if (keys.includes('__proto__')) return undefined;

	const required = new Set(schema.required as string[] | undefined);
	const read = (key: string) => `v[${JSON.stringify(key)}]`;
	const present = (key: string) =>
		key in Object.prototype
			? `Object.hasOwn(v, ${JSON.stringify(key)}) && ${read(key)} !== undefined`
			: `${read(key)} !== undefined`;
	const assign = (key: string) =>
		`o[${JSON.stringify(key)}] = ${read(key)};${extras ? ' m++;' : ''}`;
	const body = [
		"if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;",
		...(extras
			? ['let n = 0;', 'for (const k in v) n++;', 'let m = 0;']
			: []),
		'const o = Object.create(P);',
		...keys.map((key) =>
			required.has(key)
				? assign(key)
				: `if (${present(key)}) { ${assign(key)} }`,
		),
		extras ? 'return m === n ? o : A(o, v);' : 'return o;',
	];

	try {
		return new Function(
			'P',
			'A',
			`return function (v) {\n${body.join('\n')}\n};`,
		)(proto, assignOwn) as Copier;
	} catch {
		return undefined;
	}
};
