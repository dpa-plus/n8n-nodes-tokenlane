import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class TokenlaneManagementApi implements ICredentialType {
	name = 'tokenlaneManagementApi';
	displayName = 'Tokenlane Management API';
	icon = {
		light: 'file:../nodes/Tokenlane/tokenlane.svg',
		dark: 'file:../nodes/Tokenlane/tokenlane.dark.svg',
	} as const;
	documentationUrl = 'https://tokenlane.de/docs/guides/authentication';
	restrictToSupportedNodes = true as const;
	supportedNodes = ['@tokenlane/n8n-nodes-tokenlane.tokenlaneManagement'];
	properties: INodeProperties[] = [
		{
			displayName: 'Management Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			noDataExpression: true,
			description:
				'Paste an organization management key without the Bearer prefix. Testing lists accessible workspaces. Keep key changes off for reporting.',
		},
		{
			displayName: 'Allow Key Changes',
			name: 'allowWrites',
			type: 'boolean',
			default: false,
			noDataExpression: true,
			description:
				'Whether this node may create, rename or disable inference keys. This local restriction does not change the permissions of the underlying management key.',
		},
		{
			displayName: 'Recipient Public Key (PEM)',
			name: 'recipient',
			type: 'string',
			typeOptions: { rows: 5 },
			noDataExpression: true,
			default: '',
			displayOptions: { show: { allowWrites: [true] } },
			placeholder: '-----BEGIN PUBLIC KEY-----',
			description:
				'Required for creation only. Use a trusted RSA public key in SPKI format, at least 2048 bits. Never paste the private key.',
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};
	test: ICredentialTestRequest = {
		request: { baseURL: 'https://tokenlane.de', method: 'GET', url: '/api/workspaces' },
	};
}
