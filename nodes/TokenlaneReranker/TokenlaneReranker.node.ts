import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
	INodeType,
	INodeTypeDescription,
	ISupplyDataFunctions,
	SupplyData,
} from 'n8n-workflow';
import { baseUrl, credentials, icon, modelId, picker, search } from '../catalog';
type Doc = { pageContent: string; metadata: Record<string, unknown> };

export class TokenlaneReranker implements INodeType {
	methods = { listSearch: { rerankModels: search('rerank') } };
	description: INodeTypeDescription = {
		subtitle: '={{$parameter["model"]?.value || $parameter["model"]}}',
		displayName: 'Reranker Tokenlane',
		name: 'tokenlaneReranker',
		icon,
		group: ['transform'],
		version: 1,
		defaults: { name: 'Reranker Tokenlane' },
		description: 'Rank vector store results by relevance with Tokenlane',
		codex: { categories: ['AI'], subcategories: { AI: ['Rerankers'] } },
		inputs: [],
		outputs: [NodeConnectionTypes.AiReranker],
		outputNames: ['Reranker'],
		credentials,
		properties: [
			picker('rerank'),
			{
				displayName: 'Top N',
				name: 'topN',
				required: true,
				type: 'number',
				default: 3,
				typeOptions: { minValue: 1 },
				description:
					'Maximum documents to keep after ranking. For example, retrieve 20 candidates and keep the best 3.',
			},
		],
	};
	async supplyData(this: ISupplyDataFunctions, itemIndex: number): Promise<SupplyData> {
		const model = modelId(this, itemIndex);
		const limit = this.getNodeParameter('topN', itemIndex, 3) as number;
		if (!Number.isInteger(limit) || limit < 1)
			throw new NodeOperationError(this.getNode(), 'Top N must be a positive integer.');
		const compressDocuments = async (docs: Doc[], query: string) => {
			if (!docs.length) return [];
			const top = Math.min(limit, docs.length);
			const result = await this.helpers.httpRequestWithAuthentication.call(this, 'tokenlaneApi', {
				method: 'POST',
				url: baseUrl + '/rerank',
				body: { model, query, documents: docs.map((d) => d.pageContent), top_n: top },
				json: true,
				timeout: 90000,
				disableFollowRedirect: true,
			});
			const rows = result?.results as { index: number; relevance_score: number }[];
			const invalid = () =>
				new NodeOperationError(
					this.getNode(),
					'Tokenlane returned invalid document indices or scores.',
				);
			if (!Array.isArray(rows) || rows.length !== top) throw invalid();
			const used = new Set<number>();
			return rows.map(({ index, relevance_score }) => {
				if (
					!Number.isInteger(index) ||
					!docs[index] ||
					used.has(index) ||
					!Number.isFinite(relevance_score)
				)
					throw invalid();
				used.add(index);
				return {
					...docs[index],
					metadata: { ...docs[index].metadata, relevanceScore: relevance_score },
				};
			});
		};
		return { response: { compressDocuments } };
	}
}
