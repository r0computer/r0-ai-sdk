// r0 as an AI SDK provider. The messages, tools and settings are translated by the AI SDK's own OpenAI-compatible
// provider; instead of going over the network, each request is handed to the r0 client in this process, which checks
// the model's enclave, encrypts to it and sends nothing when a check fails.
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { R0, R0Error } from '@r0computer/sdk';
export { R0Error };

const NAME = 'r0', BASE = 'http://r0.invalid/v1'; // never contacted: a request that got past `transport` could not leave
const meta = (x) => (x ? { [NAME]: JSON.parse(JSON.stringify({ verification: x.verification, receipt: x.receipt, receiptNote: x.receipt_note, validJson: x.valid_json })) } : undefined);

/** Answers the provider's requests with the r0 client. Errors are thrown as they are (R0Error), so the AI SDK does not
 *  repeat a request that was refused because a check failed, or pay twice for one that was answered in part. An
 *  error in the middle of a streamed answer arrives wrapped by the AI SDK: the R0Error is its `cause`. */
function transport(client) {
  return async (_url, init) => {
    const body = JSON.parse(init.body);
    if (body.model === 'auto') delete body.model;
    const res = await client.chat.completions.create(body, { signal: init.signal ?? undefined });
    if (!body.stream) return Response.json(res);
    const it = res[Symbol.asyncIterator](), enc = new TextEncoder();
    let first = await it.next(); // the checks run before the first piece: a refusal is thrown here, like for a plain answer
    return new Response(new ReadableStream({
      async pull(c) {
        try {
          const { value, done } = first ?? await it.next(); first = undefined;
          c.enqueue(enc.encode(`data: ${done ? '[DONE]' : JSON.stringify(value)}\n\n`));
          if (done) c.close();
        } catch (e) { c.error(e); }
      },
      cancel: () => it.return?.(),
    }), { headers: { 'content-type': 'text/event-stream' } });
  };
}

const metadataExtractor = {
  extractMetadata: async ({ parsedBody }) => meta(parsedBody?.r0),
  createStreamExtractor: () => { let last; return { processChunk: (c) => { if (c?.r0) last = c.r0; }, buildMetadata: () => meta(last) }; },
};

/** `options` are those of `new R0()` in @r0computer/sdk: privateKey, wallet, credits, tokens or free. */
export function createR0(options = { free: true }) {
  const client = new R0(options);
  const base = createOpenAICompatible({ name: NAME, baseURL: BASE, fetch: transport(client), includeUsage: true, supportsStructuredOutputs: true, metadataExtractor });
  const provider = (modelId = 'auto') => base.chatModel(modelId);
  return Object.assign(provider, {
    specificationVersion: base.specificationVersion,
    languageModel: provider, chatModel: provider,
    embeddingModel: (id) => none(id, 'embedding'), imageModel: (id) => none(id, 'image'),
    client,
  });
}
function none(id, kind) { throw new R0Error(`r0 has no ${kind} models for the AI SDK (asked for ${id})`, 'invalid_request_error'); }

/** The free tier: a few requests a day, for programs, not in web pages. */
export const r0 = createR0();
