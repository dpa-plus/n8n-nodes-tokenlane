import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { icon } from '../catalog';
import { fields } from './fields';

type Context = IExecuteFunctions | ILoadOptionsFunctions;
const cred = 'tokenlaneManagementApi';
const mutating = new Set(['disable', 'rename', 'create']);
function fail(ctx: Context, message: string): never {
	throw new NodeOperationError(ctx.getNode(), message);
}
function id(ctx: Context, raw: unknown, prefix: 'key' | 'wsp') {
	const value = typeof raw === 'string' ? raw.trim() : (raw as { value?: string })?.value?.trim();
	if (!value || !new RegExp('^' + prefix + '_[0-7][0-9a-hjkmnp-tv-z]{25}$').test(value))
		fail(
			ctx,
			'Select a valid ' +
				(prefix === 'key' ? 'inference key' : 'workspace') +
				' ID. Do not enter a secret.',
		);
	return value;
}
function pick(row: IDataObject, names: string): IDataObject {
	return Object.fromEntries(
		names
			.split(' ')
			.filter((k) => row?.[k] !== undefined)
			.map((k) => [k, row[k]]),
	);
}
function keyInfo(row: IDataObject): IDataObject {
	return {
		...pick(row, 'id name keyPrefix disabled createdAt updatedAt createdVia'),
		workspace: pick(row.workspace as IDataObject, 'id name'),
		usage: pick(
			row.usage as IDataObject,
			'currency totalPicoEur periodPicoEur periodStartsAt lastUsedAt asOf',
		),
		policy: pick(
			row.policy as IDataObject,
			'limit limit_reset expires_at allowed_models denied_models allowed_providers denied_providers require_zdr',
		),
	};
}
function workspaceInfo(row: IDataObject): IDataObject {
	return {
		...pick(row, 'id name isDefault createdAt'),
		budget: row.budget
			? pick(
					row.budget as IDataObject,
					'limit period mode currency spentPicoEur reservedPicoEur resetAt threshold stopped',
				)
			: null,
	};
}
async function request(
	ctx: Context,
	path: string,
	qs: IDataObject = {},
	method: 'GET' | 'POST' | 'PATCH' = 'GET',
	body?: IDataObject,
) {
	const own = path === '/v1/key';
	try {
		return await ctx.helpers.httpRequestWithAuthentication.call(ctx, own ? 'tokenlaneApi' : cred, {
			method,
			url: (own ? 'https://api.tokenlane.de' : 'https://tokenlane.de') + path,
			qs,
			...(body ? { body } : {}),
			json: true,
			timeout: 20000,
			disableFollowRedirect: true,
		});
	} catch (error) {
		const code = Number(error?.statusCode ?? error?.response?.status ?? error?.httpCode);
		const reason =
			code === 401 || code === 403
				? 'Check the credential type and permissions.'
				: code === 429
					? 'Wait before retrying.'
					: code === 404
						? 'Check the selected ID.'
						: 'Check the input and service availability.';
		fail(
			ctx,
			'Tokenlane request failed' +
				(code >= 400 && code < 600 ? ' (HTTP ' + code + ')' : '') +
				'. ' +
				reason +
				(method === 'POST' ? ' Check the console for an existing key before trying again.' : ''),
		);
	}
}
async function listSpaces(ctx: Context): Promise<IDataObject[]> {
	const rows = await request(ctx, '/api/workspaces');
	if (!Array.isArray(rows)) fail(ctx, 'Invalid workspace response.');
	return rows.map(workspaceInfo);
}
async function workspaceSearch(
	this: ILoadOptionsFunctions,
	filter = '',
): Promise<INodeListSearchResult> {
	const rows = await listSpaces(this);
	return {
		results: rows
			.filter((r) =>
				[r.name, r.id].some((value) =>
					String(value)
						.toLowerCase()
						.includes((filter ?? '').trim().toLowerCase()),
				),
			)
			.map((r) => ({
				name: [r.name, r.isDefault ? 'Default' : '', String(r.id).slice(-8)]
					.filter(Boolean)
					.join(' · '),
				value: String(r.id),
				description: [r.isDefault ? 'Default workspace' : '', String(r.id)]
					.filter(Boolean)
					.join(' · '),
			})),
	};
}
async function keySearch(
	this: ILoadOptionsFunctions,
	filter = '',
	page = '1',
): Promise<INodeListSearchResult> {
	if (/sk-(tl-v1-|eu-).{16}/i.test(filter)) fail(this, 'Search by key name or prefix only.');
	const data = await request(this, '/api/keys', {
		isManagement: 'false',
		page: Number(page || 1),
		pageSize: 50,
		...(filter ? { q: filter } : {}),
	});
	const results = data.items
		.filter((r: IDataObject) => r.isManagement === false)
		.map((r: IDataObject) => ({
			name: [
				r.name,
				r.disabled ? 'Disabled' : '',
				(r.workspace as IDataObject)?.name,
				r.keyPrefix || String(r.id).slice(-8),
			]
				.filter(Boolean)
				.join(' · '),
			value: String(r.id),
			description: [(r.workspace as IDataObject)?.name, r.keyPrefix, r.disabled ? 'Disabled' : '']
				.filter(Boolean)
				.join(' · '),
		}));
	return {
		results,
		...(data.page * data.pageSize < Number(data.total)
			? { paginationToken: String(data.page + 1) }
			: {}),
	};
}
async function createEncrypted(
	ctx: IExecuteFunctions,
	index: number,
	recipient: string,
	name: string,
) {
	const workspaceId = id(ctx, ctx.getNodeParameter('workspaceId', index), 'wsp');
	const limit = String(ctx.getNodeParameter('limit', index)).trim();
	const reset = String(ctx.getNodeParameter('reset', index, 'once'));
	const days = Number(ctx.getNodeParameter('days', index, 30));
	if (
		!/^(0|[1-9]\d{0,6})(\.\d{1,12})?$/.test(limit) ||
		!/[1-9]/.test(limit) ||
		!['once', 'daily', 'weekly', 'monthly'].includes(reset) ||
		!Number.isInteger(days) ||
		days < 1 ||
		days > 365
	)
		fail(ctx, 'Provide a positive EUR budget, a valid period and a lifetime of 1–365 days.');
	const policy: IDataObject = {
		limit,
		expires_at: new Date(Date.now() + days * 86400000).toISOString(),
	};
	if (reset !== 'once') policy.limit_reset = reset;
	const rules = ctx.getNodeParameter('rules', index, {}) as IDataObject;
	for (const k of ['models', 'providers']) {
		const value = String(rules[k] ?? '').trim();
		if (value) {
			const parts = value.split(',').map((p) => p.trim());
			if (parts.some((p) => !p)) fail(ctx, 'Empty model or provider restriction.');
			policy['allowed_' + k] = [...new Set(parts)];
		}
	}
	if (rules.zdr === true) policy.require_zdr = true;
	// Before creating anything, verify the recipient and exercise the encryption path.
	const pem = recipient
		.trim()
		.match(/^-----BEGIN PUBLIC KEY-----([A-Za-z0-9+/=\s]+)-----END PUBLIC KEY-----$/);
	if (!pem) fail(ctx, 'Configure a trusted RSA public key in the management credential first.');
	let seal: (text: string) => Promise<string>;
	try {
		const publicKey = await crypto.subtle.importKey(
			'spki',
			Buffer.from(pem[1], 'base64'),
			{ name: 'RSA-OAEP', hash: 'SHA-256' },
			false,
			['encrypt'],
		);
		if (((publicKey.algorithm as RsaHashedKeyAlgorithm).modulusLength ?? 0) < 2048)
			fail(ctx, 'RSA public key too small.');
		seal = async (text: string) =>
			Buffer.from(
				await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, Buffer.from(text, 'utf8')),
			).toString('base64');
		await seal('verification');
	} catch {
		fail(ctx, 'Check the recipient public key. Use RSA SPKI PEM, 2048 bits or larger.');
	}
	const result = await request(ctx, '/api/keys', {}, 'POST', {
		name,
		workspaceId,
		isManagement: false,
		owner: { kind: 'workspace' },
		policy,
	});
	try {
		if (typeof result?.key !== 'string' || !result.key || result.apiKey?.isManagement !== false)
			fail(ctx, 'Invalid key response.');
		return {
			...keyInfo(result.apiKey),
			encryptedKey: await seal(result.key),
			encryption: 'RSA-OAEP-SHA256',
			encoding: 'base64',
		};
	} catch {
		fail(
			ctx,
			'Key created but encrypted delivery failed. Disable the new key in the console before retrying.',
		);
	}
}
async function run(ctx: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const field = (k: string, d: unknown = '') => ctx.getNodeParameter(k, i, d as string);
	const op = String(field('operation'));
	const resource = String(field('resource'));
	if ((op === 'own') !== (resource === 'own'))
		fail(ctx, 'Select the matching credential and operation.');
	if (op === 'own') {
		const { data } = await request(ctx, '/v1/key');
		if (!data || data.is_management_key !== false)
			fail(ctx, 'Use an inference key for this operation.');
		return [
			{
				...pick(
					data,
					'label currency workspace_id limit limit_remaining limit_reset usage usage_daily usage_weekly usage_monthly expires_at',
				),
				credits: data.gateway_credits
					? pick(
							data.gateway_credits,
							'currency remaining_credits reserved_credits total_usage total_credits',
						)
					: null,
			},
		];
	}
	if (op === 'balance') {
		const b = await request(ctx, '/api/credits/balance');
		return [pick(b, 'currency amount amountPicos heldAmountPicos bookedAmountPicos heldReleaseAt')];
	}
	if (op === 'workspaces') return listSpaces(ctx);
	if (op === 'workspace')
		return [
			workspaceInfo(await request(ctx, '/api/workspaces/' + id(ctx, field('workspaceId'), 'wsp'))),
		];
	if (mutating.has(op)) {
		const c = await ctx.getCredentials(cred);
		if (c.allowWrites !== true || field('confirm') !== true || ctx.getInputData().length !== 1)
			fail(
				ctx,
				'Changes require a write-enabled credential, explicit confirmation and exactly one input item.',
			);
		const name = String(field('keyName')).trim();
		if (op !== 'disable' && (!name || name.length > 100 || /sk-(tl-v1-|eu-)/i.test(name)))
			fail(ctx, 'Use a descriptive name, not a secret.');
		if (op === 'create') {
			if (ctx.getNode().retryOnFail) fail(ctx, 'Turn off Retry On Fail before creating a key.');
			return [await createEncrypted(ctx, i, String(c.recipient ?? ''), name)];
		}
	}
	if (['key', 'disable', 'rename'].includes(op)) {
		const path = '/api/keys/' + id(ctx, field('keyId'), 'key');
		const current = await request(ctx, path);
		if (current.isManagement !== false) fail(ctx, 'Only inference keys can be managed here.');
		if (op === 'key' || (op === 'disable' && current.disabled)) return [keyInfo(current)];
		const patch = op === 'disable' ? { disabled: true } : { name: String(field('keyName')).trim() };
		return [keyInfo(await request(ctx, path, {}, 'PATCH', patch))];
	}
	const qs: IDataObject = {};
	if (op === 'usage' || op === 'requests') {
		const filters = field('filters', {}) as IDataObject;
		if (filters.workspaceId) qs.workspaceId = id(ctx, filters.workspaceId, 'wsp');
		if (filters.keyId) qs.keys = JSON.stringify([id(ctx, filters.keyId, 'key')]);
		if (filters.model) qs.models = JSON.stringify([String(filters.model).trim()]);
		qs.timeZone = filters.timeZone ?? 'UTC';
		if (field('period') === 'range') {
			const from = new Date(String(field('from'))),
				until = new Date(String(field('until')));
			if (!(from < until)) fail(ctx, 'Use a valid start time before the end time.');
			qs.from = from.toISOString();
			qs.until = until.toISOString();
		} else qs.preset = String(field('period', 'past_24_hours'));
		if (op === 'usage') {
			const data = await request(ctx, '/api/activity', qs);
			const amounts = 'spendPicoEur requests promptTokens completionTokens cachedTokens';
			return [
				{
					...pick(data, 'currency workspaceId timeZone from until asOf previousFrom'),
					current: pick(data.current, amounts),
					previous: pick(data.previous, amounts),
				},
			];
		}
		if (field('status', 'failed')) qs.status = String(field('status', 'failed'));
	}
	if (op === 'keys') {
		const filters = field('keyFilters', {}) as IDataObject;
		qs.isManagement = 'false';
		if (filters.workspaceId) qs.workspaceId = id(ctx, filters.workspaceId, 'wsp');
		if (filters.status) qs.status = String(filters.status);
		if (filters.q) {
			if (/sk-(tl-v1-|eu-).{16}/i.test(String(filters.q))) fail(ctx, 'Use a key name or prefix.');
			qs.q = String(filters.q);
		}
	}
	const path =
		op === 'keys'
			? '/api/keys'
			: op === 'transactions'
				? '/api/credits/transactions'
				: op === 'requests'
					? '/api/logs'
					: null;
	if (!path) fail(ctx, 'Unsupported management operation.');
	const all = field('returnAll', false) === true;
	const max = all ? Infinity : Number(field('count', 20));
	if (!all && (!Number.isInteger(max) || max < 1 || max > 10000))
		fail(ctx, 'Choose a valid result limit.');
	const rows: IDataObject[] = [];
	const pageSize = max <= 20 ? 20 : 100;
	const cursors = new Set<string>();
	for (let page = 1; rows.length < max; page++) {
		const data = await request(ctx, path, { ...qs, page, pageSize });
		if (!Array.isArray(data?.items) || data.page !== page || !(data.pageSize > 0))
			fail(ctx, 'Invalid page returned by Tokenlane.');
		for (const item of data.items) {
			if (op === 'keys') {
				if (item.isManagement === false) rows.push(keyInfo(item));
			} else if (op === 'transactions')
				rows.push(pick(item, 'id currency amount fee total vat testMode status createdAt'));
			else
				rows.push(
					pick(
						item,
						'id createdAt workspaceId keyId model provider region status errorType requestId apiType finishReason latencyMs firstByteMs promptTokens completionTokens costPicoEur streamed attemptCount',
					),
				);
			if (rows.length === max) break;
		}
		if (op === 'requests') {
			if (data.nextCursor == null) break;
			if (typeof data.nextCursor !== 'string' || !data.nextCursor || cursors.has(data.nextCursor))
				fail(ctx, 'Invalid log continuation returned by Tokenlane.');
			cursors.add(data.nextCursor);
			qs.cursor = data.nextCursor;
			continue;
		}
		if (
			!data.items.length ||
			page * data.pageSize >= Number(data.total) ||
			data.items.length < data.pageSize
		)
			break;
	}
	return rows;
}
export class TokenlaneManagement implements INodeType {
	methods = { listSearch: { workspaceSearch, keySearch } };
	description: INodeTypeDescription = {
		displayName: 'Tokenlane Management',
		name: 'tokenlaneManagement',
		icon,
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		defaults: { name: 'Tokenlane Management' },
		description: 'Monitor budgets and usage or manage inference keys',
		// Management credentials must never be exposed as an agent tool.
		usableAsTool: undefined,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: cred,
				required: true,
				displayOptions: { show: { resource: ['credits', 'keys', 'monitor', 'workspace'] } },
			},
			{ name: 'tokenlaneApi', required: true, displayOptions: { show: { resource: ['own'] } } },
		],
		properties: fields,
	};
	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const result: INodeExecutionData[] = [];
		for (const [i] of this.getInputData().entries()) {
			try {
				for (const json of await run(this, i)) result.push({ json, pairedItem: { item: i } });
			} catch (error) {
				const failure =
					error instanceof NodeOperationError
						? error
						: new NodeOperationError(this.getNode(), 'Tokenlane management operation failed.', {
								itemIndex: i,
							});
				if (!this.continueOnFail()) throw failure;
				result.push({ json: { error: failure.message }, pairedItem: { item: i } });
			}
		}
		return [result];
	}
}
