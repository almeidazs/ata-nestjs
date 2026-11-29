import type { Schema } from '../types/compile';

type Picker = (value: Record<string, unknown>) => Record<string, unknown>;

/**
 * Copies the declared properties into a new object, which is how `additional: 'strip'` drops the rest.
 * Deleting keys instead (ata's `removeAdditional`) puts the object in V8's dictionary mode: ~3.5x slower on Node.
 *
 * Generated code keeps one hidden class per schema: required keys in a literal, optional keys behind a check.
 * Where code generation is blocked, a loop does the same work. Returns `undefined` for a `__proto__` key,
 * which a literal would turn into the prototype.
 */
export const createPicker = (schema: Schema): Picker | undefined => {
	const keys = Object.keys(schema.properties as object);

	if (keys.includes('__proto__')) return undefined;

	const required = new Set(schema.required as string[] | undefined);
	const access = (key: string) => `v[${JSON.stringify(key)}]`;
	const literal = keys
		.filter((key) => required.has(key))
		.map((key) => `${JSON.stringify(key)}: ${access(key)}`)
		.join(', ');
	const optional = keys
		.filter((key) => !required.has(key))
		.map(
			(key) =>
				`if (${access(key)} !== undefined) o[${JSON.stringify(key)}] = ${access(key)};`,
		)
		.join('\n');

	try {
		return new Function(
			'v',
			`const o = { ${literal} };\n${optional}\nreturn o;`,
		) as Picker;
	} catch {
		return (value) => {
			const out: Record<string, unknown> = {};

			for (const key of keys) {
				if (value[key] !== undefined) out[key] = value[key];
			}

			return out;
		};
	}
};
