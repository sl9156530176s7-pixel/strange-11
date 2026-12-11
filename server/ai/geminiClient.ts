import { GoogleGenAI } from '@google/genai';

const USER_AGENT_HEADER = {
  headers: {
    'User-Agent': 'aistudio-build',
  },
};

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: USER_AGENT_HEADER,
});

// v1beta client for Gemini 3.8 TTS & speechConfig/speechMetadata
export const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: USER_AGENT_HEADER,
});

// v1beta client for Gemini 4 Live API (BidiGenerateContent & voices)
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: USER_AGENT_HEADER,
});
