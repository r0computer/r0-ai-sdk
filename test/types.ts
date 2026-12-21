import { generateText } from 'ai';
import { createR0, r0, type R0Metadata } from '@r0computer/ai-sdk';
const mine = createR0({ privateKey: '0x' });
export async function f() {
  const a = await generateText({ model: mine('m'), prompt: 'x' }); await generateText({ model: r0(), prompt: 'x' });
  const m = a.providerMetadata?.r0 as unknown as R0Metadata;
  return m.receipt && (await mine.client.receipts.verify(m.receipt)).ok;
}
// @ts-expect-error a wrong option is refused
createR0({ fre: true });
