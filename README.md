# @r0computer/ai-sdk

An [AI SDK](https://ai-sdk.dev) provider for open models in verified hardware. Before a request leaves your process, it
checks the hardware report of the model's enclave and r0's public key log, and encrypts the conversation to that
enclave. If a check fails, nothing is sent. Answers come with a signed receipt.

Status: test network. Payment uses test USDC on Base Sepolia, which has no value.

## Install

```sh
npm install @r0computer/ai-sdk ai
```

Node.js 22 or newer, AI SDK 7 (`ai` 7.x). With `ai` 5 or 6 every call fails with "Unsupported model version v4": those versions take an older model interface. From version 0.1.13 npm says so at install, as `ai` 7 is a peer dependency.

## Use

Save it as `index.mjs` (or set `"type": "module"` in package.json), then `node index.mjs`:

```js
import { generateText } from 'ai';
import { createR0 } from '@r0computer/ai-sdk';

const r0 = createR0({ free: true });             // a few requests a day, no wallet
const { text, providerMetadata } = await generateText({ model: r0('auto'), prompt: 'What is a Merkle tree?' });

console.log(text);
console.log(providerMetadata.r0.verification.state, providerMetadata.r0.receipt?.receiptHash);
```

`r0('auto')` takes the cheapest model. For the ids, call `await r0.client.models.list()`. `streamText` works too; the
receipt is in the last step's `providerMetadata`.

## Paying

`createR0` takes the options of [@r0computer/sdk](https://www.npmjs.com/package/@r0computer/sdk). Give exactly one of:

- `privateKey`: a Base Sepolia **test** wallet key. It signs a USDC authorization for a pack of 100 credits when they run
  out, in your process, and nothing else.
- `wallet`: `{ address, signTypedData }`, for a wallet that signs itself.
- `credits`: credits you already have; nothing is ever bought.
- `code`: a credit code from r0 (`r0c-...`), claimed once at the first call; the credits are ordinary blind credits r0 cannot link to the code.
- `free: true`: the free tier. For programs, not in web pages.

## Receipts and errors

`providerMetadata.r0` holds `verification`, `receipt` and, if there is none, `receiptNote`. Check a receipt with
`await r0.client.receipts.verify(receipt)`. Receipts contain the conversation: keep them private.

A refused check throws an `R0Error` with `type: 'r0_verification_failed'`; nothing was sent, and the AI SDK does not
repeat it. If an answer breaks off while streaming, the `R0Error` is the `cause` of the AI SDK's error.
With `free: true`, `code` `free_credits_used_up` (status 429) means today's free credits are used up for your network
address (from @r0computer/sdk 0.3.49); they come back at 00:00 UTC, or pass `code` or `credits` instead.

## Example agent

[examples/agent.mjs](https://github.com/r0computer/r0-ai-sdk/blob/main/examples/agent.mjs) looks up a balance on Base
Sepolia with a tool, pays for its own answers and checks each receipt: `node agent.mjs --free`, `node agent.mjs r0c-...`
(a credit code) or `node agent.mjs wallet.key` (a file with a Base Sepolia test wallet key).

## Limits

- Chat models only: no embeddings or images from this provider.
- Tool calls and JSON answers are new, and not every model handles them well. `validJson` in `providerMetadata.r0` says
  whether a JSON answer parses.
- Messages with images get no receipt.
- The AI SDK can record prompts if you turn on its telemetry. r0 cannot protect what your own program sends elsewhere.
- A hardware check shows which code and chip run the model. It does not make the answer correct.

## Tests

`npm install`, then `node --test test/*.test.mjs`; with an r0 gateway: `R0_TEST_API=<address>/api` before it.

Full guide: https://docs.r0.computer/agents.html

## Licence

Apache-2.0
