# Tokenlane for n8n

Use [Tokenlane](https://tokenlane.de/) for chat, document processing, semantic search and workspace monitoring in n8n. A workspace inference key is enough for all AI operations. Organization reporting and key administration use a separate management credential.

## Install on self-hosted n8n

Open **Settings → Community nodes → Install**, enter `@tokenlane/n8n-nodes-tokenlane` and follow the [n8n installation instructions](https://docs.n8n.io/integrations/community-nodes/installation/). This package was tested on n8n 3.5.8 with AI Node SDK 1.5.6. Verification by n8n is pending submission. Earlier versions and n8n Cloud have not been tested.

## Start with an agent

1. Add **AI Agent** and choose **Tokenlane Chat Model** from the Chat Model connector. Open a **Tokenlane API** credential and enter a dedicated inference key with a spending limit. Credential validation calls GET /v1/key without generating text.
2. Keep **Tokenlane Allround** to let the gateway select a model, or search for a model by name or ID. For agents, choose a model with tool support. Use **By ID** to enter a fixed ID or an expression. The catalog is not an entitlement list. Workspace and key policies still apply at execution.
3. Connect the Calculator tool, open the chat and ask it to multiply 147 by 23. The expected result is 3381. The model also connects to Basic LLM Chain, Text Classifier and Information Extractor.

## Chat settings

The default configuration leaves sampling, reasoning and routing to the gateway. Set a token limit, reasoning effort, timeout and penalties only when needed. JSON output requires a prompt asking for JSON. For routing, choose sorting or a preferred provider order. Provider exclusions, strict parameter support, fallback settings, data collection and zero retention can narrow the available routes. These controls cannot override stricter policies.

Contact masking is optional. It sends messages to a detector before chat inference and keeps detected phone numbers and emails masked in replies. It can miss data. Web search is opt-in and may be charged on every model step, including agent loops. Leave repair options unset to use [gateway defaults](https://tokenlane.de/docs/guides/plugins). Avoid stacking client retries with fallback routes.

## Retrieval

Connect **Embeddings Tokenlane** to the embedding input of a vector store. Use the same model for indexing and querying. Re-index before changing the embedding model. Enable reranking on the store and connect **Reranker Tokenlane** to its reranker input. Set Top N below the number of retrieved candidates. Only the query and candidate texts are sent for reranking. Document metadata stays attached locally.

## Tokenlane actions

| Operation | Input | Result |
|---|---|---|
| Read Document | Binary PDF | Text in page order and page count. A blank page fails the operation. |
| Transcribe Audio | Binary WAV, MP3, FLAC, M4A, OGG or WebM, optional language | Transcript |
| Extract Fields | Text and instructions | Parsed JSON fields. Validate the business schema separately. |
| Classify Text | Text, instructions and named choices | Decisions result with choice, confidence and probabilities. Route with Switch or If. |
| Redact Personal Data | Text | Masked text and detected entities. Review outputs before further use. |

The dedicated classification action calls /v1/systemone. The built-in n8n Text Classifier uses a chat model instead. Each action filters the model picker to its own API. All requests use https://api.tokenlane.de/v1. See the [API reference](https://tokenlane.de/docs).

## Data and costs

The configured inference key, inputs, prompts, tool data and documents are sent to Tokenlane as required for the selected operation. The package adds no telemetry or file storage. n8n may save inputs and outputs, especially while a form waits for confirmation. Limit access and retention. Use the Tokenlane workspace to check actual charges in EUR.

## Tokenlane Management

Start with **My Inference Key** to read the current key's limits, remaining budget and usage using the existing **Tokenlane API** credential. No organization credential is needed.

For organization reporting, create a separate **Tokenlane Management API** credential. Validation lists workspaces. Use a dedicated management key from your organization and restrict access to trusted workflow editors. Management keys can change inference keys on the server. **Allow Key Changes** is off by default and only controls this node. Keep reporting and provisioning credentials separate.

- Inspect workspace budgets, account balance and transactions. Monetary fields ending in Picos or PicoEur use trillionths of a euro. Preserve large integer strings.
- Compare usage with the prior period or list request metadata. Requests default to failures. Use a workspace, key and short time window to control execution size. Logs exclude prompts and responses.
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

## Example workflows

Import an example from the repository's [examples](examples/) folder. All workflows start inactive and contain no credentials. Use Tokenlane API for inference and the personal budget example. Workspace reporting uses Tokenlane Management API.

- [AI Agent and Calculator](examples/agent.json) — try the private chat from the n8n editor.
- [Basic LLM Chain](examples/chain.json) — use a pinned model ID, reasoning effort and price routing.
- [Text Classifier](examples/classifier.json) — use the chat model in a built-in classifier.
- [Decisions and Switch](examples/decisions.json) — send uncertain cases to manual review.
- [Vector search](examples/rag.json) — index three synthetic documents with BGE-M3, retrieve and rerank with a separate model. The in-memory store is for demonstration only.
- [Personal budget](examples/budget.json) — review remaining funds with your inference key.
- [Workspace monitoring](examples/management.json) — compare monthly usage and inspect recent failures with management credentials.
