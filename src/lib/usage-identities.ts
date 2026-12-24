/**
 * Which Artificial Analysis model is which OpenRouter model. Reviewed by hand and matched exactly: a name
 * that is not here has no usage on Market. Levels share one entry, because OpenRouter counts a model's
 * tokens at every level together.
 *
 * Left out on purpose: Kimi K3.2 Flash, Muse Wonder Full, North Mini Code and Nex N3-Flash-Preview, which
 * OpenRouter does not list under those names.
 */
export const OPENROUTER_IDS: Readonly<Record<string, string>> = {
  'Amazon Ergo': 'amazon/ergo-1.0',
  'Beam 1.0': 'reflection/beam-1.0-501b-a23b',
  'Claude Fable 5.2': 'anthropic/claude-fable-5.2',
  'Claude Haiku 5.5': 'anthropic/claude-haiku-5.5',
  'Claude Opus 5.5': 'anthropic/claude-opus-5.5',
  'Claude Opus 5.6': 'anthropic/claude-opus-5.6',
  'Claude Sonnet 5.5': 'anthropic/claude-sonnet-5.5',
  'Claude Sonnet 5.6': 'anthropic/claude-sonnet-5.6',
  'Command A+': 'cohere/command-a-plus',
  'DeepSeek V4.1 Flash 1017': 'deepseek/deepseek-v4.1-flash-1017',
  'DeepSeek V4.1 Flash 1214': 'deepseek/deepseek-v4.1-flash-1214',
  'ERNIE 5.5 Flash Preview': 'baidu/ernie-5.5-flash-preview',
  'Gemini 4 Carbon': 'google/gemini-4-carbon',
  'Gemini 4 Hydrogen': 'google/gemini-4-hydrogen',
  'Gemini 4 Neon': 'google/gemini-4-neon',
  'Gemini Helium': 'google/gemini-helium',
  'GLM-5.3-Flash': 'z-ai/glm-5.3-flash',
  'GLM-5.4': 'z-ai/glm-5.4',
  'GPT-6 Luna': 'openai/gpt-6-luna',
  'GPT-6.1 Terra': 'openai/gpt-6.1-terra',
  'GPT-6.2 Sol': 'openai/gpt-6.2-sol',
  'GPT-6.3 Astra': 'openai/gpt-6.3-astra',
  'Grok 4.7': 'x-ai/grok-4.7',
  'Inkling 2 Mini': 'thinkingmachines/inkling-2-mini',
  'Inkling 2 Small': 'thinkingmachines/inkling-2-small',
  'Kimi K3.1 Pro': 'moonshotai/kimi-k3.1-pro',
  'Ling 3.2 Flash': 'inclusionai/ling-3.2-flash',
  'MiMo-V2.6-Pro': 'xiaomi/mimo-v2.6-pro',
  'MiniMax-M4': 'minimax/minimax-m4',
  'Mistral 5 Flash': 'mistralai/mistral-5-flash',
  'Mistral 5 Nano': 'mistralai/mistral-5-nano',
  'Mistral Large 4': 'mistralai/mistral-large-4-0',
  'Muse Ember 1.1': 'meta/muse-ember-1.1',
  'Muse Glimmer 1.5': 'meta/muse-glimmer-1.5',
  'Muse Spark 1.3': 'meta/muse-spark-1.3',
  'Muse Wonder': 'meta/muse-wonder',
  'Nemotron 3.5 Super VL': 'nvidia/nemotron-3.5-super-vl',
  'Qwen4 35B A3B': 'qwen/qwen4-35b-a3b',
  'Qwen4 Max': 'qwen/qwen4-max',
  'Solar Mini 4.5': 'upstage/solar-mini-4-5',
  'Step 5': 'stepfun/step-5',
  'SubQ Savant 1.5': 'subquadratic/subq-savant-1.5',
  'Tencent Hy4': 'tencent/hy4',
  'Tencent Hy4 Flash': 'tencent/hy4-flash',
};
