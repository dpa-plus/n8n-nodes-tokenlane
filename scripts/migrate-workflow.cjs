const { readFileSync, writeFileSync } = require('node:fs');
const oldType = '@tokenlane/n8n-nodes-tokenlane.tokenlaneManagement';
const newType = '@tokenlane/n8n-nodes-tokenlane.tokenlane';

function migrate(input) {
	let count = 0;
	for (const workflow of Array.isArray(input) ? input : [input]) {
		if (!Array.isArray(workflow?.nodes)) throw new Error('Expected an n8n workflow export.');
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
	const [source, destination] = process.argv.slice(2);
	if (!source || !destination)
		throw new Error('Usage: node scripts/migrate-workflow.cjs original.json migrated.json');
	const data = JSON.parse(readFileSync(source, 'utf8'));
	const count = migrate(data);
	if (count)
		writeFileSync(destination, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
	console.log(
		count
			? 'Management nodes migrated: ' + count
			: 'No legacy management nodes found. No file written.',
	);
}
module.exports = { migrate };
