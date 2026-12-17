<p align="center">
  <a href="https://tokenlane.de/"><img src="https://raw.githubusercontent.com/dpa-plus/n8n-nodes-tokenlane/main/.github/assets/tokenlane.png" width="100%" alt="Tokenlane for n8n" /></a>
</p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> &nbsp;·&nbsp; <a href="#video-walkthrough"><strong>Video</strong></a> &nbsp;·&nbsp; <a href="#example-workflows"><strong>Workflows</strong></a> &nbsp;·&nbsp; <a href="https://www.npmjs.com/package/@tokenlane/n8n-nodes-tokenlane"><strong>npm</strong></a> &nbsp;·&nbsp; <a href="https://tokenlane.de/docs/guides/n8n"><strong>Tokenlane docs</strong></a>
</p>

Connect an AI Agent, process a PDF or search a knowledge base with a single Tokenlane inference key. Organization reporting uses a separate management key.

## Install

[Tokenlane](https://n8n.io/integrations/tokenlane/) is a verified community package for n8n Cloud and self-hosted n8n. An instance owner or admin installs it once for the team.

1. On the canvas, open **+** and search for **Tokenlane**. Under **More from the community**, select **Tokenlane** and click **Install**.
2. To use it with an agent, open the **Chat Model** input on an **AI Agent** and choose **Tokenlane Chat Model**. The installation includes all four nodes.
3. Create a **Tokenlane API** credential with a dedicated [inference key](https://tokenlane.de/keys) and a spending limit. Model calls incur charges.

If the package is missing from search, check that [verified community nodes](https://docs.n8n.io/integrations/community-nodes/installation-and-management/install-verified-community-nodes/) are enabled. On self-hosted n8n, a timeout while fetching the community catalog can leave the list incomplete. Check the instance logs for `Error fetching from Strapi API` and retry after the catalog refreshes.

<a name="install-on-self-hosted-n8n"></a>
<details>
<summary>Install by package name on self-hosted n8n</summary>

If your instance allows installation by package name, open **Settings → Community nodes → Install**. Enter the name below, review the source and install it.

```text
@tokenlane/n8n-nodes-tokenlane
```

Tested on self-hosted n8n 3.5.8 with AI Node SDK 1.5.6.

</details>

## Upgrading workflows that use Monitoring

The management API no longer provides period comparisons or request logs. In version 0.5.0, saved **Monitoring** steps stop with a migration message before making a request. Installing an older version cannot restore access.

| Existing step | What to do |
| --- | --- |
| **Monitoring → Get Usage** | For current usage, select **Inference Key → Get** and read `usage.periodPicoEur`. For a workspace budget, use **Workspace → Get** and check `budget` before reading `spentPicoEur`. To compare two periods, sign in to [Activity](https://tokenlane.de/activity). |
| **Monitoring → Get Requests** | Sign in to [Logs](https://tokenlane.de/logs) to inspect requests. There is no equivalent management-key action. |

Export and back up your workflows. To locate affected nodes, run this check from a checkout of this repository. It reads a single export or an array of workflows locally, reports positions starting at 1 and exits with code 2 if a step needs review. It writes no files.

```sh
node scripts/migrate-workflow.cjs --check original.json
```

Test a copy before activating it. Update downstream expressions and error branches, especially if you enabled **Continue On Fail**. Each key has its own budget period. The current spend does not reproduce an arbitrary date range or a previous period.

## Upgrading from 0.3.x

Version 0.4.0 combines AI tasks and administration in **Tokenlane**. Existing inference nodes and agent tools keep their model IDs. The separate **Tokenlane Management** node has been removed. Before upgrading, export affected workflows and keep a backup of the original JSON.

For each old management node, change only its node `type` from `@tokenlane/n8n-nodes-tokenlane.tokenlaneManagement` to `@tokenlane/n8n-nodes-tokenlane.tokenlane`. Keep the name, version, resource, operation, connections and credential references. Alternatively, run the [local migration helper](scripts/migrate-workflow.cjs) from this repository with Node.js:

```sh
node scripts/migrate-workflow.cjs original.json migrated.json
```

The helper writes a new file only when it finds legacy management nodes. It flags [Monitoring steps](#upgrading-workflows-that-use-monitoring) for manual review and preserves their settings. Keep exports private. Import into a test workflow, check credential assignments and test read operations before replacing the original. Leave key changes disabled until reviewed.

## Video walkthrough

A warehouse worker finds two crushed cartons and records the damage in a voice memo. See how n8n combines that recording with a delivery note and finds the warehouse policy for reporting the damage.

[![Watch the English walkthrough](https://cdn.prozesshub.eu/assets/clients/dpa/videos/tutorials/tokenlane-n8n/tokenlane-n8n-en-v3-thumbnail.jpg)](https://cdn.prozesshub.eu/assets/clients/dpa/videos/tutorials/tokenlane-n8n/tokenlane-n8n-en-v3.mp4)

**Version 0.4.0 · 4 min 13 s** · [Watch in English](https://cdn.prozesshub.eu/assets/clients/dpa/videos/tutorials/tokenlane-n8n/tokenlane-n8n-en-v3.mp4) · [Auf Deutsch ansehen](https://cdn.prozesshub.eu/assets/clients/dpa/videos/tutorials/tokenlane-n8n/tokenlane-n8n-de-v3.mp4) · [English captions](https://github.com/dpa-plus/n8n-nodes-tokenlane/releases/download/v0.4.0/Tokenlane-n8n-en.vtt) · [Deutsche Untertitel](https://github.com/dpa-plus/n8n-nodes-tokenlane/releases/download/v0.4.0/Tokenlane-n8n-de.vtt)

[Download the four demo workflows](https://github.com/dpa-plus/n8n-nodes-tokenlane/releases/download/v0.4.0/Tokenlane-n8n-workflows.zip) and select your own Tokenlane inference credential after import.

Recorded on self-hosted n8n 3.5.8 with synthetic data. Narration and music are AI-generated.

## Choose a node

| Node | Use it to |
| --- | --- |
| [Tokenlane Chat Model](#start-with-an-agent) | Supply a model to an agent, chain, classifier or extractor |
| [Tokenlane](#tokenlane-actions) | Process documents, audio and text or [manage usage, budgets and keys](#tokenlane-management) |
| [Embeddings Tokenlane](#retrieval) | Index documents and embed queries for a vector store |
| [Reranker Tokenlane](#retrieval) | Sort retrieved passages by relevance |

## Start with an agent

1. Keep **Tokenlane Allround** for automatic model selection or search the live catalog for a model with tool support. Use **By ID** for a fixed ID or an expression.
2. Connect **Calculator**, open the chat and ask the agent to multiply 147 by 23. Check that the tool ran and the answer is **3381**.
3. To use Tokenlane itself as a tool, connect **Tokenlane** to the agent’s Tool input and select an action. For sensitive data, redact the input before it reaches the agent.

The credential test calls `GET /v1/key` without generating text. Workspace and key permissions are checked when the workflow runs.

## Example workflows

Import an example from the repository's [examples](examples/) folder. All workflows start inactive and contain no credentials. Use Tokenlane API for inference and the personal budget example. Workspace reporting uses Tokenlane Management API.

- [AI Agent and Calculator](examples/agent.json) — try the private chat from the n8n editor.
- [Basic LLM Chain](examples/chain.json) — use a pinned model ID, reasoning effort and price routing.
- [Text Classifier](examples/classifier.json) — use the chat model in a built-in classifier.
- [Decisions and Switch](examples/decisions.json) — send uncertain cases to manual review.
- [Vector search](examples/rag.json) — index three synthetic documents with BGE-M3, retrieve and rerank with a separate model. The in-memory store is for demonstration only.
- [Personal budget](examples/budget.json) — review remaining funds with your inference key.
- [Workspace budgets and active keys](examples/management.json) — check the account balance once and list active inference keys for each workspace.

For examples that use built-in HTTP Request nodes, see [invoice extraction and support routing](https://github.com/dpa-plus/tokenlane-examples/tree/main/n8n).

## Chat settings

The default configuration leaves sampling, reasoning and routing to the gateway. Set a token limit, reasoning effort, timeout and penalties only when needed. JSON output requires a prompt asking for JSON. For routing, choose sorting or a preferred provider order. Provider exclusions, strict parameter support, fallback settings, data collection and zero retention can narrow the available routes. These controls cannot override stricter policies.

Contact masking is optional. It sends messages to a detector before chat inference and keeps detected phone numbers and emails masked in replies. It can miss data. Web search is opt-in and may be charged on every model step, including agent loops. Leave repair options unset to use [gateway defaults](https://tokenlane.de/docs/guides/plugins). Avoid stacking client retries with fallback routes.

## Retrieval

Connect **Embeddings Tokenlane** to the embedding input of a vector store. Use the same model for indexing and querying. Re-index before changing the embedding model. Enable reranking on the store and connect **Reranker Tokenlane** to its reranker input. Set Top N below the number of retrieved candidates. Only the query and candidate texts are sent for reranking. Document metadata stays attached locally.

## Tokenlane actions

Select **AI Task** under **Resource**, then choose an operation. The model picker follows the selected operation. Choose **By ID** for fixed IDs and expressions. As an AI Agent tool, Tokenlane exposes only these five inference actions.

| Operation | Input | Result |
|---|---|---|
| Read Document | Binary PDF | Text in page order and page count. A blank page fails the operation. |
| Transcribe Audio | Binary WAV, MP3, FLAC, M4A, OGG or WebM, optional language | Transcript |
| Extract Fields | Text and instructions | Parsed JSON fields. Validate the business schema separately. |
| Classify Text | Text, instructions and named choices | Decisions result with choice, confidence and probabilities. Route with Switch or If. |
| Redact Personal Data | Text | Masked text and detected entities. Review outputs before further use. |

The dedicated classification action calls `/v1/systemone`. The built-in n8n Text Classifier uses a chat model instead. Each action filters the model picker to its own API. Inference requests use `https://api.tokenlane.de/v1`. See the [API reference](https://tokenlane.de/docs).

## Data and costs

The configured inference key, inputs, prompts, tool data and documents are sent to Tokenlane as required for the selected operation. The package adds no telemetry or file storage. n8n may save inputs and outputs, especially while a form waits for confirmation. Limit access and retention. Use the Tokenlane workspace to check actual charges in EUR.

## Tokenlane Management

On the regular **Tokenlane** node, select **My Inference Key** under **Resource** to read the current key's limits, remaining budget and usage using the existing **Tokenlane API** credential. No organization credential is needed.

For **Credit**, **Inference Key** or **Workspace**, create a separate **Tokenlane Management API** credential. Validation lists workspaces. Use a dedicated management key from your organization and restrict access to trusted workflow editors. Management keys can change inference keys on the server. **Allow Key Changes** is off by default and only controls this node. Keep reporting and provisioning credentials separate.

- Inspect workspace budgets, account balance and transactions. Monetary fields ending in Picos or PicoEur use trillionths of a euro. Preserve large integer strings.
- Use **Inference Key → Get Many** to filter by workspace or status. Check `usage.periodStartsAt` before comparing current spending across keys.
- Find inference keys by name or enter an ID manually. Renaming and disabling leave existing policies intact. Management keys cannot be targets. Management is unavailable as a direct AI Agent tool.

### Optional provisioning

Enable **Allow Key Changes** in a dedicated credential and **Confirm Key Change** on the node. Each write accepts one input item. For creation, set a spending limit and expiry, select the workspace and optionally restrict models, providers or data retention. Turn off Retry On Fail. If delivery fails or the request times out, check the console and disable any orphaned key before trying again.

Generate a recipient key pair on a trusted machine outside n8n. Use a fresh directory and keep the private key there.

```sh
umask 077
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out recipient.pem
openssl pkey -in recipient.pem -pubout -out recipient.pub
```

Paste only recipient.pub into **Recipient Public Key (PEM)**. Save the returned encryptedKey value as key.b64 on the recipient machine and decrypt directly to a protected file.

```sh
umask 077
tr -d '[:space:]' < key.b64 | openssl base64 -d -A | openssl pkeyutl -decrypt -inkey recipient.pem -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -pkeyopt rsa_mgf1_md:sha256 -out inference.key
```

Move the secret into your secret manager. Keep both private files out of workflows, logs and version control. The API returns the new secret once. Only ciphertext is emitted in the workflow output.

## Development

Run `npm ci`, `npm run build`, `npm test` and `npm run lint`. Run `node tests/provider.test.cjs --catalog` for the public catalog check and `npx @n8n/scan-community-package .` for a local package scan. No publication is performed by these commands.

---

[Tokenlane](https://tokenlane.de/) · [Integration examples](https://github.com/dpa-plus/tokenlane-examples) · [Report an issue](https://github.com/dpa-plus/n8n-nodes-tokenlane/issues)

Keep keys, prompts and customer data out of public issues.
