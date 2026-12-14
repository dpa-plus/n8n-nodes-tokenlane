const test = require('node:test');
const assert = require('node:assert/strict');
const { search, modelId, defaults } = require('../dist/nodes/catalog');
const {
	TokenlaneEmbeddings,
} = require('../dist/nodes/TokenlaneEmbeddings/TokenlaneEmbeddings.node');
const { TokenlaneReranker } = require('../dist/nodes/TokenlaneReranker/TokenlaneReranker.node');
function ctx(request, model = 'custom/model') {
	return {
		getNode: () => ({ name: 'Test', type: 'test', typeVersion: 1, parameters: {} }),
		getNodeParameter: (name, i, fallback) => (name === 'model' ? model : fallback),
		helpers: {
			httpRequest: request,
			httpRequestWithAuthentication: async (type, opts) => {
				assert.equal(type, 'tokenlaneApi');
				return request(opts);
			},
		},
	};
}
test('Only compatible models appear and ID search works with mixed case', async () => {
	const context = ctx(async ({ qs }) => {
		assert.equal(qs.endpoints, '/v1/ocr');
		return {
			data: [
				{ id: 'tokenlane/ocr', name: 'Smart OCR', endpoints: ['/v1/ocr'] },
				{ id: 'other/ocr', name: 'Wrong endpoint', endpoints: ['/v1/chat/completions'] },
				{ id: 'vendor/a', name: 'Read pages', endpoints: ['/v1/ocr'] },
			],
		};
	});
	const list = search('read');
	assert.deepEqual(
		(await list.call(context)).results.map((r) => r.value),
		['tokenlane/ocr', 'vendor/a'],
	);
	assert.equal((await list.call(context, 'VENDOR/A')).results[0].name, 'Read pages');
	assert.equal((await list.call(context, 'wrong')).results.length, 0);
});
test('Custom key models stay scoped and no account catalog is cached', async () => {
	const picker = search('embeddings');
	for (const id of ['one', 'two']) {
		const c = ctx(async () => ({ data: [{ id, endpoints: ['/v1/embeddings'] }] }));
		c.getNode = () => ({ credentials: { tokenlaneApi: { id } } });
		c.helpers.httpRequest = () => assert.fail('wrong request');
		assert.deepEqual(
			(await picker.call(c)).results.map((r) => r.value),
			[id],
		);
	}
});
test('By ID accepts custom models even if discovery fails, with legacy string support', async () => {
	const c = ctx(
		async () => {
			throw new Error('offline');
		},
		{ mode: 'id', value: 'private/foo' },
	);
	await assert.rejects(search('chat').call(c), /By ID/);
	assert.equal(modelId(c, 0), 'private/foo');
	assert.equal(modelId(ctx(null, 'legacy/foo'), 0), 'legacy/foo');
	assert.throws(() => modelId(ctx(null, { value: '   ' }), 0), /Select/);
});
test('Embeddings keep input order and reject a partial response', async () => {
	const { response: e } = await TokenlaneEmbeddings.prototype.supplyData.call(
		ctx(async () => ({
			data: [
				{ index: 1, embedding: [2] },
				{ index: 0, embedding: [1] },
			],
		})),
		0,
	);
	assert.deepEqual(await e.embedDocuments(['first', 'second']), [[1], [2]]);
	await assert.rejects(e.embedDocuments(['first', 'second', 'third']), /vectors/);
});
test('Reranking selects the correct original metadata without transmitting it', async () => {
	const { response: r } = await TokenlaneReranker.prototype.supplyData.call(
		ctx(async ({ body }) => {
			assert.deepEqual(body.documents, ['a', 'b']);
			return {
				results: [
					{ index: 1, relevance_score: 0.9 },
					{ index: 0, relevance_score: 0.2 },
				],
			};
		}),
		0,
	);
	const docs = ['a', 'b'].map((pageContent) => ({ pageContent, metadata: { key: pageContent } }));
	assert.deepEqual((await r.compressDocuments(docs, 'b'))[0].metadata, {
		key: 'b',
		relevanceScore: 0.9,
	});
	assert.equal(docs[1].metadata.relevanceScore, undefined);
});
if (process.argv.includes('--catalog'))
	(async () => {
		for (const [operation, id] of Object.entries(defaults)) {
			const c = ctx(async ({ url, qs }) => {
				const response = await fetch(url + '?' + new URLSearchParams(qs));
				assert.equal(response.status, 200);
				return response.json();
			});
			const { results } = await search(operation).call(c);
			console.log(operation, results.length, results[0]?.value);
			assert.ok(results.some((row) => row.value === id));
		}
	})();
test('model hints reflect advertised capabilities and keep the exact selection ID', async () => {
	const data = [
		{
			id: 'acme/test',
			name: 'Test',
			endpoints: ['/v1/chat/completions'],
			architecture: { input_modalities: ['image'], output_modalities: ['text'] },
			supported_parameters: ['tools', 'structured_outputs'],
			context_length: 8192,
		},
		{
			id: 'acme/basic',
			endpoints: ['/v1/chat/completions'],
			architecture: { output_modalities: ['text'] },
		},
	];
	const { results } = await search('chat').call(ctx(async () => ({ data })));
	const rich = results.find((r) => r.value === 'acme/test');
	assert.match(rich.name, /Test.*Tools.*Vision.*JSON.*8,192/);
 assert.match(rich.description, /Tools.*Vision.*Structured output.*8,192.*acme\/test/);
	assert.doesNotMatch(
		results.find((r) => r.value === 'acme/basic').description,
		/Tools|Vision|Structured output/,
	);
});
