const test = require('node:test');
const assert = require('node:assert/strict');
// Capture the SDK boundary without sending requests to a paid provider.
const sdk = require.resolve('@n8n/ai-node-sdk');
require.cache[sdk] = { loaded: true, exports: { supplyModel: (_, params) => params } };
const { TokenlaneChatModel } = require('../dist/nodes/TokenlaneChatModel/TokenlaneChatModel.node');
delete require.cache[sdk];
const node = new TokenlaneChatModel();
function config(options) {
	return node.supplyData.call(
		{
			getNode: () => ({ name: 'Chat', type: 'tokenlaneChatModel', parameters: {} }),
			getCredentials: async () => ({ apiKey: 'synthetic' }),
			getNodeParameter: (name) =>
				name === 'options' ? options : { mode: 'id', value: 'vendor/model' },
		},
		0,
	);
}
test('default chat leaves paid plugins, provider rules and model settings unset', async () => {
	const result = await config({});
	assert.deepEqual(result.additionalParams, {});
	assert.equal(result.model, 'vendor/model');
	assert.equal(result.maxRetries, 0);
	assert.equal(result.useResponsesApi, false);
});
test('chat forwards explicitly enabled plugins, disabled repairs and restrictive routing', async () => {
	const result = await config({
		webSearch: true,
		maskContacts: true,
		jsonRepair: false,
		toolRepair: false,
		reasoningEffort: 'high',
		responseFormat: 'json_object',
		providerRouting: {
			only: 'a, b, a',
			ignore: 'c',
			allowFallbacks: false,
			zdr: true,
			dataCollection: 'deny',
			requireParameters: true,
		},
	});
	assert.deepEqual(result.additionalParams, {
		reasoning: { effort: 'high' },
		response_format: { type: 'json_object' },
		provider: {
			only: ['a', 'b'],
			ignore: ['c'],
			allow_fallbacks: false,
			zdr: true,
			data_collection: 'deny',
			require_parameters: true,
		},
		plugins: [
			{ id: 'pii-redact', entities: ['email', 'phone'], restore: false },
			{ id: 'web', engine: 'staan', max_results: 3 },
			{ id: 'tool-call-healing', enabled: false },
			{ id: 'response-healing', enabled: false },
		],
	});
});
test('conflicting route order and automatic sorting fail before the SDK request', async () => {
	await assert.rejects(
		config({ providerRouting: { order: 'provider', sort: 'price' } }),
		/either a preferred provider order/,
	);
});
