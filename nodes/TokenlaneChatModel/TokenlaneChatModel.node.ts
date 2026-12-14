import { supplyModel } from '@n8n/ai-node-sdk';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	ISupplyDataFunctions,
	SupplyData,
} from 'n8n-workflow';
import { baseUrl, credentials, icon, modelId, picker, search } from '../catalog';

type Routing = {
	order?: string;
	only?: string;
	ignore?: string;
	sort?: string;
	allowFallbacks?: boolean;
	requireParameters?: boolean;
	dataCollection?: string;
	zdr?: boolean;
};
type Options = {
	temperature?: number;
	topP?: number;
	maxTokens?: number;
	frequencyPenalty?: number;
	presencePenalty?: number;
	timeout?: number;
	maxRetries?: number;
	responseFormat?: string;
	reasoningEffort?: string;
	providerRouting?: Routing;
	maskContacts?: boolean;
	webSearch?: boolean;
	toolRepair?: boolean;
	jsonRepair?: boolean;
};
const routing: INodeProperties[] = [
	{
		displayName: 'Allow Fallbacks',
		name: 'allowFallbacks',
		type: 'boolean',
		default: true,
		description: 'Whether another eligible route may be tried before output starts',
	},
	{
		displayName: 'Data Collection',
		name: 'dataCollection',
		description:
			'Control which provider data policies are eligible. Use Zero Data Retention to require routes with no retention.',
		type: 'options',
		default: '',
		options: [
			{
				name: 'Workspace Default',
				value: '',
				description: 'Keep the routing policy configured for your workspace',
			},
			{
				name: 'Allow',
				value: 'allow',
				description: 'Permit routes that collect data if workspace and key rules allow it',
			},
			{
				name: 'Deny',
				value: 'deny',
				description: 'Exclude routes that collect data for training or improvement',
			},
		],
	},
	{
		displayName: 'Ignore',
		name: 'ignore',
		type: 'string',
		default: '',
		description: 'Provider IDs to exclude, separated by commas',
	},
	{
		displayName: 'Only',
		name: 'only',
		type: 'string',
		default: '',
		description: 'Restrict requests to these provider IDs, separated by commas',
	},
	{
		displayName: 'Order',
		name: 'order',
		type: 'string',
		default: '',
		description: 'Preferred provider IDs, in order, separated by commas',
	},
	{
		displayName: 'Require Parameters',
		name: 'requireParameters',
		type: 'boolean',
		default: false,
		description: 'Whether to require support for all supplied parameters',
	},
	{
		displayName: 'Sort',
		name: 'sort',
		description: 'Choose how to rank eligible routes. Workspace and key restrictions still apply.',
		type: 'options',
		default: '',
		options: [
			{
				name: 'Workspace Default',
				value: '',
				description: 'Keep the routing policy configured for your workspace',
			},
			{
				name: 'Lowest Price',
				value: 'price',
				description: 'Prefer lower cost when response speed is less important',
			},
			{
				name: 'Lowest Latency',
				value: 'latency',
				description: 'Prefer a shorter wait for the first token',
			},
			{
				name: 'Highest Throughput',
				value: 'throughput',
				description: 'Prefer faster token generation for longer answers',
			},
		],
	},
	{
		displayName: 'Zero Data Retention (ZDR)',
		name: 'zdr',
		type: 'boolean',
		default: false,
		description: 'Whether to restrict requests to zero data retention routes',
	},
];
const options: INodeProperties[] = [
	{
		displayName: 'Frequency Penalty',
		name: 'frequencyPenalty',
		description:
			'Positive values discourage repeated tokens more strongly each time they occur. Zero leaves repetition unchanged.',
		type: 'number',
		default: 0,
		typeOptions: { minValue: -2, maxValue: 2, numberPrecision: 2 },
	},
	{
		displayName: 'JSON Repair',
		name: 'jsonRepair',
		type: 'boolean',
		default: true,
		description: 'Whether to request repair of malformed structured responses',
	},
	{
		displayName: 'Mask Contact Details',
		name: 'maskContacts',
		type: 'boolean',
		default: false,
		description:
			'Whether to detect email addresses and phone numbers before chat inference. The detector sees the input and may miss data. Extra charges apply.',
	},
	{
		displayName: 'Max Retries',
		name: 'maxRetries',
		type: 'number',
		default: 0,
		typeOptions: { minValue: 0, maxValue: 5 },
		description: 'Additional client attempts. Tokenlane already handles eligible route fallbacks.',
	},
	{
		displayName: 'Maximum Number of Tokens',
		name: 'maxTokens',
		description:
			'Cap generated tokens per response. A low cap can cut off text or JSON. Some models count reasoning toward this limit.',
		type: 'number',
		default: 4096,
		typeOptions: { minValue: 1 },
	},
	{
		displayName: 'Presence Penalty',
		name: 'presencePenalty',
		description:
			'Positive values discourage tokens already used, regardless of frequency. Zero leaves topic choice unchanged.',
		type: 'number',
		default: 0,
		typeOptions: { minValue: -2, maxValue: 2, numberPrecision: 2 },
	},
	{
		displayName: 'Provider Routing',
		name: 'providerRouting',
		description:
			'Order sets a preference. Only restricts the allowed providers. Ignore excludes specific providers.',
		type: 'collection',
		placeholder: 'Add Routing Rule',
		default: {},
		options: routing,
	},
	{
		displayName: 'Reasoning Effort',
		name: 'reasoningEffort',
		type: 'options',
		default: '',
		options: [
			{
				name: 'Extra High',
				value: 'xhigh',
				description: 'Spend more effort on complex analysis than High',
			},
			{ name: 'High', value: 'high', description: 'Allow more reasoning for multi-step problems' },
			{ name: 'Low', value: 'low', description: 'Favor speed for straightforward tasks' },
			{
				name: 'Maximum',
				value: 'max',
				description: 'Request the largest supported reasoning effort',
			},
			{ name: 'Medium', value: 'medium', description: 'Balance reasoning depth and response time' },
			{
				name: 'Minimal',
				value: 'minimal',
				description: 'Request the smallest available reasoning effort',
			},
			{
				name: 'Model Default',
				value: '',
				description: 'Let the model choose its reasoning effort',
			},
			{
				name: 'None',
				value: 'none',
				description: 'Ask the model to skip reasoning where supported',
			},
		],
		description:
			'Higher effort may increase latency and cost. Available levels depend on the model.',
	},
	{
		displayName: 'Response Format',
		name: 'responseFormat',
		type: 'options',
		default: '',
		options: [
			{
				name: 'Model Default',
				value: '',
				description: 'Use the normal response format for this model',
			},
			{
				name: 'JSON Object',
				value: 'json_object',
				description: 'Ask for JSON in the prompt and describe the expected fields',
			},
			{
				name: 'Text',
				value: 'text',
				description: 'Return a plain text response without enforcing JSON',
			},
		],
		description: 'For JSON responses, explicitly ask for JSON in your prompt',
	},
	{
		displayName: 'Sampling Temperature',
		name: 'temperature',
		description:
			'Lower values favor consistent answers. Higher values allow more variation. Usually adjust either temperature or Top P.',
		type: 'number',
		default: 0.7,
		typeOptions: { minValue: 0, maxValue: 2, numberPrecision: 2 },
	},
	{
		displayName: 'Timeout',
		name: 'timeout',
		type: 'number',
		default: 120000,
		typeOptions: { minValue: 1000 },
		description: 'Time to wait per request in milliseconds. 120000 is two minutes.',
	},
	{
		displayName: 'Tool Call Repair',
		name: 'toolRepair',
		type: 'boolean',
		default: true,
		description: 'Whether to repair unambiguous tool call format errors',
	},
	{
		displayName: 'Top P',
		name: 'topP',
		description:
			'Sample from the most likely tokens up to this cumulative probability. Lower values narrow the choices.',
		type: 'number',
		default: 1,
		typeOptions: { minValue: 0, maxValue: 1, numberPrecision: 2 },
	},
	{
		displayName: 'Web Search',
		name: 'webSearch',
		type: 'boolean',
		default: false,
		description:
			'Whether to run a paid Staan search on every model request. Requires web search permission. An agent may make multiple requests.',
	},
];
function params(o: Options) {
	const extra: Record<string, unknown> = {};
	if (o.reasoningEffort) extra.reasoning = { effort: o.reasoningEffort };
	if (o.responseFormat) extra.response_format = { type: o.responseFormat };
	const p: Record<string, unknown> = {};
	const r = o.providerRouting ?? {};
	for (const k of ['order', 'only', 'ignore'] as const) {
		const values = r[k]
			?.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
		if (values?.length) p[k] = [...new Set(values)];
	}
	if (r.sort) p.sort = r.sort;
	if (r.allowFallbacks !== undefined) p.allow_fallbacks = r.allowFallbacks;
	if (r.requireParameters !== undefined) p.require_parameters = r.requireParameters;
	if (r.dataCollection) p.data_collection = r.dataCollection;
	if (r.zdr) p.zdr = true;
	if (Object.keys(p).length) extra.provider = p;
	const plugins = [];
	if (o.maskContacts)
		plugins.push({ id: 'pii-redact', entities: ['email', 'phone'], restore: false });
	if (o.webSearch) plugins.push({ id: 'web', engine: 'staan', max_results: 3 });
	if (o.toolRepair !== undefined) plugins.push({ id: 'tool-call-healing', enabled: o.toolRepair });
	if (o.jsonRepair !== undefined) plugins.push({ id: 'response-healing', enabled: o.jsonRepair });
	if (plugins.length) extra.plugins = plugins;
	return extra;
}
export class TokenlaneChatModel implements INodeType {
	methods = { listSearch: { chatModels: search('chat') } };
	description: INodeTypeDescription = {
		subtitle: '={{$parameter["model"]?.value || $parameter["model"]}}',
		displayName: 'Tokenlane Chat Model',
		name: 'tokenlaneChatModel',
		icon,
		group: ['transform'],
		version: 1,
		defaults: { name: 'Tokenlane Chat Model' },
		description: 'Connect Tokenlane to an AI Agent, classifier, extractor or chain',
		codex: {
			categories: ['AI'],
			subcategories: { AI: ['Language Models', 'Root Nodes'], 'Language Models': ['Chat Models'] },
		},
		inputs: [],
		outputs: [NodeConnectionTypes.AiLanguageModel],
		outputNames: ['Model'],
		credentials,
		properties: [
			picker('chat'),
			{
				displayName: 'Options',
				name: 'options',
				description:
					'Adjust output, routing and optional plugins for each model call. An agent may call the model several times.',
				placeholder: 'Add Option',
				type: 'collection',
				default: {},
				options,
			},
		],
	};
	async supplyData(this: ISupplyDataFunctions, itemIndex: number): Promise<SupplyData> {
		const { apiKey } = await this.getCredentials('tokenlaneApi');
		const o = this.getNodeParameter('options', itemIndex, {}) as Options;
		if (o.providerRouting?.order?.trim() && o.providerRouting.sort)
			throw new NodeOperationError(
				this.getNode(),
				'Choose either a preferred provider order or automatic sorting.',
			);
		return supplyModel(this, {
			type: 'openai',
			apiKey: String(apiKey),
			baseUrl,
			model: modelId(this, itemIndex),
			useResponsesApi: false,
			temperature: o.temperature,
			maxTokens: o.maxTokens,
			topP: o.topP,
			presencePenalty: o.presencePenalty,
			frequencyPenalty: o.frequencyPenalty,
			timeout: o.timeout ?? 120000,
			maxRetries: o.maxRetries ?? 0,
			additionalParams: params(o),
		});
	}
}
