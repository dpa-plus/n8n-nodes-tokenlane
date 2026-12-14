import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
	INodeType,
	INodeTypeDescription,
	ISupplyDataFunctions,
	SupplyData,
} from 'n8n-workflow';
import { baseUrl, credentials, icon, modelId, picker, search } from '../catalog';

export class TokenlaneEmbeddings implements INodeType {
	methods = { listSearch: { embeddingsModels: search('embeddings') } };
	description: INodeTypeDescription = {
		subtitle: '={{$parameter["model"]?.value || $parameter["model"]}}',
		displayName: 'Embeddings Tokenlane',
		name: 'tokenlaneEmbeddings',
		icon,
		group: ['transform'],
		version: 1,
		defaults: { name: 'Embeddings Tokenlane' },
		description: 'Embed documents and queries using a Tokenlane model',
		codex: { categories: ['AI'], subcategories: { AI: ['Embeddings'] } },
		inputs: [],
		outputs: [NodeConnectionTypes.AiEmbedding],
		outputNames: ['Embeddings'],
		credentials,
		properties: [
			picker('embeddings'),
			{
				displayName: 'Batch Size',
				name: 'batchSize',
				required: true,
				type: 'number',
				default: 16,
				typeOptions: { minValue: 1, maxValue: 128 },
				description:
					'Maximum documents per request. Reduce this for long documents or if a batch exceeds the model input limit.',
			},
		],
	};
	async supplyData(this: ISupplyDataFunctions, itemIndex: number): Promise<SupplyData> {
		const model = modelId(this, itemIndex);
		const size = this.getNodeParameter('batchSize', itemIndex, 16) as number;
		if (!Number.isInteger(size) || size < 1 || size > 128)
			throw new NodeOperationError(this.getNode(), 'Use a batch size between 1 and 128.');
		const embedDocuments = async (texts: string[]) => {
			const output: number[][] = [];
			let dimension: number | undefined;
			for (let i = 0; i < texts.length; i += size) {
				const input = texts.slice(i, i + size);
				if (input.some((t) => typeof t !== 'string' || !t.trim()))
					throw new NodeOperationError(this.getNode(), 'Remove empty documents before embedding.');
				const result = await this.helpers.httpRequestWithAuthentication.call(this, 'tokenlaneApi', {
					method: 'POST',
					url: baseUrl + '/embeddings',
					body: { model, input, encoding_format: 'float' },
					json: true,
					timeout: 90000,
					disableFollowRedirect: true,
				});
				const rows = result?.data as { index: number; embedding: number[] }[];
				const invalid = () =>
					new NodeOperationError(
						this.getNode(),
						'Tokenlane returned missing, invalid or inconsistent vectors.',
					);
				if (!Array.isArray(rows) || rows.length !== input.length) throw invalid();
				rows.sort((a, b) => a.index - b.index);
				for (const [index, row] of rows.entries()) {
					if (
						row.index !== index ||
						!Array.isArray(row.embedding) ||
						!row.embedding.length ||
						!row.embedding.every(Number.isFinite)
					)
						throw invalid();
					dimension ??= row.embedding.length;
					if (row.embedding.length !== dimension) throw invalid();
					output.push(row.embedding);
				}
			}
			return output;
		};
		return {
			response: {
				embedDocuments,
				embedQuery: async (text: string) => (await embedDocuments([text]))[0],
			},
		};
	}
}
