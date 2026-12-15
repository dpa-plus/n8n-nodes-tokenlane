import { NodeOperationError } from 'n8n-workflow';
import type {
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodeProperties,
	IExecuteFunctions,
	ISupplyDataFunctions,
} from 'n8n-workflow';

export const baseUrl = 'https://api.tokenlane.de/v1';
export const credentials = [{ name: 'tokenlaneApi', required: true }];
export const icon = {
	light: 'file:../Tokenlane/tokenlane.svg',
	dark: 'file:../Tokenlane/tokenlane.dark.svg',
} as const;

const routes = {
	read: 'ocr',
	transcribe: 'audio/transcriptions',
	classify: 'systemone',
	extract: 'chat/completions',
	chat: 'chat/completions',
	embeddings: 'embeddings',
	rerank: 'rerank',
	redact: 'pii/redact',
};
type Kind = keyof typeof routes;
export const defaults: Record<Kind, string> = {
	read: 'tokenlane/ocr',
	transcribe: 'tokenlane/transcribe',
	classify: 'tokenlane/decisions',
	extract: 'deepseek/deepseek-v4.1-flash-1017',
	chat: 'tokenlane/allround',
	embeddings: 'baai/bge-m3',
	rerank: 'baai/bge-reranker-v2-m3',
	redact: 'grunden/gliner-multi-pii',
};
const modelHints: Record<Kind, string> = {
	chat: 'For agents that call tools, choose a model marked Tools. Use By ID for an expression.',
	read: 'Choose an OCR model for PDF pages. Use Extract Fields next to structure the text.',
	transcribe:
		'Choose a speech-to-text model. Set Language if you already know the spoken language.',
	classify:
		'Decisions selects one of your labels. Route uncertain results to review using confidence.',
	extract:
		'Only models that advertise structured output appear here. Validate the returned fields before use.',
	redact: 'The detector receives the original text. Check the masked result before sharing it.',
	embeddings:
		'Use the same model for indexing and searches. Rebuild the index when changing models.',
	rerank:
		'Reranking reorders retrieved documents. Set Top N below the number retrieved to narrow the results.',
};
export function picker(kind: Kind): INodeProperties {
	const id = defaults[kind];
	return {
		displayName: 'Model',
		name: 'model',
		hint: modelHints[kind],
		type: 'resourceLocator',
		required: true,
		default: { mode: 'list', value: id, cachedResultName: id },
		description:
			'Search the live Tokenlane catalog or enter a model ID. Workspace and key policies apply at execution.',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: kind + 'Models',
					searchable: true,
					skipCredentialsCheckInRLC: true,
				},
			},
			{ displayName: 'By ID', name: 'id', type: 'string', placeholder: 'e.g. ' + id },
		],
	};
}
type Row = {
	id: string;
	name?: string;
	endpoints?: string[];
	supported_parameters?: string[];
	context_length?: number;
	architecture?: { input_modalities?: string[]; output_modalities?: string[] };
};
export function search(kind: Kind) {
	return async function (this: ILoadOptionsFunctions, filter = ''): Promise<INodeListSearchResult> {
		const endpoint = '/v1/' + routes[kind];
		const qs: Record<string, string> = { endpoints: endpoint };
		if (kind === 'extract') qs.supported_parameters = 'structured_outputs';
		let data: Row[];
		try {
			const request = {
				method: 'GET' as const,
				url: baseUrl + '/models',
				qs,
				json: true,
				timeout: 12000,
				disableFollowRedirect: true,
			};
			const result = this.getNode().credentials?.tokenlaneApi
				? await this.helpers.httpRequestWithAuthentication.call(this, 'tokenlaneApi', request)
				: await this.helpers.httpRequest(request);
			if (!Array.isArray(result?.data))
				throw new NodeOperationError(this.getNode(), 'Invalid model catalog');
			data = result.data;
		} catch {
			throw new NodeOperationError(
				this.getNode(),
				'Cannot load Tokenlane models. Check the credential or choose By ID.',
			);
		}
		const term = (filter ?? '').trim().toLowerCase();
		const ids = new Set<string>();
		const results = [];
		for (const row of data) {
			if (
				typeof row?.id !== 'string' ||
				!row.id.trim() ||
				ids.has(row.id) ||
				!row.endpoints?.includes(endpoint)
			)
				continue;
			if (kind === 'extract' && !row.supported_parameters?.includes('structured_outputs')) continue;
			if (kind === 'chat' && !row.architecture?.output_modalities?.includes('text')) continue;
			const name = typeof row.name === 'string' && row.name.trim() ? row.name : row.id;
			if (![name, row.id].some((s) => s.toLowerCase().includes(term))) continue;
			ids.add(row.id);
			const tags: string[] = [];
			if (row.id.startsWith('tokenlane/')) tags.push('Model pool');
			if (kind === 'chat' || kind === 'extract') {
				if (row.supported_parameters?.includes('tools')) tags.push('Tools');
				if (row.architecture?.input_modalities?.includes('image')) tags.push('Vision');
				if (row.supported_parameters?.includes('structured_outputs'))
					tags.push('Structured output');
				if (row.context_length)
					tags.push(row.context_length.toLocaleString('en-US') + ' context tokens');
			}
			const label = [
				name,
				...tags.map((tag) =>
					tag
						.replace('Structured output', 'JSON')
						.replace('Model pool', 'Pool')
						.replace(' context tokens', ' tokens'),
				),
			].join(' · ');
			if (name !== row.id) tags.push(row.id);
			if (!tags.length) tags.push(endpoint);
			results.push({ name: label, value: row.id, description: tags.join(' · ') });
		}
		const priority = (id: string) =>
			id === defaults[kind] ? 0 : id.startsWith('tokenlane/') ? 1 : 2;
		results.sort((a, b) => priority(a.value) - priority(b.value) || a.name.localeCompare(b.name));
		return { results };
	};
}
export function modelId(ctx: IExecuteFunctions | ISupplyDataFunctions, index: number, field = 'model'): string {
	const selected = ctx.getNodeParameter(field, index);
	const value = typeof selected === 'string' ? selected : (selected as { value?: unknown })?.value;
	if (typeof value !== 'string' || !value.trim())
		throw new NodeOperationError(ctx.getNode(), 'Select a Tokenlane model or enter its ID.', {
			itemIndex: index,
		});
	return value.trim();
}
