const { readFileSync, writeFileSync } = require('node:fs');
const oldType = '@tokenlane/n8n-nodes-tokenlane.tokenlaneManagement';
const newType = '@tokenlane/n8n-nodes-tokenlane.tokenlane';

function workflows(input) {
	const items = Array.isArray(input) ? input : [input];
	if (!items.every((w) => Array.isArray(w?.nodes)))
		throw new Error('Expected an n8n workflow export.');
	return items;
}

function monitoringSteps(input) {
	const found = [];
	for (const [i, workflow] of workflows(input).entries()) {
		for (const [j, node] of workflow.nodes.entries()) {
			if (node.type !== oldType && node.type !== newType) continue;
			if (node.parameters?.resource !== 'monitor') continue;
			const action = node.parameters.operation === 'requests' ? 'Get Requests' : 'Get Usage';
			found.push(`Workflow ${i + 1}, node ${j + 1} (${action})`);
		}
	}
	return found;
}

function migrate(input) {
	let count = 0;
	for (const workflow of workflows(input)) {
		for (const node of workflow.nodes) {
			if (node.type !== oldType) continue;
			if (
				node.typeVersion !== 1 ||
				!node.parameters ||
				Array.isArray(node.parameters) ||
				typeof node.parameters !== 'object'
			)
				throw new Error('Unsupported management node. Review the export manually.');
			node.type = newType;
			node.parameters.resource ??= 'credits';
			count++;
		}
	}
	return count;
}

if (require.main === module) {
	const check = process.argv[2] === '--check';
	const [source, destination] = process.argv.slice(check ? 3 : 2);
	if (!source || (!check && !destination) || (check && destination))
		throw new Error(
			'Usage: node scripts/migrate-workflow.cjs --check original.json | original.json migrated.json',
		);
	let data;
	try {
		data = JSON.parse(readFileSync(source, 'utf8'));
	} catch {
		throw new Error('Cannot read the workflow export. Check the file and JSON format.');
	}
	const affected = monitoringSteps(data);
	if (affected.length) {
		console.warn(affected.join('\n'));
		console.warn(
			'Review these Monitoring steps manually before activation. See the upgrade guide in the README.',
		);
	}
	if (check) {
		if (!affected.length) console.log('No Tokenlane Monitoring steps found.');
		process.exitCode = affected.length ? 2 : 0;
	} else {
		const count = migrate(data);
		if (count)
			writeFileSync(destination, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
		console.log(
			count
				? 'Management nodes migrated: ' + count
				: 'No legacy management nodes found. No file written.',
		);
	}
}
module.exports = { migrate, monitoringSteps };
