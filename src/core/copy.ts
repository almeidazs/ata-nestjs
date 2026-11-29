import { ATA_CLASS } from '../constants';
import type { Schema } from '../types/compile';
import { isStrippable } from './shape';

export type Copier = (value: unknown) => unknown;

/** A DTO class the copy instantiates: `new Dto()`, then the validated values. */
export type DtoClass = abstract new () => object;

/**
 * `Object.assign`, except that an own `__proto__` key (`JSON.parse` creates one from `"__proto__"` in a body) is copied
 * as a key: assigning it would replace the target's prototype with an object from the request.
 */
export const assignOwn = (target: object, source: object) => {
	if (!Object.hasOwn(source, '__proto__'))
		return Object.assign(target, source);

	for (const key of Object.keys(source))
		define(target, key, (source as Record<string, unknown>)[key]);

	return target;
};

const define = (target: object, key: string, value: unknown) =>
	Object.defineProperty(target, key, {
		configurable: true,
		enumerable: true,
		value,
		writable: true,
	});

/** Copies the keys of `source` that `declared` does not hold, keeping a `__proto__` key a key. */
const copyExtras = (
	target: Record<string, unknown>,
	source: object,
	declared: Set<string>,
) => {
	for (const key of Object.keys(source)) {
		if (declared.has(key)) continue;

		const value = (source as Record<string, unknown>)[key];

		if (key === '__proto__') define(target, key, value);
		else target[key] = value;
	}

	return target;
};

/**
 * Rejects a DTO class whose constructor requires arguments: the copy calls `new Dto()` with none, and finding out on
 * the first request would be too late.
 */
export const assertConstructible = (dto: DtoClass) => {
	if (dto.length > 0) {
		throw new TypeError(
			`${dto.name || 'DTO class'}: ata-nestjs instantiates DTOs with \`new ${dto.name || 'Dto'}()\`, so the ` +
				`constructor must not require parameters (it declares ${dto.length}).`,
		);
	}
};

/**
 * Rejects a getter without a setter over a declared property: assigning the validated value would throw in strict code
 * and be ignored in sloppy code, so neither would deliver the value. A setter is fine: it receives the value.
 */
export const assertAssignable = (dto: DtoClass, keys: readonly string[]) => {
	for (const key of keys) {
		for (
			let proto = dto.prototype as object | null;
			proto && proto !== Object.prototype;
			proto = Object.getPrototypeOf(proto)
		) {
			const descriptor = Object.getOwnPropertyDescriptor(proto, key);

			if (!descriptor) continue;

			if (descriptor.get && !descriptor.set) {
				throw new TypeError(
					`${dto.name || 'DTO class'}: \`${key}\` is declared in the schema but the class defines a getter without ` +
						'a setter for it, so the validated value could not be assigned. Rename the getter or add a setter.',
				);
			}

			break;
		}
	}
};

const isNode = (value: unknown): value is Schema =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isObject = (value: unknown) =>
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

export interface CopierOptions {
	/**
	 * - `'strip'`: every strippable object becomes a new object with its declared keys only (`additional: 'strip'`).
	 * - `'keep'`: unknown keys stay; only the paths that lead to a DTO class are rebuilt (`'allow'`, `'reject'`).
	 */
	mode: 'strip' | 'keep';
	/** Class of the root object: the `AtaDTO` the parameter is typed with. Nested classes come from `dto()`. */
	rootClass?: DtoClass;
}

/**
 * Builds the deep copy that strips unknown keys and turns DTO nodes into instances.
 *
 * Copying instead of deleting keeps V8 objects in fast mode (a `delete` costs ~3.5x per object on Node). Generated code
 * gives each node one hidden class: required keys in a literal (or assigned right after `new Dto()`), optional keys
 * behind a check. Subtrees with nothing to do are shared by reference. Where code generation is blocked, closures do
 * the same work.
 *
 * Returns `undefined` when there is nothing to do, or when a declared `__proto__` key could only be written as the
 * prototype.
 */
export const createCopier = (
	schema: Schema,
	{ mode, rootClass }: CopierOptions,
): Copier | undefined => {
	const functions: string[] = [];
	const classes: DtoClass[] = [];
	const sets: Set<string>[] = [];
	const legacy =
		typeof schema.$schema === 'string' &&
		/draft-0\d|2019-09/.test(schema.$schema);
	let count = 0;
	let unsafe = false;

	const classOf = (node: Schema, root: boolean) => {
		const cls =
			(node[ATA_CLASS as never] as DtoClass | undefined) ??
			(root ? rootClass : undefined);

		if (cls) assertConstructible(cls);

		return cls;
	};

	const plan = (node: unknown, root: boolean): Plan => {
		if (!isNode(node)) return KEEP;

		const cls = classOf(node, root);
		const objectLike =
			isNode(node.properties) &&
			(mode === 'strip'
				? isStrippable(node)
				: node.patternProperties === undefined);

		if (objectLike) return objectPlan(node, cls);

		const base = isArraySchema(node)
			? arrayPlan(node)
			: isRecord(node)
				? recordPlan(node)
				: KEEP;

		return cls ? instancePlan(base, cls) : base;
	};

	// A class on a node the object plan does not build (a record, a node with `patternProperties`): copy it whole into
	// a new instance.
	const instancePlan = (base: Plan, cls: DtoClass): Plan => {
		const index = classes.push(cls) - 1;
		const name = `i${count++}`;
		const inner = base.code('v') ?? 'v';

		functions.push(
			[
				`function ${name}(v) {`,
				"if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;",
				`return A(new C[${index}](), ${inner});`,
				'}',
			].join('\n'),
		);

		return {
			code: (access) => `${name}(${access})`,
			name,
			run: (input) =>
				isObject(input)
					? assignOwn(
							new (cls as new () => object)(),
							(base.run ? base.run(input) : input) as object,
						)
					: input,
		};
	};

	const objectPlan = (node: Schema, cls: DtoClass | undefined): Plan => {
		const properties = node.properties as Schema;
		const keys = Object.keys(properties);
		const required = new Set(node.required as string[] | undefined);
		const children = keys.map((key) => ({
			inherited: key in Object.prototype,
			key,
			plan: plan(properties[key], false),
			required: required.has(key),
		}));

		// Keeping every key, an object is only rebuilt to become an instance or to rebuild something inside it.
		if (
			mode === 'keep' &&
			!cls &&
			children.every((child) => child.plan.run === undefined)
		) {
			return KEEP;
		}

		if (keys.includes('__proto__')) unsafe = true;
		if (cls) assertAssignable(cls, keys);

		// Unknown keys survive 'keep' unless the object is closed ('reject' closes it before validating).
		const extras = mode === 'keep' && node.additionalProperties !== false;
		const declared = extras ? new Set(keys) : undefined;
		const setIndex = declared ? sets.push(declared) - 1 : -1;
		const classIndex = cls ? classes.push(cls) - 1 : -1;
		const name = `o${count++}`;
		const quote = (key: string) => JSON.stringify(key);
		const read = (key: string) => `v[${quote(key)}]`;
		// `v.constructor !== undefined` is true for any object: names on Object.prototype need an own-key check.
		const present = (key: string) =>
			key in Object.prototype
				? `Object.hasOwn(v, ${quote(key)}) && ${read(key)} !== undefined`
				: `${read(key)} !== undefined`;
		const value = (child: (typeof children)[number]) =>
			child.plan.code(read(child.key)) ?? read(child.key);
		const count_ = extras ? ' m++;' : '';
		const requiredKeys = children.filter((child) => child.required);
		const optionalKeys = children.filter((child) => !child.required);
		const create =
			cls || extras
				? [
						cls
							? `const o = new C[${classIndex}]();`
							: 'const o = {};',
						...requiredKeys.map(
							(child) =>
								`o[${quote(child.key)}] = ${value(child)};${count_}`,
						),
					]
				: [
						`const o = { ${requiredKeys
							.map(
								(child) =>
									`${quote(child.key)}: ${value(child)}`,
							)
							.join(', ')} };`,
					];

		functions.push(
			[
				`function ${name}(v) {`,
				"if (typeof v !== 'object' || v === null || Array.isArray(v)) return v;",
				...(extras
					? ['let n = 0;', 'for (const k in v) n++;', 'let m = 0;']
					: []),
				...create,
				...optionalKeys.map(
					(child) =>
						`if (${present(child.key)}) { o[${quote(child.key)}] = ${value(child)};${count_} }`,
				),
				extras
					? `return m === n ? o : X(o, v, D[${setIndex}]);`
					: 'return o;',
				'}',
			].join('\n'),
		);

		return {
			code: (access) => `${name}(${access})`,
			name,
			run: (input) => {
				if (!isObject(input)) return input;

				const source = input as Record<string, unknown>;
				const out = (
					cls ? new (cls as new () => object)() : {}
				) as Record<string, unknown>;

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

				return declared ? copyExtras(out, source, declared) : out;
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
				if (!isObject(input)) return input;

				const source = input as Record<string, unknown>;
				const out: Record<string, unknown> = {};

				for (const key of Object.keys(source)) {
					const step = plans.has(key) ? plans.get(key)! : rest;
					const value = step.run
						? step.run(source[key])
						: source[key];

					if (key === '__proto__') define(out, key, value);
					else out[key] = value;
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
		const item = (index: number) => heads[index]?.code('v[i]') ?? 'v[i]';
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
			'C',
			'D',
			'A',
			'X',
			`${functions.join('\n')}\nreturn ${root.name};`,
		)(classes, sets, assignOwn, copyExtras) as Copier;
	} catch {
		return root.run;
	}
};
