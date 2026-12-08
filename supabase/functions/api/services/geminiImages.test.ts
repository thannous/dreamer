import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { GEMINI_FLASH_LITE_MODEL } from './gemini.ts';
import {
  generateImageFromPrompt,
  IMAGE_CONTENT_RULE,
  type ImageResolution,
  resolveImageModel,
  resolveImagePromptModel,
} from './geminiImages.ts';

const envReader = (values: Record<string, string | undefined>) => (name: string) => ({ HD_ILLUSTRATIONS_ENABLED: 'true', ...values })[name];

const banana3 = 'gemini-nano-banana-3';

Deno.test('disabled or missing HD flag uses Nano Banana 3 and ignores image overrides', () => {
  for (const flag of [undefined, 'false', 'TRUE', '1']) {
    for (const tier of ['free', 'plus', 'guest']) {
      const readEnv = envReader({
        HD_ILLUSTRATIONS_ENABLED: flag,
        IMAGEN_HD_MODEL: 'custom-hd',
        IMAGEN_FREE_MODEL: 'custom-standard',
      });
      assertEquals(resolveImageModel(tier, readEnv, '4K'), banana3);
      assertEquals(resolveImageModel(tier, readEnv, '1K'), banana3);
    }
  }
});

Deno.test('Nano Banana 3 is the default for standard and Plus HD illustrations', () => {
  const readEnv = envReader({});
  for (const tier of ['free', 'guest', 'premium', 'plus', undefined, 'unexpected']) {
    assertEquals(resolveImageModel(tier, readEnv), banana3);
  }
  assertEquals(resolveImageModel('plus', readEnv, '2K'), banana3);
  assertEquals(resolveImageModel('plus', readEnv, '4K'), banana3);
});

Deno.test('resolveImageModel keeps subscriber and free overrides isolated', () => {
  const readEnv = envReader({
    IMAGEN_HD_MODEL: ' custom-plus ',
    IMAGEN_MODEL: 'legacy-plus',
    IMAGEN_FREE_MODEL: ' custom-free ',
  });

  assertEquals(resolveImageModel('plus', readEnv, '2K'), 'custom-plus');
  assertEquals(resolveImageModel('plus', readEnv, '1K'), 'custom-free');
  assertEquals(resolveImageModel('free', readEnv, '4K'), 'custom-free');
  assertEquals(resolveImageModel('free', readEnv), 'custom-free');
});

Deno.test('old environment variable names cannot override standard or HD images', () => {
  const readEnv = envReader({ IMAGEN_MODEL: 'custom-standard', IMAGEN_PLUS_MODEL: 'custom-plus' });

  assertEquals(resolveImageModel('plus', readEnv, '2K'), banana3);
  assertEquals(resolveImageModel('free', readEnv), banana3);
});

Deno.test('resolveImageModel ignores blank overrides', () => {
  const readEnv = envReader({
    IMAGEN_HD_MODEL: '   ',
    IMAGEN_MODEL: '',
    IMAGEN_FREE_MODEL: '\n',
  });

  assertEquals(resolveImageModel('plus', readEnv, '2K'), banana3);
  assertEquals(resolveImageModel('free', readEnv), banana3);
});

Deno.test('resolveImageModel ignores retired preview overrides', () => {
  const readEnv = envReader({
    IMAGEN_HD_MODEL: 'gemini-3.1-flash-image-preview',
    IMAGEN_MODEL: 'gemini-3-pro-image-preview',
    IMAGEN_FREE_MODEL: 'gemini-2.5-flash-image-preview',
  });

  assertEquals(resolveImageModel('plus', readEnv, '2K'), banana3);
  assertEquals(resolveImageModel('free', readEnv), banana3);
  // The deprecated previous HD default, as copied from the old .env.example.
  assertEquals(resolveImageModel('plus', envReader({ IMAGEN_HD_MODEL: 'gemini-3.1-flash-image' }), '2K'), banana3);
});

Deno.test('resolveImagePromptModel uses the stable default when no override is configured', () => {
  assertEquals(resolveImagePromptModel(envReader({})), GEMINI_FLASH_LITE_MODEL);
});

Deno.test('resolveImagePromptModel ignores the retired preview previously used by image jobs', () => {
  assertEquals(
    resolveImagePromptModel(envReader({ GEMINI_LITE_MODEL: 'gemini-3.1-flash-lite-preview' })),
    GEMINI_FLASH_LITE_MODEL
  );
});

Deno.test('resolveImagePromptModel ignores blank overrides and preserves valid custom models', () => {
  assertEquals(
    resolveImagePromptModel(envReader({ GEMINI_LITE_MODEL: '   ' })),
    GEMINI_FLASH_LITE_MODEL
  );
  assertEquals(
    resolveImagePromptModel(envReader({ GEMINI_LITE_MODEL: ' gemini-3.5-flash ' })),
    'gemini-3.5-flash'
  );
});

Deno.test('deployed secrets pointing to earlier defaults migrate to Nano Banana 3', () => {
  const readEnv = envReader({
    IMAGEN_HD_MODEL: 'gemini-nano-banana-2.1',
    IMAGEN_FREE_MODEL: 'gemini-3.1-flash-lite-image',
  });
  assertEquals(resolveImageModel('plus', readEnv, '4K'), banana3);
  assertEquals(resolveImageModel('free', readEnv, '1K'), banana3);
  assertEquals(resolveImageModel('plus', envReader({ IMAGEN_HD_MODEL: 'gemini-3.1-flash-lite-image' }), '4K'), banana3);
});

// The provider cannot be asked from a journey which rule it received, so this
// control reads the outgoing request: a prompt written by the client or by the
// analysis must still reach the image model with the content rule.
Deno.test('standard and HD requests send the Nano Banana 3 contract to Gemini', async () => {
  const originalFetch = globalThis.fetch;
  const bodies: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    assertEquals(new URL(request.url).hostname, 'generativelanguage.googleapis.com');
    bodies.push(await request.text());
    return new Response(
      JSON.stringify({ id: 'interaction-1', status: 'completed', output_image: { data: 'aW1hZ2U=', mime_type: 'image/jpeg' } }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const sizes: ImageResolution[] = ['1K', '2K', '4K'];
    for (const imageSize of sizes) {
      const result = await generateImageFromPrompt({
        prompt: 'A lighthouse made of glass  ',
        apiKey: 'test-key',
        model: resolveImageModel('plus', envReader({}), imageSize),
        imageSize,
      });
      assertEquals(result.imageBase64, 'aW1hZ2U=');
      assertEquals(result.mimeType, 'image/jpeg');
    }

    assertEquals(bodies.length, sizes.length);
    for (const [index, raw] of bodies.entries()) {
      const body = JSON.parse(raw);
      assertEquals(body.model, banana3);
      assertEquals(body.store, false);
      assertEquals(body.response_format, { type: 'image', image_size: sizes[index], aspect_ratio: '9:16' });
      assertEquals(body.generation_config?.thinking_level, 'minimal');
      assertEquals(body.input, [{
        type: 'user_input',
        content: [{ type: 'text', text: `A lighthouse made of glass\n\n${IMAGE_CONTENT_RULE}` }],
      }]);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
