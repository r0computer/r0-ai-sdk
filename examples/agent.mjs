// A small agent on Base Sepolia: it pays for its own answers with test USDC and may look up a wallet's test ETH.
//   npm install @r0computer/ai-sdk ai zod
//   node agent.mjs --free                 (free tier, no wallet)
//   node agent.mjs r0c-...                (a credit code from r0)
//   node agent.mjs wallet.key             (a file with the key of a Base Sepolia test wallet that holds test USDC)
import fs from 'node:fs';
import { generateText, isStepCount, tool } from 'ai';
import { createR0 } from '@r0computer/ai-sdk';
import { z } from 'zod';

const [how = '--free', question = 'How much test ETH does 0x4200000000000000000000000000000000000006 hold on Base Sepolia? One sentence.'] = process.argv.slice(2);
const r0 = createR0({ ...(how === '--free' ? { free: true } : how.startsWith('r0c-') ? { code: how } : { privateKey: fs.readFileSync(how, 'utf8').trim() }), ...(process.env.R0_API ? { api: process.env.R0_API } : {}) });

const balance = tool({
  description: 'Test ETH held by an address on Base Sepolia',
  inputSchema: z.object({ address: z.string().regex(/^0x[0-9a-fA-F]{40}$/) }),
  execute: async ({ address }) => {
    const r = await fetch(process.env.R0_RPC ?? 'https://sepolia.base.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [address, 'latest'] }) });
    const { result } = await r.json();
    return { eth: Number(BigInt(result)) / 1e18 };
  },
});

const { text, steps } = await generateText({ model: r0(process.env.R0_MODEL), prompt: question, tools: { balance }, stopWhen: isStepCount(4) });
console.log(text);
// Every model call has its own receipt.
for (const { providerMetadata } of steps) {
  const { verification, receipt, receiptNote } = providerMetadata.r0;
  const check = receipt && await r0.client.receipts.verify(receipt);
  console.log(`enclave: ${verification.state}; receipt: ${receipt?.receiptHash ?? receiptNote ?? 'none'}${check ? (check.ok ? ' (checks out)' : ' (does NOT check out)') : ''}`);
}
