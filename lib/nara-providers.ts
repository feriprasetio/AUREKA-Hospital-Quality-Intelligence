export const NARA_PROVIDERS = [
  { id: 'groq', label: 'Groq' },
  { id: 'nvidia', label: 'NVIDIA' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'llm7', label: 'LLM7.io' },
] as const

export type NaraProvider = typeof NARA_PROVIDERS[number]['id']
