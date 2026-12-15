const test = require('node:test');
const assert = require('node:assert/strict');
const { Tokenlane } = require('../dist/nodes/Tokenlane/Tokenlane.node');
const {
	TokenlaneManagementApi,
} = require('../dist/credentials/TokenlaneManagementApi.credentials');
const node = new Tokenlane();
const wsp = 'wsp_01k7tm3w8vfz6b2r4m9q5xyz7c';
const key = 'key_01k7tm3w8vfz6b2r4m9q5xyz7c';
const base = {
	resource: 'keys',
	keyId: { mode: 'list', value: key },
	keyName: 'Example',
	workspaceId: wsp,
	limit: '7.050000000001',
	days: 7,
	reset: 'monthly',
};
function ctx(params, request, options = {}) {
	return {
		getNode: () => ({
			name: 'Management',
			type: '@tokenlane/n8n-nodes-tokenlane.tokenlane',
			parameters: params,
			retryOnFail: options.retry,
		}),
		getNodeParameter: (name, i, d) => params[name] ?? d,
		getInputData: () => Array(options.items || 1).fill({ json: {} }),
		continueOnFail: () => options.keep || false,
		getCredentials: async (name) => {
			assert.equal(name, 'tokenlaneManagementApi');
			return options.credential || {};
		},
		helpers: {
			httpRequestWithAuthentication: async (name, req) => {
				const own = params.operation === 'own';
				assert.equal(name, own ? 'tokenlaneApi' : 'tokenlaneManagementApi');
				assert.equal(
					new URL(req.url).origin,
					own ? 'https://api.tokenlane.de' : 'https://tokenlane.de',
				);
				assert.equal(req.disableFollowRedirect, true);
				return request(req);
			},
		},
	};
}
async function run(params, request, options) {
	const [rows] = await node.execute.call(ctx(params, request, options));
	return rows.map((x) => x.json);
}
test('management never becomes a tool, its credential has only one allowed node', () => {
	const c = new TokenlaneManagementApi();
	const tool = node.description.usableAsTool.replacements;
	assert.deepEqual(
		tool.credentials.map((c) => c.name),
		['tokenlaneApi'],
	);
	assert.equal(
		tool.properties.some((p) => p.name === 'resource'),
		false,
	);
	assert.deepEqual(
		tool.properties.find((p) => p.name === 'operation').options.map((o) => o.value),
		['transcribe', 'read', 'classify', 'extract', 'redact'],
	);
	assert.equal(c.restrictToSupportedNodes, true);
	assert.deepEqual(c.supportedNodes, ['@tokenlane/n8n-nodes-tokenlane.tokenlane']);
	assert.equal(c.properties.find((x) => x.name === 'allowWrites').default, false);
});
test('own limits use the inference host and do not expose identity or a secret', async () => {
	const rows = await run({ resource: 'own', operation: 'own' }, (req) => {
		assert.equal(req.url, 'https://api.tokenlane.de/v1/key');
		return {
			data: {
				is_management_key: false,
				limit_remaining: 0,
				usage_monthly: 3,
				key: 'secret',
				creator_user_id: 'hidden',
				gateway_credits: { remaining_credits: '0.00' },
			},
		};
	});
	assert.deepEqual(rows, [
		{ limit_remaining: 0, usage_monthly: 3, credits: { remaining_credits: '0.00' } },
	]);
});
test('list keys follows pages without exposing management keys or owner emails', async () => {
	const pages = [];
	const result = await run({ ...base, operation: 'keys', returnAll: true }, (req) => {
		const { page, pageSize, isManagement } = req.qs;
		pages.push(page);
		assert.equal(isManagement, 'false');
		return {
			page,
			pageSize,
			total: 102,
			items: Array.from({ length: page === 1 ? 100 : 2 }, (_, i) => ({
				id: String(i),
				isManagement: page === 2 && i === 1,
				owner: { email: 'hidden' },
				usage: { periodPicoEur: '12345678901234567' },
			})),
		};
	});
	assert.deepEqual(pages, [1, 2]);
	assert.equal(result.length, 101);
	assert.equal(result[0].usage.periodPicoEur, '12345678901234567');
	assert.ok(!JSON.stringify(result).includes('hidden'));
});
test('request list filters the selected key, workspace and time window; drops content and user IDs', async () => {
	const [row] = await run(
		{
			resource: 'monitor',
			operation: 'requests',
			filters: { workspaceId: wsp, keyId: key },
			period: 'range',
			from: '2026-10-01T00:00:00Z',
			until: '2026-11-01T00:00:00Z',
		},
		(req) => {
			assert.equal(req.qs.workspaceId, wsp);
			assert.equal(req.qs.keys, JSON.stringify([key]));
			assert.equal(req.qs.status, 'failed');
			assert.ok(!('preset' in req.qs));
			return {
				page: 1,
				pageSize: 20,
				total: 1,
				items: [
					{
						id: 'gen-1',
						status: 'failed',
						errorType: 'timeout',
						content: 'secret',
						memberName: 'hidden',
						clientUserId: 'hidden',
					},
				],
			};
		},
	);
	assert.deepEqual(row, { id: 'gen-1', status: 'failed', errorType: 'timeout' });
});
test('write operations require both explicit opt-ins and a single input', async () => {
	let calls = 0;
	for (const operation of ['rename', 'disable', 'create']) {
		for (const [confirm, allowWrites, items] of [
			[false, true, 1],
			[true, false, 1],
			[true, true, 2],
		]) {
			await assert.rejects(
				run({ ...base, operation, confirm }, () => calls++, { items, credential: { allowWrites } }),
				/Changes require/,
			);
		}
	}
	assert.equal(calls, 0);
});
test('disabling is idempotent and never replaces an existing policy', async () => {
	let updates = 0,
		disabled = false;
	function server(req) {
		if (req.method === 'PATCH') {
			assert.deepEqual(req.body, { disabled: true });
			updates++;
			disabled = true;
		}
		return { id: key, disabled, isManagement: false, policy: { allowed_models: ['example/*'] } };
	}
	for (let i = 0; i < 2; i++)
		await run({ ...base, operation: 'disable', confirm: true }, server, {
			credential: { allowWrites: true },
		});
	assert.equal(updates, 1);
});
test('rejects path injection and management-key targets before PATCH', async () => {
	const conf = { credential: { allowWrites: true } };
	let writes = 0;
	const server = (req) => {
		if (req.method === 'PATCH') writes++;
		return { id: key, isManagement: true };
	};
	for (const keyId of ['../credits', key])
		await assert.rejects(run({ ...base, operation: 'rename', keyId, confirm: true }, server, conf));
	assert.equal(writes, 0);
});
test('credentials are verified before creation; only the recipient can recover the new inference secret', async () => {
	const params = {
		...base,
		operation: 'create',
		confirm: true,
		rules: { models: 'qwen/*, tokenlane/allround', zdr: true },
	};
	let calls = 0;
	const plaintext = 'synthetic-key-for-this-test';
	const server = (req) => {
		calls++;
		assert.equal(req.method, 'POST');
		assert.equal(req.body.isManagement, false);
		assert.equal(req.body.policy.limit, params.limit);
		assert.deepEqual(req.body.policy.allowed_models, ['qwen/*', 'tokenlane/allround']);
		assert.equal(req.body.policy.require_zdr, true);
		return { key: plaintext, apiKey: { isManagement: false, id: key } };
	};
	const credential = { allowWrites: true, recipient: 'bad' };
	await assert.rejects(run(params, server, { credential }), /public key/);
	assert.equal(calls, 0);
	const kp = await crypto.subtle.generateKey(
		{
			name: 'RSA-OAEP',
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: 'SHA-256',
		},
		true,
		['encrypt', 'decrypt'],
	);
	credential.recipient =
		'-----BEGIN PUBLIC KEY-----\n' +
		Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64') +
		'\n-----END PUBLIC KEY-----';
	await assert.rejects(run(params, server, { credential, retry: true }), /Retry/);
	assert.equal(calls, 0);
	const [row] = await run(params, server, { credential });
	assert.equal(calls, 1);
	assert.ok(!JSON.stringify(row).includes(plaintext));
	const decrypted = await crypto.subtle.decrypt(
		{ name: 'RSA-OAEP' },
		kp.privateKey,
		Buffer.from(row.encryptedKey, 'base64'),
	);
	assert.equal(Buffer.from(decrypted).toString(), plaintext);
});
test('errors exclude upstream bodies and headers', async () => {
	const [row] = await run(
		{ resource: 'credits', operation: 'balance' },
		() => {
			throw Object.assign(new Error('secret'), {
				statusCode: 403,
				headers: { Authorization: 'secret' },
			});
		},
		{ keep: true },
	);
	assert.match(row.error, /403/);
	assert.ok(!row.error.includes('secret'));
});
test('log pages use the opaque continuation even with unknown totals', async () => {
	const rows = await run(
		{ resource: 'monitor', operation: 'requests', returnAll: true },
		({ qs }) => {
			assert.equal(qs.cursor, qs.page === 1 ? undefined : 'opaque+/=');
			assert.ok(qs.page <= 2);
			return {
				page: qs.page,
				pageSize: 100,
				total: null,
				nextCursor: qs.page === 1 ? 'opaque+/=' : null,
				items: [{ id: String(qs.page) }],
			};
		},
	);
	assert.deepEqual(rows, [{ id: '1' }, { id: '2' }]);
});
test('workspace picker distinguishes duplicate names by ID and marks the default', async () => {
	const context = ctx({}, async () => [
		{ id: wsp, name: 'Team', isDefault: true },
		{ id: 'wsp_other', name: 'Team', isDefault: false },
	]);
	const { results } = await node.methods.listSearch.workspaceSearch.call(
		context,
		' ' + wsp.toUpperCase() + ' ',
	);
	assert.deepEqual(
		results.map((r) => r.value),
		[wsp],
	);
	assert.match(results[0].name, /Team.*Default/);
	assert.ok(results[0].name.includes(wsp.slice(-8)));
	assert.ok(results[0].description.includes(wsp));
	assert.match(results[0].description, /Default workspace/);
});
test('rename patches the name alone and never exposes the returned secret', async () => {
	const calls = [];
	const [result] = await run(
		{ ...base, operation: 'rename', confirm: true },
		(req) => {
			calls.push([req.method, req.body]);
			return { id: key, name: req.body?.name || 'Old', isManagement: false, key: 'synthetic' };
		},
		{ credential: { allowWrites: true } },
	);
	assert.deepEqual(calls, [
		['GET', undefined],
		['PATCH', { name: 'Example' }],
	]);
	assert.equal(result.name, 'Example');
	assert.ok(!('key' in result));
});
test('workspace budget and usage comparison preserve exact money strings', async () => {
	const amount = '1234567890123456789';
	const [workspace] = await run(
		{ resource: 'workspace', operation: 'workspace', workspaceId: wsp },
		() => ({ id: wsp, budget: { spentPicoEur: amount } }),
	);
	assert.equal(workspace.budget.spentPicoEur, amount);
	const [report] = await run(
		{
			resource: 'monitor',
			operation: 'usage',
			period: 'this_month',
			filters: { workspaceId: wsp, timeZone: 'Europe/Berlin' },
		},
		(req) => {
			assert.deepEqual(req.qs, {
				workspaceId: wsp,
				timeZone: 'Europe/Berlin',
				preset: 'this_month',
			});
			return { current: { spendPicoEur: amount }, previous: { requests: 3 } };
		},
	);
	assert.deepEqual(report.current, { spendPicoEur: amount });
	assert.equal(report.previous.requests, 3);
});
test('credit reads omit billing details and payment links', async () => {
	const [balance] = await run({ resource: 'credits', operation: 'balance' }, () => ({
		currency: 'EUR',
		amountPicos: '42',
		email: 'hidden',
	}));
	assert.deepEqual(balance, { currency: 'EUR', amountPicos: '42' });
	const transactions = await run(
		{ resource: 'credits', operation: 'transactions', count: 1 },
		() => ({
			page: 1,
			pageSize: 20,
			total: 1,
			items: [{ id: 'one', amount: '1', paymentUrl: 'hidden' }],
		}),
	);
	assert.deepEqual(transactions, [{ id: 'one', amount: '1' }]);
});

test('n8n can insert Tool Description without changing the regular action node', () => {
	const tool = new Tokenlane().description.usableAsTool.replacements;
	tool.properties.unshift({ name: 'toolDescription' });
	const regular = new Tokenlane().description;
	assert.equal(
		regular.properties.some((f) => f.name === 'toolDescription'),
		false,
	);
	assert.equal(regular.properties.find((f) => f.name === 'resource').default, 'inference');
	assert.equal(
		regular.usableAsTool.replacements.properties.some((f) => f.name === 'toolDescription'),
		false,
	);
});

test('rejects forged agent actions and mismatched resources before fetching credentials', async () => {
	let calls = 0;
	for (const [suffix, resource, operation] of [
		['Tool', 'credits', 'balance'],
		['Tool', 'own', 'own'],
		['Tool', 'keys', 'disable'],
		['', 'workspace', 'balance'],
		['', 'credits', 'disable'],
		['', 'unknown', 'usage'],
	]) {
		const c = ctx({ resource, operation, confirm: true }, () => {
			calls++;
		});
		c.getNode = () => ({ type: '@tokenlane/n8n-nodes-tokenlane.tokenlane' + suffix });
		c.getCredentials = async () => {
			calls++;
			return { allowWrites: true };
		};
		await assert.rejects(
			node.execute.call(c),
			/regular Tokenlane workflow node|matching credential and operation/,
		);
		if (suffix)
			await assert.rejects(
				node.methods.listSearch.workspaceSearch.call(c),
				/regular Tokenlane workflow node/,
			);
	}
	assert.equal(calls, 0);
});

test('one action node and three model nodes ship, with matching resource credentials', () => {
	const paths = require('../package.json').n8n.nodes;
	assert.deepEqual(
		paths.map((p) => p.split('/').pop()).sort(),
		['Tokenlane', 'TokenlaneChatModel', 'TokenlaneEmbeddings', 'TokenlaneReranker'].map(
			(n) => n + '.node.js',
		),
	);
	const resources = node.description.properties.find((p) => p.name === 'resource').options;
	for (const { value } of resources) {
		const creds = node.description.credentials.filter((c) =>
			c.displayOptions.show.resource.includes(value),
		);
		assert.deepEqual(
			creds.map((c) => c.name),
			[value === 'own' || value === 'inference' ? 'tokenlaneApi' : 'tokenlaneManagementApi'],
		);
		const operations = node.description.properties.filter(
			(p) => p.name === 'operation' && p.displayOptions.show.resource.includes(value),
		);
		assert.equal(operations.length, 1);
		assert(operations[0].options.some((o) => o.value === operations[0].default));
	}
});
test('switching AI tasks cannot carry an OCR model into text classification', () => {
	const fields = node.description.properties.filter(
		(f) => f.type === 'resourceLocator' && f.displayOptions.show.resource?.includes('inference'),
	);
	const namesFor = (v) =>
		fields.filter((f) => f.displayOptions.show['@version']?.includes(v)).map((f) => f.name);
	assert.deepEqual(namesFor(1), Array(5).fill('model'));
	assert.equal(new Set(namesFor(1.1)).size, 5);
});

test('migration changes only the legacy node type and preserves credential references and links', () => {
	const { migrate } = require('../scripts/migrate-workflow.cjs');
	const original = {
		nodes: [
			{
				name: 'Report',
				type: '@tokenlane/n8n-nodes-tokenlane.tokenlaneManagement',
				typeVersion: 1,
				parameters: { resource: 'monitor', operation: 'usage' },
				credentials: { tokenlaneManagementApi: { id: 'reference' } },
			},
			{ name: 'Other', type: 'other.tokenlaneManagement', parameters: {} },
		],
		connections: { Report: { main: [[{ node: 'Other', type: 'main', index: 0 }]] } },
	};
	const copy = structuredClone(original);
	assert.equal(migrate([copy]), 1);
	original.nodes[0].type = '@tokenlane/n8n-nodes-tokenlane.tokenlane';
	assert.deepEqual(copy, original);
	assert.equal(migrate(copy), 0);
});
