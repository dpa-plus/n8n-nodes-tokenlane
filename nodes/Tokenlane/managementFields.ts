import type { INodeProperties } from 'n8n-workflow';

const operationsByResource = new Map<string, Set<string>>();

export function hasOperation(resource: string, operation: string) {
	return operationsByResource.get(resource)?.has(operation) === true;
}

function operations(resource: string, rows: [string, string, string, string][]): INodeProperties {
	operationsByResource.set(resource, new Set(rows.map((row) => row[1])));
	const initial = rows[0][1];
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options: rows.map(([name, value, action, description]) => ({
			name,
			value,
			action,
			description,
		})),
		default: initial,
	};
}
function locator(
	name: string,
	displayName: string,
	prefix: string,
	method: string,
	operations: string[],
): INodeProperties {
	return {
		displayName,
		name,
		type: 'resourceLocator',
		description:
			prefix === 'wsp'
				? 'Search by workspace name or ID. Use By ID to map a workspace from a previous step.'
				: 'Search by name or prefix. By ID accepts the key_ identifier, never the secret.',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions: { show: { operation: operations } },
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: method, searchable: true },
			},
			{ displayName: 'By ID', name: 'id', type: 'string', placeholder: 'e.g. ' + prefix + '_…' },
		],
	};
}
const monitoring = ['usage', 'requests'];
const mutations = ['disable', 'rename', 'create'];
const scope: INodeProperties[] = [
	{
		displayName: 'Key ID',
		name: 'keyId',
		type: 'string',
		default: '',
		placeholder: 'key_…',
		description: 'Optional inference key ID, never the secret',
	},
	{
		displayName: 'Model ID',
		name: 'model',
		description: 'Filter by the exact model ID recorded for the request',
		type: 'string',
		default: '',
		placeholder: 'e.g. tokenlane/allround',
	},
	{
		displayName: 'Time Zone',
		name: 'timeZone',
		description: 'Use an IANA time zone for calendar periods such as Today and This Month',
		type: 'string',
		default: 'UTC',
		placeholder: 'e.g. Europe/Berlin',
	},
	{
		displayName: 'Workspace ID',
		name: 'workspaceId',
		description:
			'Limit results to one workspace. Map the workspace ID from Get Many to report on each separately.',
		type: 'string',
		default: '',
		placeholder: 'wsp_…',
	},
];
export const resourceField: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	default: 'inference',
	description: 'Choose AI tasks, the current key’s budget, or organization administration',
	options: [
		{
			name: 'AI Task',
			value: 'inference',
			description:
				'Read PDFs, transcribe audio, classify or extract text, or redact personal data with a Tokenlane API key',
		},
		{
			name: 'Credit',
			value: 'credits',
			description: 'Check the organization balance and credit transactions',
		},
		{
			name: 'Inference Key',
			value: 'keys',
			description: 'Inspect, create, rename or disable workspace keys with a management credential',
		},
		{
			name: 'Monitoring',
			value: 'monitor',
			description: 'Compare usage periods or investigate failed requests',
		},
		{
			name: 'My Inference Key',
			value: 'own',
			description: 'Check the current key with a regular Tokenlane API credential',
		},
		{
			name: 'Workspace',
			value: 'workspace',
			description: 'Find workspace IDs and inspect budgets',
		},
	],
};
export const managementFields: INodeProperties[] = [
	{
		displayName:
			'Use a Tokenlane Management API credential here. To check a regular API key, select My Inference Key.',
		name: 'managementHelp',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['credits', 'monitor', 'keys', 'workspace'] } },
	},
	operations('credits', [
		[
			'Get Balance',
			'balance',
			'Get available credit balance',
			'View the account balance and held funds',
		],
		[
			'Get Transactions',
			'transactions',
			'Get credit transactions',
			'List transaction amounts, fees and status without payment links',
		],
	]),
	operations('keys', [
		[
			'Get Many',
			'keys',
			'Get inference keys',
			'Find inference keys by workspace, name, prefix or status',
		],
		['Get', 'key', 'Get an inference key', 'Inspect usage and rules without revealing the secret'],
		[
			'Create Encrypted',
			'create',
			'Create an encrypted inference key',
			'Create a budgeted key and encrypt it for the configured recipient',
		],
		[
			'Disable',
			'disable',
			'Disable an inference key',
			'Stop future requests using this key. Workflows using it will need another key.',
		],
		[
			'Rename',
			'rename',
			'Rename an inference key',
			'Change the display name while keeping the secret and rules',
		],
	]),
	operations('monitor', [
		[
			'Get Usage',
			'usage',
			'Get usage and spend',
			'Compare spending, requests and token counts with the previous period',
		],
		[
			'Get Requests',
			'requests',
			'Get request metadata',
			'List request metadata without prompts or replies. Defaults to failures.',
		],
	]),
	operations('workspace', [
		[
			'Get Many',
			'workspaces',
			'Get workspaces',
			'Return one item per workspace for downstream reporting',
		],
		[
			'Get',
			'workspace',
			'Get a workspace and its budget',
			'Check one workspace and its budget settings',
		],
	]),
	operations('own', [
		[
			'Get Usage and Limits',
			'own',
			'Get current inference key usage and limits',
			'Read spending, remaining allowance and expiry for the connected key',
		],
	]),
	{
		displayName: 'Uses your regular Tokenlane API credential. No management key is required.',
		name: 'ownNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { resource: ['own'] } },
	},
	locator('workspaceId', 'Workspace', 'wsp', 'workspaceSearch', ['workspace', 'create']),
	locator('keyId', 'Inference Key', 'key', 'keySearch', ['key', 'disable', 'rename']),
	{
		displayName: 'Name',
		name: 'keyName',
		description:
			'A recognizable name for the team or workflow using this key. Never enter a secret.',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { operation: ['create', 'rename'] } },
		placeholder: 'e.g. Operations reporting',
	},
	{
		displayName: 'Budget (EUR)',
		name: 'limit',
		type: 'string',
		default: '5',
		required: true,
		displayOptions: { show: { operation: ['create'] } },
		description: 'Positive decimal amount in EUR, with up to 12 decimal places',
	},
	{
		displayName: 'Reset',
		name: 'reset',
		hint: 'A recurring budget can spend more than the entered amount over the life of the key.',
		description: 'Choose whether the budget is a total cap or renews until the key expires',
		type: 'options',
		default: 'once',
		displayOptions: { show: { operation: ['create'] } },
		options: [
			{
				name: 'Lifetime',
				value: 'once',
				description: 'Spend this amount once across the entire key lifetime',
			},
			{
				name: 'Daily',
				value: 'daily',
				description: 'Renew the spending allowance each day until expiry',
			},
			{
				name: 'Weekly',
				value: 'weekly',
				description: 'Renew the spending allowance each week until expiry',
			},
			{
				name: 'Monthly',
				value: 'monthly',
				description: 'Renew the spending allowance each month until expiry',
			},
		],
	},
	{
		displayName: 'Valid For (Days)',
		name: 'days',
		description: 'The key expires this many days after creation, even when its budget resets',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 365 },
		default: 30,
		required: true,
		displayOptions: { show: { operation: ['create'] } },
	},
	{
		displayName: 'Key Rules',
		name: 'rules',
		description:
			'Narrow the workspace rules for this key. Leaving a restriction empty keeps workspace limits in force.',
		type: 'collection',
		placeholder: 'Add Restriction',
		default: {},
		displayOptions: { show: { operation: ['create'] } },
		options: [
			{
				displayName: 'Allowed Models',
				name: 'models',
				type: 'string',
				default: '',
				description:
					'Comma-separated model IDs or patterns. Leave empty to inherit the workspace policy.',
			},
			{
				displayName: 'Allowed Providers',
				name: 'providers',
				type: 'string',
				default: '',
				description: 'Comma-separated provider IDs',
			},
			{
				displayName: 'Require Zero Data Retention',
				name: 'zdr',
				type: 'boolean',
				default: false,
				description: 'Whether to require zero data retention for this key',
			},
		],
	},
	{
		displayName:
			'Creation returns RSA-encrypted ciphertext only. Check your recipient key first. Do not retry an uncertain creation automatically.',
		name: 'createNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: { operation: ['create'] } },
	},
	{
		displayName: 'Confirm Key Change',
		name: 'confirm',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { operation: mutations } },
		description:
			'Whether to apply this change to a single input item. The management credential must also permit key changes.',
	},
	{
		displayName: 'Period',
		name: 'period',
		hint: 'Choose a time zone under Filters for calendar periods. The default is UTC.',
		description: 'Use calendar periods for reporting or a rolling window for recent activity',
		type: 'options',
		default: 'past_24_hours',
		displayOptions: { show: { operation: monitoring } },
		options: [
			{
				name: 'Custom Range',
				value: 'range',
				description: 'Choose an inclusive start and an exclusive end',
			},
			{
				name: 'Last Hour',
				value: 'past_1_hour',
				description: 'Look back 60 minutes from execution',
			},
			{
				name: 'Past 24 Hours',
				value: 'past_24_hours',
				description: 'Use a rolling day across midnight',
			},
			{
				name: 'Past Week',
				value: 'past_1_week',
				description: 'Look back seven days from execution',
			},
			{
				name: 'This Month',
				value: 'this_month',
				description: 'Start on the first day of this calendar month',
			},
			{ name: 'Today', value: 'today', description: 'Start at midnight in the selected time zone' },
		],
	},
	...['from', 'until'].map(
		(name): INodeProperties => ({
			displayName: name === 'from' ? 'From (Inclusive)' : 'Until (Exclusive)',
			name,
			type: 'dateTime',
			description:
				name === 'from'
					? 'Include events at this exact time'
					: 'Exclude events at this time so adjacent reports do not overlap',
			required: true,
			default: '',
			displayOptions: { show: { operation: monitoring, period: ['range'] } },
		}),
	),
	{
		displayName: 'Status',
		name: 'status',
		description: 'Limit results to entries with the selected status',
		type: 'options',
		default: 'failed',
		displayOptions: { show: { operation: ['requests'] } },
		options: [
			{ name: 'All', value: '', description: 'Include every status in the selected scope' },
			{
				name: 'Cancelled',
				value: 'cancelled',
				description: 'Find requests that stopped before completion',
			},
			{ name: 'Completed', value: 'completed', description: 'Show successful requests' },
			{
				name: 'Failed',
				value: 'failed',
				description: 'Investigate errors using request IDs and error types',
			},
		],
	},
	{
		displayName: 'Filters',
		name: 'filters',
		description:
			'Combine filters to narrow the reporting scope. Leave empty for all accessible workspaces.',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { operation: monitoring } },
		options: scope,
	},
	{
		displayName: 'Filters',
		name: 'keyFilters',
		description: 'Combine a workspace with a name, prefix or status to narrow the list',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { operation: ['keys'] } },
		options: [
			{
				displayName: 'Name or Prefix',
				name: 'q',
				description: 'Search with a name or displayed prefix. Never paste the full key.',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Status',
				name: 'status',
				description: 'Limit results to entries with the selected status',
				type: 'options',
				default: '',
				options: [
					{ name: 'All', value: '', description: 'Include every status in the selected scope' },
					{ name: 'Active', value: 'active', description: 'Show keys marked as enabled' },
					{
						name: 'Disabled',
						value: 'disabled',
						description: 'Show keys that have been switched off',
					},
				],
			},
			{
				displayName: 'Workspace ID',
				name: 'workspaceId',
				description:
					'Limit results to one workspace. Map the workspace ID from Get Many to report on each separately.',
				type: 'string',
				default: '',
				placeholder: 'wsp_…',
			},
		],
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: { show: { operation: ['transactions', 'requests', 'keys'] } },
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'count',
		type: 'number',
		default: 20,
		required: true,
		typeOptions: { minValue: 1, maxValue: 10000 },
		displayOptions: {
			show: { operation: ['transactions', 'requests', 'keys'], returnAll: [false] },
		},
		description: 'Max number of results to return',
	},
];
