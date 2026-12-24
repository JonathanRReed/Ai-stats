/**
 * The dated release pool as built on 2026-12-23 from Artificial Analysis records, with the prices the
 * cards print, so Line up can be simulated against real dates. One release a line, as packReleases
 * writes it without the page path: name|lab|date|index|price|speed.
 */
export const LINEUP_RELEASES = `Llama 65B|Meta|2023-02-24|||
GPT-3.5 Turbo|OpenAI|2023-03-01|||
Claude Instant|Anthropic|2023-03-14|||
GPT-4|OpenAI|2023-03-14|||
PALM-2|Google|2023-05-10|||
Claude 2.0|Anthropic|2023-07-11|||
Llama 2|Meta|2023-07-18|||
Qwen 14B|Alibaba|2023-09-25|||
Mistral 7B|Mistral|2023-09-27||0.1625|102
GPT-4 Turbo|OpenAI|2023-11-06||15|105
Claude 2.1|Anthropic|2023-11-21|||
DeepSeek LLM 67B|DeepSeek|2023-11-29|||
Qwen 72B|Alibaba|2023-11-30|||
Gemini 1.0 Pro|Google|2023-12-06|||
Gemini 1.0 Ultra|Google|2023-12-06|||
Mistral Medium|Mistral|2023-12-11|||
Mixtral 8x7B|Mistral|2023-12-11||0.5125|71
Mistral Large|Mistral|2024-02-26||6|
Mistral Small|Mistral|2024-02-26|||
Claude 3 Haiku|Anthropic|2024-03-04||0.5|
Claude 3 Opus|Anthropic|2024-03-04||30|
Claude 3 Sonnet|Anthropic|2024-03-04|||
Command-R|Cohere|2024-03-12|||
Grok-1|SpaceXAI|2024-03-17|||
Command-R+|Cohere|2024-04-04|||
Mixtral 8x22B|Mistral|2024-04-17|||
Llama 3|Meta|2024-04-18||1.175|46
Phi-3 Mini 3.8B|Microsoft|2024-04-23|||
Qwen1.5 110B|Alibaba|2024-04-25|||
DeepSeek-V2|DeepSeek|2024-05-06|||
GPT-4o|OpenAI|2024-05-13||7.5|92
Gemini 1.5 Flash|Google|2024-05-14|||
Phi-3 Medium 14B|Microsoft|2024-05-21||0.297|
Codestral|Mistral|2024-05-29|||
Qwen2 72B|Alibaba|2024-06-07|||
DeepSeek-Coder-V2|DeepSeek|2024-06-17|||
DeepSeek Coder V2 Lite|DeepSeek|2024-06-17|||
Claude 3.5 Sonnet|Anthropic|2024-06-21||6|
Gemma 2|Google|2024-06-27||0.045|
Codestral-Mamba|Mistral|2024-07-16|||
Mistral NeMo|Mistral|2024-07-18||0.15|190
GPT-4o mini|OpenAI|2024-07-18||0.2625|65
Llama 3.1|Meta|2024-07-23||0.81|
Mistral Large 2|Mistral|2024-07-24||3|
DeepSeek-V2.5|DeepSeek|2024-09-06|||
Pixtral 12B|Mistral|2024-09-11||0.15|137
o1-mini|OpenAI|2024-09-12|||
Qwen2.5|Alibaba|2024-09-19||0.475|34
Qwen2.5 Coder|Alibaba|2024-09-19|||
Llama 3.2|Meta|2024-09-25|||
Llama 3.1 Nemotron 70B|NVIDIA|2024-10-15|||
Ministral 3B|Mistral|2024-10-16||0.04|273
Ministral 8B|Mistral|2024-10-16||0.1|196
Claude 3.5 Haiku|Anthropic|2024-10-22|||
Aya Expanse 32B|Cohere|2024-10-24||0.75|42
Aya Expanse 8B|Cohere|2024-10-24||0.75|80
Qwen2.5 Turbo|Alibaba|2024-11-18|||
Pixtral Large|Mistral|2024-11-18|||
Nova Lite|Amazon|2024-12-03||0.105|142
Nova Micro|Amazon|2024-12-03||0.06125|226
Nova Pro|Amazon|2024-12-03||1.4|101
Llama 3.3 70B|Meta|2024-12-06||0.71|74
Phi-4|Microsoft|2024-12-12||0.2225|39
DeepSeek V3|DeepSeek|2024-12-26||0.36|28
MiniMax-Text-01|MiniMax|2025-01-14||0.425|29
DeepSeek R1|DeepSeek|2025-01-20||2.5|140
Qwen2.5 Max|Alibaba|2025-01-28|||
Mistral Small 3|Mistral|2025-01-30||0.0575|79
o3-mini|OpenAI|2025-01-31|||
Gemini 2.0 Flash-Lite|Google|2025-02-05|||
Gemini 2.0 Pro|Google|2025-02-05|||
Mistral Saba|Mistral|2025-02-17|||
Grok 3|SpaceXAI|2025-02-19||6|
Grok 3 mini|SpaceXAI|2025-02-19||0.35|111
Claude 3.7 Sonnet|Anthropic|2025-02-24||6|
Phi-4 Mini|Microsoft|2025-02-26||0.13125|22
Phi-4 Multimodal|Microsoft|2025-02-26||0.14|20
GPT-4.5 Preview|OpenAI|2025-02-27|||
Gemma 3|Google|2025-03-12|||83
Command A|Cohere|2025-03-13||4.375|51
Mistral Small 3.1|Mistral|2025-03-17||0.125|
Llama 3.3 Nemotron Super 49B v1|NVIDIA|2025-03-18|||
o1-pro|OpenAI|2025-03-19||262.5|
Llama 4 Maverick|Meta|2025-04-05||0.4375|135
Llama 4 Scout|Meta|2025-04-05||0.305|89
Llama 3.1 Nemotron Ultra 253B v1|NVIDIA|2025-04-07|||
GPT-4.1|OpenAI|2025-04-14||3.5|98
GPT-4.1 mini|OpenAI|2025-04-14||0.7|56
GPT-4.1 nano|OpenAI|2025-04-14||0.175|167
o3|OpenAI|2025-04-16|||
o4-mini|OpenAI|2025-04-16|||
Qwen3|Alibaba|2025-04-28||0.15|33
Nova Premier|Amazon|2025-04-30|||
Mistral Medium 3|Mistral|2025-05-07|||
Llama 3.1 Nemotron Nano 4B v1.1|NVIDIA|2025-05-20|||
Devstral Small|Mistral|2025-05-21|||
Claude 4 Opus|Anthropic|2025-05-22||30|
Claude 4 Sonnet|Anthropic|2025-05-22|||
Magistral Medium 1|Mistral|2025-06-10|||
Magistral Small 1|Mistral|2025-06-10|||
o3-pro|OpenAI|2025-06-10||35|
Gemini 2.5 Flash-Lite|Google|2025-06-17||0.175|279
MiniMax M1|MiniMax|2025-06-17|||
Mistral Small 3.2|Mistral|2025-06-20||0.10625|40
Devstral Medium|Mistral|2025-07-10|||
Grok 4|SpaceXAI|2025-07-10||6|56
Kimi K2|Kimi|2025-07-11||1.0025|74
Qwen3 Coder|Alibaba|2025-07-22||0.635|60
Llama Nemotron Super 49B v1.5|NVIDIA|2025-07-25|||
GLM-4.5|Z.ai|2025-07-28|||
GLM-4.5-Air|Z.ai|2025-07-28||0.3725|47
Claude 4.1 Opus|Anthropic|2025-08-05||30|
gpt-oss-120b|OpenAI|2025-08-05||0.2625|257
gpt-oss-20b|OpenAI|2025-08-05||0.0925|198
GPT-5|OpenAI|2025-08-07||3.4375|100
GPT-5 mini|OpenAI|2025-08-07||0.6875|131
GPT-5 nano|OpenAI|2025-08-07||0.1375|256
GLM-4.5V|Z.ai|2025-08-11|||
Mistral Medium 3.1|Mistral|2025-08-12|||
NVIDIA Nemotron Nano 9B V2|NVIDIA|2025-08-18||0.1025|152
DeepSeek V3.1|DeepSeek|2025-08-21||0.84|67
Grok Code Fast 1|SpaceXAI|2025-08-28|||
Qwen3 Max|Alibaba|2025-09-05|||
Qwen3 Next 80B A3B|Alibaba|2025-09-11||0.35|118
Magistral Small 1.2|Mistral|2025-09-17||0.75|89
Magistral Medium 1.2|Mistral|2025-09-18|||
Grok 4 Fast|SpaceXAI|2025-09-19||0.275|
Qwen3 Omni 30B A3B|Alibaba|2025-09-22||0.43|85
DeepSeek V3.1 Terminus|DeepSeek|2025-09-22||1.9175|
Qwen3 VL|Alibaba|2025-09-23||0.505|41
GPT-5 Codex|OpenAI|2025-09-23||3.4375|118
Claude 4.5 Sonnet|Anthropic|2025-09-29||6|96
DeepSeek V3.2 Exp|DeepSeek|2025-09-29||0.315|
GLM-4.6|Z.ai|2025-09-30||0.9775|82
Claude 4.5 Haiku|Anthropic|2025-10-15||2|96
MiniMax-M2|MiniMax|2025-10-26||0.525|101
NVIDIA Nemotron Nano 12B v2 VL|NVIDIA|2025-10-28||0.3|132
Kimi Linear 48B A3B|Kimi|2025-10-30|||
Kimi K2 Thinking|Kimi|2025-11-06||1.075|111
GPT-5.1|OpenAI|2025-11-13||3.4375|89
GPT-5.1 Codex|OpenAI|2025-11-13||3.4375|100
GPT-5.1 Codex mini|OpenAI|2025-11-13||0.6875|137
Gemini 3 Pro Preview|Google|2025-11-18||4.5|
Grok 4.1 Fast|SpaceXAI|2025-11-19|||
Claude Opus 4.5|Anthropic|2025-11-24||10|65
DeepSeek V3.2|DeepSeek|2025-12-01||0.315|37
DeepSeek V3.2 Speciale|DeepSeek|2025-12-01|||
Nova 2.0 Lite|Amazon|2025-12-02||0.85|170
Nova 2.0 Omni|Amazon|2025-12-02|||
Nova 2.0 Pro Preview|Amazon|2025-12-02||3.4375|81
Ministral 3|Mistral|2025-12-02||0.2|68
Mistral Large 3|Mistral|2025-12-02||0.75|87
GLM-4.6V|Z.ai|2025-12-08||0.45|
Devstral 2|Mistral|2025-12-09|||
Devstral Small 2|Mistral|2025-12-09|||
GPT-5.2|OpenAI|2025-12-11||4.8125|68
NVIDIA Nemotron 3 Nano|NVIDIA|2025-12-15||0.0875|184
Gemini 3 Flash Preview|Google|2025-12-17||1.125|213
Grok Voice Agent|SpaceXAI|2025-12-17|||
GPT-5.2 Codex|OpenAI|2025-12-18||4.8125|101
GLM-4.7|Z.ai|2025-12-22||0.9225|84
MiniMax-M2.1|MiniMax|2025-12-23||0.525|
GLM-4.7-Flash|Z.ai|2026-01-19||0.1525|155
Kimi K2.5|Kimi|2026-01-27||1.2|162
Qwen3 Coder Next|Alibaba|2026-02-03||0.4825|58
Claude Opus 4.6|Anthropic|2026-02-05||10|57
GPT-5.3 Codex|OpenAI|2026-02-05||4.8125|95
GLM-5|Z.ai|2026-02-11||1.55|90
MiniMax-M2.5|MiniMax|2026-02-12||0.525|55
Qwen3.5|Alibaba|2026-02-16||1.35|36
Claude Sonnet 4.6|Anthropic|2026-02-17||6|63
Tiny Aya Global|Cohere|2026-02-17|||129
Gemini 3.1 Pro Preview|Google|2026-02-19||4.5|125
Gemini 3.1 Flash-Lite|Google|2026-03-03||0.5625|337
GPT-5.4|OpenAI|2026-03-05||5.625|71
GPT-5.4 Pro|OpenAI|2026-03-05||67.5|
Nemotron 3 Super 120B A12B|NVIDIA|2026-03-11||0.45|151
GLM-5-Turbo|Z.ai|2026-03-15|||
Mistral Small 4|Mistral|2026-03-16||0.2625|122
GPT-5.4 mini|OpenAI|2026-03-17||1.6875|174
GPT-5.4 nano|OpenAI|2026-03-17||0.4625|137
MiniMax-M2.7|MiniMax|2026-03-18||0.525|
Nemotron Cascade 2 30B A3B|NVIDIA|2026-03-19|||
Qwen3.5 Omni Flash|Alibaba|2026-03-30||0.275|24
Qwen3.5 Omni Plus|Alibaba|2026-03-30||1.5|98
GLM 5V Turbo|Z.ai|2026-04-01|||
Qwen3.6 Plus|Alibaba|2026-04-02||1.125|53
Gemma 4|Google|2026-04-02||0.1825|115
Grok 4.20 v2|SpaceXAI|2026-04-07||1.5625|127
GLM-5.1|Z.ai|2026-04-07||1.9775|89
Muse Spark|Meta|2026-04-08|||
Qwen3.6|Alibaba|2026-04-16||0.8475|90
Claude Opus 4.7|Anthropic|2026-04-16||10|88
Qwen3.6 Max Preview|Alibaba|2026-04-20|||
Kimi K2.6|Kimi|2026-04-20||1.7125|68
GPT-5.5|OpenAI|2026-04-23||11.25|83
GPT-5.5 Pro|OpenAI|2026-04-23|||
DeepSeek V4 Flash|DeepSeek|2026-04-24||0.14|
DeepSeek V4 Pro|DeepSeek|2026-04-24||2|
Mistral Medium 3.5|Mistral|2026-04-29||3|143
Nemotron 3 Nano Omni 30B A3B|NVIDIA|2026-04-29|||
Grok 4.3|SpaceXAI|2026-04-30||1.5625|95
GPT-5.5 Instant|OpenAI|2026-05-05||11.25|
Qwen3.7 Max|Alibaba|2026-05-19||3.75|165
Gemini 3.5 Flash|Google|2026-05-19||3.375|132
Command A+|Cohere|2026-05-20|6||177
Claude Opus 4.8|Anthropic|2026-05-28||10|88
Qwen3.7 Plus|Alibaba|2026-06-01||0.7|58
MiniMax-M3|MiniMax|2026-06-01||0.525|128
Nemotron 3 Ultra 550B A55B|NVIDIA|2026-06-04||1.05|142
Claude Fable 5|Anthropic|2026-06-09||20|93
North Mini Code|Cohere|2026-06-09|3||235
DiffusionGemma 26B A4B|Google|2026-06-10|||
Kimi K2.7 Code|Kimi|2026-06-12||1.7125|83
GLM-5.2|Z.ai|2026-06-16||2.15|101
Claude Sonnet 5|Anthropic|2026-06-30||4|107
Grok 4.5|SpaceXAI|2026-07-08||3|95
Muse Spark 1.1|Meta|2026-07-09||2|343
GPT-5.6 Luna|OpenAI|2026-07-09||0.45|102
GPT-5.6 Sol|OpenAI|2026-07-09||11.25|120
GPT-5.6 Terra|OpenAI|2026-07-09||4.5|64
Kimi K3|Kimi|2026-07-16||6|52
Gemini 3.5 Flash-Lite|Google|2026-07-21||0.85|332
Gemini 3.6 Flash|Google|2026-07-21||1.5|174
Claude Opus 5|Anthropic|2026-07-24||10|84
Qwen3.8 Max|Alibaba|2026-08-03||3|51
Muse Spark 1.2|Meta|2026-08-05||2|345
Muse Glimmer|Meta|2026-08-10|6|0.5775|83
Nemotron 3.5 Lightning|NVIDIA|2026-08-11||0.095|272
Qwen3.8|Alibaba|2026-08-12||3|41
Grok 4.6|SpaceXAI|2026-08-12||3|92
Gemini 3.7 Flash|Google|2026-08-13|||
GLM-5.3|Z.ai|2026-08-18||2.15|84
DeepSeek V4 Flash Vision|DeepSeek|2026-08-21||0.66|198
Qwen3.8-Flash-Next|Alibaba|2026-08-26||0.23|92
GLM-5.3-Flash|Z.ai|2026-08-26|26|0.2375|63
Claude Fable 5.1|Anthropic|2026-09-01||20|88
Gemini 3.8 Flash|Google|2026-09-02||1.5|107
Muse Spark 1.3|Meta|2026-09-02||2|230
GPT-6 Astra|OpenAI|2026-09-03||20|67
DeepSeek V4.1 Flash|DeepSeek|2026-09-10||0.525|289
Grok 4.7|SpaceXAI|2026-09-21|34|3|66
Claude Opus 5.5|Anthropic|2026-09-22|55|8|121
GPT-6 Luna|OpenAI|2026-09-22|24|0.2|144
GPT-6 Sol|OpenAI|2026-09-22||4|
Claude Sonnet 5.5|Anthropic|2026-09-28|52|4|154
GPT-6.1 Sol|OpenAI|2026-09-29||4|47
Mistral Large 4|Mistral|2026-10-06||1.05|107
Claude Haiku 5.5|Anthropic|2026-10-07|34|0.2|256
Muse Wonder|Meta|2026-10-12|40|8|125
Muse Wonder Full|Meta|2026-10-12|46||
Muse Spark Open|Meta|2026-10-15||2|211
Nemotron 3.5 Bolt 74B-A9B|NVIDIA|2026-10-15|||
Nemotron 3.5 Super VL|NVIDIA|2026-10-15|13|0.2375|368
MiniMax-M3.1-Flash|MiniMax|2026-10-19||0.2625|122
Kimi K3.1 Pro|Kimi|2026-10-23|43|4|33
GPT-6.1 Terra|OpenAI|2026-10-26|47|2|63
Claude Fable 5.2|Anthropic|2026-11-09|62|16|109
Muse Ember|Meta|2026-11-09||0.2|406
Gemini 4 Hydrogen|Google|2026-11-12|50|3|213
Qwen4 Max|Alibaba|2026-11-16|39|2.25|86
MAI Code 2|Microsoft|2026-11-17|||
Astra for Law 6.2|OpenAI|2026-11-17||16|
GPT-6.2 Astra|OpenAI|2026-11-17||16|54
GPT-6.2 Sol|OpenAI|2026-11-17|54|4|63
Gemini 4 Neon|Google|2026-11-18|59|6|131
MAI Code 2.1|Microsoft|2026-11-30|||
Amazon Ergo|Amazon|2026-12-01|35|1.5|341
GLM-5.4|Z.ai|2026-12-02|37|2.15|98
MiniMax-M4|MiniMax|2026-12-03|43|1.375|95
Qwen4 35B A3B|Alibaba|2026-12-04|24|0.135|99
Muse Ember 1.1|Meta|2026-12-08|37|0.14|285
GPT-6.3 Astra|OpenAI|2026-12-11|61|16|51
Mistral 5 Flash|Mistral|2026-12-17|37|0.3075|145
Mistral 5 Nano|Mistral|2026-12-17|33|0.15|291
Gemini Helium|Google|2026-12-18|55|3|239
Muse Glimmer 1.5|Meta|2026-12-18|31|0.525|72
Claude Opus 5.6|Anthropic|2026-12-21|65|8|128
Claude Sonnet 5.6|Anthropic|2026-12-21|59|4|170
Kimi K3.2 Flash|Kimi|2026-12-21|43|0.525|`;
