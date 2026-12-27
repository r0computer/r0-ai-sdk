// With the real AI SDK and the real r0 client, against an r0 gateway in demo mode (a simulated enclave):
//   R0_TEST_API=<address>/api node --test test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateText, streamText, tool, isStepCount } from 'ai';
import { z } from 'zod';
import { createR0, r0, R0Error } from '../src/index.mjs';

// R0_TEST_CODE (optional): a credit code with a few uses (tools/make-code.sh 20 --uses 3 on the r0 server; one use per client the tests make) pays the live
// calls, so a run against r0 itself does not use up that address's free credits.
const api = process.env.R0_TEST_API, live = { skip: !api, timeout: 40_000 };
const pay = process.env.R0_TEST_CODE ? { code: process.env.R0_TEST_CODE, creditsFile: false } : { free: true };
const chunk = (delta, finish = null, r0) => ({ id: '1', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta, finish_reason: finish }], ...(r0 ? { r0 } : {}) });
/** A provider whose r0 client is replaced by `create`. */
function stub(create) {
  const p = createR0({ free: true }), seen = [];
  p.client.chat.completions.create = async (b, o) => { seen.push(b); return create(b, o, seen.length); };
  return { p, seen };
}

test('an answer with its receipt, checked afterwards', live, async () => {
  const p = createR0({ ...pay, api });
  const { text, providerMetadata, usage } = await generateText({ model: p('auto'), instructions: 'Be brief.', prompt: 'Say hello' });
  assert.ok(text.length > 5); assert.ok(usage.outputTokens > 0);
  assert.equal(providerMetadata.r0.verification.state, 'demo');
  const c = await p.client.receipts.verify(providerMetadata.r0.receipt);
  assert.equal(c.ok, true); assert.deepEqual(c.checks.filter((x) => x.status === 'fail'), []);
});
test('a streamed answer: the same receipt at the end', live, async () => {
  const s = streamText({ model: createR0({ ...pay, api })(), prompt: 'Say hello' });
  let text = '', n = 0; for await (const t of s.textStream) { text += t; n++; }
  assert.ok(n > 2); assert.equal((await s.finalStep).providerMetadata.r0.receipt.content.answer, text);
});
test('a failed check is thrown once, is not repeated, and keeps its type', async () => {
  const { p, seen } = stub(async () => { throw new R0Error('not sent: failed checks: Chip signature', 'r0_verification_failed', 503); });
  await assert.rejects(generateText({ model: p('m'), prompt: 'x' }), (e) => e instanceof R0Error && e.type === 'r0_verification_failed');
  assert.equal(seen.length, 1);
  const str = stub(async () => (async function* () { throw new R0Error('not sent: failed checks: Chip signature', 'r0_verification_failed'); })()), errs = [];
  const s = streamText({ model: str.p('m'), prompt: 'x', onError: ({ error }) => errs.push(error) }); try { for await (const _ of s.textStream); } catch (e) { errs.push(e); }
  assert.ok(errs[0] instanceof R0Error); assert.equal(errs[0].type, 'r0_verification_failed'); assert.equal(str.seen.length, 1);
});
test('tools: the call reaches the program, its result goes back to the model', async () => {
  const { p, seen } = stub(async (b, _o, n) => ({ id: '1', object: 'chat.completion', created: 1, model: 'm', r0: { verification: { state: 'verified', provider: 'p' } },
    choices: [n === 1 ? { index: 0, message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'add', arguments: '{"a":2,"b":3}' } }] }, finish_reason: 'tool_calls' } : { index: 0, message: { role: 'assistant', content: 'Five.' }, finish_reason: 'stop' }] }));
  const { text } = await generateText({ model: p('m'), prompt: '2+3?', stopWhen: isStepCount(3), tools: { add: tool({ description: 'adds', inputSchema: z.object({ a: z.number(), b: z.number() }), execute: async ({ a, b }) => a + b }) } });
  assert.equal(text, 'Five.'); assert.equal(seen[0].tools[0].function.name, 'add');
  assert.deepEqual(seen[1].messages.map((m) => m.role), ['user', 'assistant', 'tool']); assert.equal(seen[1].messages[2].content, '5');
});
test('a stream that breaks is an error, and leaving it stops the request', async () => {
  const errs = [];
  const broken = stub(async () => (async function* () { yield chunk({ content: 'a' }); throw new R0Error('the answer ended early', 'r0_error'); })()).p;
  const s = streamText({ model: broken('m'), prompt: 'x', onError: ({ error }) => errs.push(error) });
  try { for await (const _ of s.textStream); } catch (e) { errs.push(e); }
  assert.ok(errs[0].cause instanceof R0Error); assert.match(errs[0].cause.message, /ended early/); assert.equal(errs[0].isRetryable, false);
  let stopped = false;
  const long = stub(async (_b, o) => (async function* () { try { for (;;) { if (o.signal?.aborted) throw o.signal.reason; yield chunk({ content: 'a' }); await new Promise((r) => setTimeout(r, 5)); } } finally { stopped = true; } })()).p;
  const ac = new AbortController(), t = streamText({ model: long('m'), prompt: 'x', abortSignal: ac.signal, onError: () => {} });
  setTimeout(() => ac.abort(), 60); try { for await (const _ of t.textStream); } catch { /* aborted */ }
  await new Promise((r) => setTimeout(r, 50)); assert.equal(stopped, true);
});
test('auto leaves the choice to r0; other kinds of models are refused; options are checked', async () => {
  const { p, seen } = stub(async () => ({ id: '1', created: 1, model: 'm', choices: [{ index: 0, message: { role: 'assistant', content: 'a' }, finish_reason: 'stop' }], r0: { verification: { state: 'verified', provider: 'p' } } }));
  await generateText({ model: p(), prompt: 'x' }); await generateText({ model: p.languageModel('a/b'), prompt: 'x' });
  assert.deepEqual(seen.map((b) => b.model), [undefined, 'a/b']);
  assert.throws(() => p.embeddingModel('e'), R0Error); assert.throws(() => createR0({}), /exactly one/); assert.equal(typeof r0, 'function');
});

// NIGHT-4j: ai 5 and 6 take an older model interface and fail every call with "Unsupported model version v4"; npm must
// say so at install, so `ai` 7 is a peer dependency, and the README says it in words.
test('ai 7 is a peer dependency, and the README names the error of older versions', async () => {
  const fs = await import('node:fs');
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.peerDependencies?.ai, '^7.0.0');
  assert.match(pkg.devDependencies.ai, /^7\./);
  assert.match(fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /Unsupported model version v4/);
});
