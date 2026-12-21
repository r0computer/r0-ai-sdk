import type { LanguageModelV4, ProviderV4 } from '@ai-sdk/provider';
import type { R0, R0Options, Receipt, Verification } from '@r0computer/sdk';
export { R0Error } from '@r0computer/sdk';
export type { R0Options, Receipt } from '@r0computer/sdk';
/** `providerMetadata.r0` of an answer. */
export interface R0Metadata { verification: { state: Verification['state']; provider: string; measurement?: string }; /** Holds the conversation: keep it private. */ receipt?: Receipt; receiptNote?: string; validJson?: boolean }
export interface R0Provider extends ProviderV4 {
  /** A model id from `client.models.list()`, or 'auto' (the default) for the cheapest one. */
  (modelId?: string): LanguageModelV4;
  languageModel(modelId?: string): LanguageModelV4;
  chatModel(modelId?: string): LanguageModelV4;
  /** The r0 client behind it: `models.list()`, `models.verify(id)`, `receipts.verify(receipt)`. */
  readonly client: R0;
}
/** Give exactly one way to pay: privateKey (a Base Sepolia test wallet), wallet, credits, tokens or free: true. Default: free. */
export declare function createR0(options?: R0Options): R0Provider;
/** The free tier: a few requests a day, for programs, not in web pages. */
export declare const r0: R0Provider;
