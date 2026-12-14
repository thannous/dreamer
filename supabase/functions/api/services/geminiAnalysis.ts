import { GEMINI_ANALYSIS } from '../lib/models.ts';
import { ProviderCircuit, ProviderCircuitOpenError } from '../lib/providerCircuit.ts';
import { InvalidTextOutputError, TextRequestError } from '../lib/textAnalysisRefund.ts';
import { extractText, requestGeminiGenerateContent } from './gemini.ts';

const circuit = new ProviderCircuit();

function failure(error: unknown): TextRequestError {
  if (error instanceof TextRequestError) return error;
  if (error instanceof SyntaxError || error instanceof InvalidTextOutputError) {
    return new TextRequestError(502, 'ANALYSIS_INVALID_OUTPUT');
  }
  const cause = error as { status?: number; statusCode?: number; name?: string } | null;
  const status = cause?.status ?? cause?.statusCode;
  if (status === 401 || status === 403) return new TextRequestError(503, 'ANALYSIS_CONFIGURATION_ERROR');
  if (status === 429) return new TextRequestError(502, 'ANALYSIS_PROVIDER_OVERLOADED');
  // The bundled Interactions SDK minifies the timeout class name.
  if (status === 408 || status === 504 || /timeout|abort/i.test(cause?.name ?? '')
    || (!status && error instanceof Error && error.message.startsWith('Request timed out'))) {
    return new TextRequestError(504);
  }
  return new TextRequestError(502);
}

/** One interaction per attempt. Only the worker or the keyed HTTP caller can retry it. */
export async function runHydrogenAnalysis<T>(options: {
  apiKey: string;
  route: string;
  prompt: string;
  systemInstruction: string;
  schema: unknown;
  timeoutMs?: number;
  parse: (text: string) => T;
}): Promise<T> {
  const { model, thinkingLevel, maxOutputTokens } = GEMINI_ANALYSIS;
  const timeoutMs = options.timeoutMs ?? GEMINI_ANALYSIS.timeoutMs;
  try {
    const raw = await circuit.run(async () => {
      const result = await requestGeminiGenerateContent({
        apiKey: options.apiKey, model, contents: options.prompt, systemInstruction: options.systemInstruction,
        config: { responseJsonSchema: options.schema, thinkingLevel, maxOutputTokens },
        maxRetries: 0, timeoutMs,
      });
      if (result?.status === 'failed') {
        const reason = String(result.error?.code ?? '');
        if (/safety|blocked|prohibited|refus/i.test(reason)) throw new TextRequestError(502, 'ANALYSIS_PROVIDER_REFUSED');
        throw new TextRequestError(502);
      }
      return result;
    }, (error) => ['ANALYSIS_PROVIDER_UNAVAILABLE', 'ANALYSIS_PROVIDER_OVERLOADED', 'ANALYSIS_TIMEOUT']
      .includes(failure(error).code), timeoutMs);

    // Usage only. Never log the prompt, response, credentials or provider error body.
    const usage = raw?.usage;
    console.log('[ai-spend] text', {
      route: options.route, provider: 'google', model, effort: thinkingLevel,
      inputTokens: usage?.total_input_tokens ?? null,
      outputTokens: usage ? (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0) : null,
      cacheReadTokens: usage?.total_cached_tokens ?? null,
    });
    if (raw?.status !== 'completed') throw new InvalidTextOutputError();
    return options.parse(extractText(raw));
  } catch (error) {
    if (error instanceof ProviderCircuitOpenError) throw error;
    throw failure(error);
  }
}
