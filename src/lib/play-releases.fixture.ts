/**
 * The "Guess the month" pool as built on 2026-12-10 from Artificial Analysis records, kept so the
 * scoring can be checked against the real spread of dates. One release a line: name|lab|date.
 */
export const REAL_RELEASES = `GPT-3.5 Turbo|OpenAI|2022-11-30
Llama 65B|Meta|2023-02-24
Claude Instant|Anthropic|2023-03-14
GPT-4|OpenAI|2023-03-14
PALM-2|Google|2023-05-10
Claude 2.0|Anthropic|2023-07-11
Llama 2|Meta|2023-07-18
Qwen 14B|Alibaba|2023-09-25
Mistral 7B|Mistral|2023-09-27
GPT-4 Turbo|OpenAI|2023-11-06
Claude 2.1|Anthropic|2023-11-21
DeepSeek LLM 67B|DeepSeek|2023-11-29
Qwen 72B|Alibaba|2023-11-30
Gemini 1.0 Pro|Google|2023-12-06
Gemini 1.0 Ultra|Google|2023-12-06
Mistral Medium|Mistral|2023-12-11
Mixtral 8x7B|Mistral|2023-12-11
Mistral Large|Mistral|2024-02-26
Mistral Small|Mistral|2024-02-26
Claude 3 Haiku|Anthropic|2024-03-04
Claude 3 Opus|Anthropic|2024-03-04
Claude 3 Sonnet|Anthropic|2024-03-04
Command-R|Cohere|2024-03-12
Grok-1|SpaceXAI|2024-03-17
Command-R+|Cohere|2024-04-04
Mixtral 8x22B|Mistral|2024-04-17
Llama 3|Meta|2024-04-18
Phi-3 Mini 3.8B|Microsoft|2024-04-23
Qwen1.5 110B|Alibaba|2024-04-25
DeepSeek-V2|DeepSeek|2024-05-06
GPT-4o|OpenAI|2024-05-13
Gemini 1.5 Flash|Google|2024-05-14
Gemini 1.5 Pro|Google|2024-05-15
Codestral|Mistral|2024-05-29
Qwen2 72B|Alibaba|2024-06-07
DeepSeek-Coder-V2|DeepSeek|2024-06-17
DeepSeek Coder V2 Lite|DeepSeek|2024-06-17
Claude 3.5 Sonnet|Anthropic|2024-06-21
Gemma 2|Google|2024-06-27
Codestral-Mamba|Mistral|2024-07-16
Mistral NeMo|Mistral|2024-07-18
GPT-4o mini|OpenAI|2024-07-18
Llama 3.1|Meta|2024-07-23
Mistral Large 2|Mistral|2024-07-24
Grok Beta|SpaceXAI|2024-08-13
DeepSeek-V2.5|DeepSeek|2024-09-06
Pixtral 12B|Mistral|2024-09-11
o1|OpenAI|2024-09-12
o1-mini|OpenAI|2024-09-12
Qwen2.5|Alibaba|2024-09-19
Qwen2.5 Coder|Alibaba|2024-09-19
Llama 3.2|Meta|2024-09-25
Llama 3.1 Nemotron 70B|NVIDIA|2024-10-15
Ministral 3B|Mistral|2024-10-16
Ministral 8B|Mistral|2024-10-16
Claude 3.5 Haiku|Anthropic|2024-10-22
Aya Expanse 32B|Cohere|2024-10-24
Aya Expanse 8B|Cohere|2024-10-24
Qwen2.5 Turbo|Alibaba|2024-11-18
Pixtral Large|Mistral|2024-11-18
QwQ 32B|Alibaba|2024-11-27
Nova Lite|Amazon|2024-12-03
Nova Micro|Amazon|2024-12-03
Nova Pro|Amazon|2024-12-03
Llama 3.3 70B|Meta|2024-12-06
Gemini 2.0 Flash|Google|2024-12-11
Phi-4|Microsoft|2024-12-12
Grok 2|SpaceXAI|2024-12-12
DeepSeek V3|DeepSeek|2024-12-26
MiniMax-Text-01|MiniMax|2025-01-14
DeepSeek R1|DeepSeek|2025-01-20
Qwen2.5 Max|Alibaba|2025-01-28
Mistral Small 3|Mistral|2025-01-30
o3-mini|OpenAI|2025-01-31
Gemini 2.0 Flash-Lite|Google|2025-02-05
Gemini 2.0 Pro|Google|2025-02-05
Mistral Saba|Mistral|2025-02-17
Grok 3|SpaceXAI|2025-02-19
Grok 3 mini|SpaceXAI|2025-02-19
Claude 3.7 Sonnet|Anthropic|2025-02-24
Phi-4 Mini|Microsoft|2025-02-26
Phi-4 Multimodal|Microsoft|2025-02-26
GPT-4.5|OpenAI|2025-02-27
Gemma 3|Google|2025-03-12
Command A|Cohere|2025-03-13
Mistral Small 3.1|Mistral|2025-03-17
Llama 3.3 Nemotron Super 49B v1|NVIDIA|2025-03-18
o1-pro|OpenAI|2025-03-19
Gemini 2.5 Pro|Google|2025-03-25
Llama 4 Maverick|Meta|2025-04-05
Llama 4 Scout|Meta|2025-04-05
Llama 3.1 Nemotron Ultra 253B v1|NVIDIA|2025-04-07
GPT-4.1|OpenAI|2025-04-14
GPT-4.1 mini|OpenAI|2025-04-14
GPT-4.1 nano|OpenAI|2025-04-14
o3|OpenAI|2025-04-16
o4-mini|OpenAI|2025-04-16
Gemini 2.5 Flash|Google|2025-04-17
Qwen3|Alibaba|2025-04-28
Nova Premier|Amazon|2025-04-30
Mistral Medium 3|Mistral|2025-05-07
Gemma 3n|Google|2025-05-20
Llama 3.1 Nemotron Nano 4B v1.1|NVIDIA|2025-05-20
Devstral Small|Mistral|2025-05-21
Claude 4 Opus|Anthropic|2025-05-22
Claude 4 Sonnet|Anthropic|2025-05-22
Magistral Medium 1|Mistral|2025-06-10
Magistral Small 1|Mistral|2025-06-10
o3-pro|OpenAI|2025-06-10
Gemini 2.5 Flash-Lite|Google|2025-06-17
MiniMax M1|MiniMax|2025-06-17
Mistral Small 3.2|Mistral|2025-06-20
Devstral Medium|Mistral|2025-07-10
Grok 4|SpaceXAI|2025-07-10
Kimi K2|Kimi|2025-07-11
Qwen3 Coder|Alibaba|2025-07-22
Llama Nemotron Super 49B v1.5|NVIDIA|2025-07-25
GLM-4.5|Z AI|2025-07-28
GLM-4.5-Air|Z AI|2025-07-28
Claude 4.1 Opus|Anthropic|2025-08-05
gpt-oss-120b|OpenAI|2025-08-05
gpt-oss-20b|OpenAI|2025-08-05
GPT-5|OpenAI|2025-08-07
GPT-5 mini|OpenAI|2025-08-07
GPT-5 nano|OpenAI|2025-08-07
GLM-4.5V|Z AI|2025-08-11
Mistral Medium 3.1|Mistral|2025-08-12
NVIDIA Nemotron Nano 9B V2|NVIDIA|2025-08-18
DeepSeek V3.1|DeepSeek|2025-08-21
Grok Code Fast 1|SpaceXAI|2025-08-28
Qwen3 Max|Alibaba|2025-09-05
Qwen3 Next 80B A3B|Alibaba|2025-09-11
Magistral Small 1.2|Mistral|2025-09-17
Magistral Medium 1.2|Mistral|2025-09-18
Grok 4 Fast|SpaceXAI|2025-09-19
Qwen3 Omni 30B A3B|Alibaba|2025-09-22
DeepSeek V3.1 Terminus|DeepSeek|2025-09-22
Qwen3 VL|Alibaba|2025-09-23
GPT-5 Codex|OpenAI|2025-09-23
Claude 4.5 Sonnet|Anthropic|2025-09-29
DeepSeek V3.2 Exp|DeepSeek|2025-09-29
GLM-4.6|Z AI|2025-09-30
Claude 4.5 Haiku|Anthropic|2025-10-15
MiniMax-M2|MiniMax|2025-10-26
NVIDIA Nemotron Nano 12B v2 VL|NVIDIA|2025-10-28
Nova 2.0 Lite|Amazon|2025-10-29
Kimi Linear 48B A3B|Kimi|2025-10-30
Qwen3 Max Thinking|Alibaba|2025-11-03
Kimi K2 Thinking|Kimi|2025-11-06
GPT-5.1|OpenAI|2025-11-13
GPT-5.1 Codex|OpenAI|2025-11-13
GPT-5.1 Codex mini|OpenAI|2025-11-13
Gemini 3 Pro|Google|2025-11-18
Grok 4.1 Fast|SpaceXAI|2025-11-19
Claude Opus 4.5|Anthropic|2025-11-24
Nova 2.0 Omni|Amazon|2025-11-26
Nova 2.0 Pro|Amazon|2025-11-27
DeepSeek V3.2|DeepSeek|2025-12-01
DeepSeek V3.2 Speciale|DeepSeek|2025-12-01
Ministral 3|Mistral|2025-12-02
Mistral Large 3|Mistral|2025-12-02
GLM-4.6V|Z AI|2025-12-08
Devstral 2|Mistral|2025-12-09
Devstral Small 2|Mistral|2025-12-09
GPT-5.2|OpenAI|2025-12-11
GPT-5.2 Codex|OpenAI|2025-12-11
NVIDIA Nemotron 3 Nano|NVIDIA|2025-12-15
Gemini 3 Flash|Google|2025-12-17
GLM-4.7|Z AI|2025-12-22
MiniMax-M2.1|MiniMax|2025-12-23
GLM-4.7-Flash|Z AI|2026-01-19
Kimi K2.5|Kimi|2026-01-27
Qwen3 Coder Next|Alibaba|2026-02-03
Claude Opus 4.6|Anthropic|2026-02-05
Gemini 3 Deep Think|Google|2026-02-05
GPT-5.3 Codex|OpenAI|2026-02-05
GLM-5|Z AI|2026-02-11
MiniMax-M2.5|MiniMax|2026-02-12
Qwen3.5|Alibaba|2026-02-16
Claude Sonnet 4.6|Anthropic|2026-02-17
Tiny Aya Global|Cohere|2026-02-17
Gemini 3.1 Pro|Google|2026-02-19
Gemini 3.1 Flash-Lite|Google|2026-03-03
GPT-5.4|OpenAI|2026-03-05
GPT-5.4 Pro|OpenAI|2026-03-05
Grok 4.20|SpaceXAI|2026-03-10
Nemotron 3 Super 120B A12B|NVIDIA|2026-03-11
GLM-5-Turbo|Z AI|2026-03-15
Mistral Small 4|Mistral|2026-03-16
GPT-5.4 mini|OpenAI|2026-03-17
GPT-5.4 nano|OpenAI|2026-03-17
MiniMax-M2.7|MiniMax|2026-03-18
Nemotron Cascade 2 30B A3B|NVIDIA|2026-03-19
Qwen3.5 Omni Flash|Alibaba|2026-03-30
Qwen3.5 Omni Plus|Alibaba|2026-03-30
GLM 5V Turbo|Z AI|2026-04-01
Qwen3.6 Plus|Alibaba|2026-04-02
Gemma 4|Google|2026-04-02
Grok 4.20 v2|SpaceXAI|2026-04-07
GLM-5.1|Z AI|2026-04-07
Muse Spark|Meta|2026-04-08
Qwen3.6|Alibaba|2026-04-16
Claude Opus 4.7|Anthropic|2026-04-16
Qwen3.6 Max|Alibaba|2026-04-20
Kimi K2.6|Kimi|2026-04-20
GPT-5.5|OpenAI|2026-04-23
GPT-5.5 Pro|OpenAI|2026-04-23
DeepSeek V4 Flash|DeepSeek|2026-04-24
DeepSeek V4 Pro|DeepSeek|2026-04-24
Mistral Medium 3.5|Mistral|2026-04-29
Nemotron 3 Nano Omni 30B A3B|NVIDIA|2026-04-29
Grok 4.3|SpaceXAI|2026-04-30
GPT-5.5 Instant|OpenAI|2026-05-05
Qwen3.7 Max|Alibaba|2026-05-19
Gemini 3.5 Flash|Google|2026-05-19
Command A+|Cohere|2026-05-20
Claude Opus 4.8|Anthropic|2026-05-28
Qwen3.7 Plus|Alibaba|2026-06-01
MiniMax-M3|MiniMax|2026-06-01
Nemotron 3 Ultra 550B A55B|NVIDIA|2026-06-04
Claude Fable 5|Anthropic|2026-06-09
North Mini Code|Cohere|2026-06-09
DiffusionGemma 26B A4B|Google|2026-06-10
Kimi K2.7 Code|Kimi|2026-06-12
Grok Build 0.1|SpaceXAI|2026-06-16
GLM-5.2|Z AI|2026-06-16
Claude Sonnet 5|Anthropic|2026-06-30
Grok 4.5|SpaceXAI|2026-07-08
Muse Spark 1.1|Meta|2026-07-09
GPT-5.6 Luna|OpenAI|2026-07-09
GPT-5.6 Sol|OpenAI|2026-07-09
GPT-5.6 Terra|OpenAI|2026-07-09
Kimi K3|Kimi|2026-07-16
Gemini 3.5 Flash-Lite|Google|2026-07-21
Gemini 3.6 Flash|Google|2026-07-21
Claude Opus 5|Anthropic|2026-07-24
Qwen3.8 Max|Alibaba|2026-08-03
Muse Spark 1.2|Meta|2026-08-05
Muse Glimmer|Meta|2026-08-10
Nemotron 3.5 Lightning|NVIDIA|2026-08-11
Qwen3.8|Alibaba|2026-08-12
Grok 4.6|SpaceXAI|2026-08-12
Gemini 3.7 Flash|Google|2026-08-13
GLM-5.3|Z AI|2026-08-18
DeepSeek V4 Flash Vision|DeepSeek|2026-08-21
Qwen3.8-Flash-Next|Alibaba|2026-08-26
GLM-5.3-Flash|Z AI|2026-08-26
Claude Fable 5.1|Anthropic|2026-09-01
Gemini 3.8 Flash|Google|2026-09-02
Muse Spark 1.3|Meta|2026-09-02
GPT-6 Astra|OpenAI|2026-09-03
DeepSeek V4.1 Flash|DeepSeek|2026-09-10
Grok 4.7|SpaceXAI|2026-09-21
Claude Opus 5.5|Anthropic|2026-09-22
GPT-6 Luna|OpenAI|2026-09-22
GPT-6 Sol|OpenAI|2026-09-22
Claude Sonnet 5.5|Anthropic|2026-09-28
GPT-6.1 Sol|OpenAI|2026-09-29
Gemini 4 Argon|Google|2026-09-30
Mistral Large 4|Mistral|2026-10-06
Claude Haiku 5.5|Anthropic|2026-10-07
Muse Wonder|Meta|2026-10-12
Muse Wonder Full|Meta|2026-10-12
Muse Spark Open|Meta|2026-10-15
Nemotron 3.5 Bolt 74B-A9B|NVIDIA|2026-10-15
Nemotron 3.5 Super VL|NVIDIA|2026-10-15
MiniMax-M3.1-Flash|MiniMax|2026-10-19
Kimi K3.1 Pro|Kimi|2026-10-23
GPT-6.1 Terra|OpenAI|2026-10-26
Gemini 4 Carbon|Google|2026-10-28
Claude Fable 5.2|Anthropic|2026-11-09
Muse Ember|Meta|2026-11-09
Gemini 4 Hydrogen|Google|2026-11-12
Qwen4 Max|Alibaba|2026-11-16
MAI Code 2|Microsoft|2026-11-17
Astra for Law 6.2|OpenAI|2026-11-17
GPT-6.2 Astra|OpenAI|2026-11-17
GPT-6.2 Sol|OpenAI|2026-11-17
Gemini 4 Neon|Google|2026-11-18
MAI Code 2.1|Microsoft|2026-11-30
Amazon Ergo|Amazon|2026-12-01
GLM-5.4|Z AI|2026-12-02
MiniMax-M4|MiniMax|2026-12-03
Qwen4 35B A3B|Alibaba|2026-12-04
Muse Ember 1.1|Meta|2026-12-08`;
