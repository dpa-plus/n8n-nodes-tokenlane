import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class TokenlaneApi implements ICredentialType {
	name = 'tokenlaneApi';
	icon = {
		light: 'file:../nodes/Tokenlane/tokenlane.svg',
		dark: 'file:../nodes/Tokenlane/tokenlane.dark.svg',
	} as const;
	displayName = 'Tokenlane API';
	documentationUrl = 'https://tokenlane.de/docs';
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Paste a workspace inference key without the Bearer prefix. Testing reads key limits without running a model.',
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};
	test: ICredentialTestRequest = {
		request: { baseURL: 'https://api.tokenlane.de/v1', url: '/key', method: 'GET' },
	};
}
