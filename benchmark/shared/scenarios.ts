/**
 * The work every contender does. Each scenario has the input a request would carry and the output a correct
 * validator returns: unknown properties stripped, query strings coerced, a single query value wrapped into an array.
 */
export type ScenarioId =
	| 'create-user'
	| 'create-order'
	| 'list-users'
	| 'find-user'
	| 'invalid-user';

export type Source = 'body' | 'query' | 'param';

export interface Scenario {
	id: ScenarioId;
	title: string;
	source: Source;
	/** HTTP route that exercises the scenario. */
	request: { method: 'GET' | 'POST'; path: string; body?: unknown };
	/** A fresh input per call: validators may rewrite it in place. */
	input: () => Record<string, unknown>;
	/** What a correct validator returns; `undefined` when it must reject. */
	expected?: unknown;
}

export const USER_ID = '3f1c2b9e-8a4d-4c1e-9f7a-2b6d8e0c1a5f';

const user = () => ({
	age: 31,
	email: 'ana.souza@example.com',
	name: 'Ana Souza',
	newsletter: true,
	role: 'admin',
});

const order = () => ({
	coupon: 'WELCOME10',
	customer: { email: 'ana.souza@example.com', id: USER_ID },
	items: Array.from({ length: 20 }, (_, i) => ({
		price: 19.9 + i,
		quantity: (i % 5) + 1,
		sku: `SKU-${String(i).padStart(4, '0')}`,
	})),
});

// Unknown keys at the root, in a nested object and in every line item: stripped at every depth.
const dirtyOrder = () => {
	const value = order();

	return {
		...value,
		customer: { ...value.customer, internal: 'strip me' },
		internal: 'strip me',
		items: value.items.map((item) => ({ ...item, internal: 'strip me' })),
	};
};

export const SCENARIOS: Scenario[] = [
	{
		expected: user(),
		id: 'create-user',
		input: () => ({ ...user(), internal: 'strip me' }),
		request: {
			body: { ...user(), internal: 'strip me' },
			method: 'POST',
			path: '/users',
		},
		source: 'body',
		title: 'Flat body, 5 fields with formats (POST /users)',
	},
	{
		expected: order(),
		id: 'create-order',
		input: dirtyOrder,
		request: { body: dirtyOrder(), method: 'POST', path: '/orders' },
		source: 'body',
		title: 'Nested body, 20 line items, unknown keys at every depth (POST /orders)',
	},
	{
		expected: { limit: 20, page: 2, sort: 'name', tags: ['admin'] },
		id: 'list-users',
		input: () => ({ limit: '20', page: '2', sort: 'name', tags: 'admin' }),
		request: {
			method: 'GET',
			path: '/users?page=2&limit=20&sort=name&tags=admin',
		},
		source: 'query',
		title: 'Query string, coercion and a single-value array (GET /users)',
	},
	{
		expected: { id: USER_ID },
		id: 'find-user',
		input: () => ({ id: USER_ID }),
		request: { method: 'GET', path: `/users/${USER_ID}` },
		source: 'param',
		title: 'UUID route param (GET /users/:id)',
	},
	{
		id: 'invalid-user',
		input: () => ({
			age: -1,
			email: 'not-an-email',
			name: '',
			role: 'root',
		}),
		request: {
			body: { age: -1, email: 'not-an-email', name: '', role: 'root' },
			method: 'POST',
			path: '/users',
		},
		source: 'body',
		title: 'Invalid body, 4 errors, 400 response (POST /users)',
	},
];
