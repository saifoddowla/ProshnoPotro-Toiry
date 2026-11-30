import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import { QUESTION_TYPE_LABELS, toBnDigits } from '../../../shared/i18n';
import {
  ExamPaperMetadata,
  QuestionBlock,
  QuestionDistributionRule,
  SetDefinition,
  SyllabusSpec,
  ValidationReport,
} from '../../../shared/types';
import { SERVER_ENV } from '../../config/env';

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'PERMISSION_DENIED'
  | 'API_KEY_INVALID'
  | 'MODEL_NOT_FOUND'
  | 'AI_GENERATION_FAILED';

export class GeminiApiError extends Error {
  statusCode: number;
  code: GeminiErrorCode;
  userMessage: string;
  retryDelay?: string;
  isDailyQuota?: boolean;

  constructor(params: {
    statusCode: number;
    code: GeminiErrorCode;
    userMessage: string;
    retryDelay?: string;
    isDailyQuota?: boolean;
    rawMessage?: string;
  }) {
    super(params.userMessage);
    this.name = 'GeminiApiError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.userMessage = params.userMessage;
    this.retryDelay = params.retryDelay;
    this.isDailyQuota = params.isDailyQuota;
    if (params.rawMessage) {
      this.cause = params.rawMessage;
    }
  }
}

function formatRetryDelayBn(rawDelay?: string): string {
  if (!rawDelay) return '';
  const match = rawDelay.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/);
  if (!match) return rawDelay;
  const parts: string[] = [];
  if (match[1]) parts.push(`${match[1]} ঘণ্টা`);
  if (match[2]) parts.push(`${match[2]} মিনিট`);
  if (!match[1] && !match[2] && match[3]) parts.push(`${Math.ceil(Number(match[3]))} সেকেন্ড`);
  return parts.join(' ');
}

export function parseGeminiError(err: unknown): GeminiApiError {
  if (err instanceof GeminiApiError) {
    return err;
  }

  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const rawStatus =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  let jsonStatus = rawStatus;
  let apiStatusStr = '';
  let apiMessage = rawMsg;
  let quotaMetric = '';
  let retryDelay: string | undefined;

  const jsonStart = rawMsg.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(rawMsg.slice(jsonStart)) as {
        error?: {
          code?: number;
          status?: string;
          message?: string;
          details?: Array<{
            '@type'?: string;
            retryDelay?: string;
            violations?: Array<{ quotaMetric?: string; description?: string }>;
          }>;
        };
      };
      if (parsed?.error) {
        jsonStatus = parsed.error.code || jsonStatus;
        apiStatusStr = parsed.error.status || '';
        apiMessage = parsed.error.message || apiMessage;
        for (const d of parsed.error.details || []) {
          if (d.retryDelay) retryDelay = d.retryDelay;
          for (const v of d.violations || []) {
            if (v.quotaMetric) quotaMetric = v.quotaMetric;
          }
        }
      }
    } catch {
      // keep rawMsg inspection below
    }
  }

  if (!retryDelay) {
    const retryMatch = rawMsg.match(/retry in\s+([0-9hms.]+)/i) || rawMsg.match(/"retryDelay"\s*:\s*"([^"]+)"/);
    if (retryMatch) retryDelay = retryMatch[1];
  }

  const isDailyQuota =
    /free_tier_requests|PerDay|day limit exceeded|requests per day/i.test(rawMsg + quotaMetric + apiMessage);

  if (
    jsonStatus === 429 ||
    apiStatusStr === 'RESOURCE_EXHAUSTED' ||
    /RESOURCE_EXHAUSTED|quota|rate[- ]limit/i.test(rawMsg)
  ) {
    const waitBn = formatRetryDelayBn(retryDelay);
    if (isDailyQuota) {
      return new GeminiApiError({
        statusCode: 429,
        code: 'QUOTA_EXCEEDED',
        retryDelay,
        isDailyQuota: true,
        rawMessage: rawMsg,
        userMessage: `Gemini AI-এর দৈনিক ফ্রি কোটা সাময়িকভাবে শেষ হয়েছে${
          waitBn ? ` (পুনরায় চালু হতে আনুমানিক ${waitBn} সময় লাগতে পারে)` : ''
        }। Settings > Secrets প্যানেল থেকে বিলিং-সক্রিয় Gemini API Key যুক্ত করুন, অথবা নিচের "ম্যানুয়াল প্রশ্নপত্র তৈরি" বাটনে ক্লিক করে AI ছাড়াই প্রশ্নপত্র তৈরি করুন।`,
      });
    }
    return new GeminiApiError({
      statusCode: 429,
      code: 'RATE_LIMITED',
      retryDelay,
      isDailyQuota: false,
      rawMessage: rawMsg,
      userMessage: `AI সার্ভারে সাময়িকভাবে অতিরিক্ত অনুরোধ এসেছে${
        waitBn ? ` (${waitBn} অপেক্ষা করে)` : ' (কয়েক সেকেন্ড পর)'
      } আবার চেষ্টা করুন, অথবা বিলিং-সক্রিয় API Key ব্যবহার করুন।`,
    });
  }

  if (jsonStatus === 403 || apiStatusStr === 'PERMISSION_DENIED') {
    return new GeminiApiError({
      statusCode: 403,
      code: 'PERMISSION_DENIED',
      rawMessage: rawMsg,
      userMessage:
        'Gemini API Key-তে প্রয়োজনীয় অনুমতি নেই। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে আপনার API Key যাচাই করুন।',
    });
  }

  if (jsonStatus === 400 && /API_KEY_INVALID|API key not valid/i.test(rawMsg + apiMessage)) {
    return new GeminiApiError({
      statusCode: 400,
      code: 'API_KEY_INVALID',
      rawMessage: rawMsg,
      userMessage:
        'Gemini API Key সঠিক নয়। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে বৈধ API Key যুক্ত করুন।',
    });
  }

  if (jsonStatus === 404 || apiStatusStr === 'NOT_FOUND') {
    return new GeminiApiError({
      statusCode: 404,
      code: 'MODEL_NOT_FOUND',
      rawMessage: rawMsg,
      userMessage:
        'নির্বাচিত Gemini AI মডেলটি পাওয়া যায়নি। সার্ভার কনফিগারেশন বা API Key যাচাই করুন।',
    });
  }

  return new GeminiApiError({
    statusCode: jsonStatus && jsonStatus >= 400 && jsonStatus < 600 ? jsonStatus : 500,
    code: 'AI_GENERATION_FAILED',
    rawMessage: rawMsg,
    userMessage:
      'AI প্রশ্নপত্র তৈরিতে সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন অথবা ম্যানুয়াল প্রশ্নপত্র তৈরি অপশন ব্যবহার করুন।',
  });
}

const GEMINI_FREE_TIER_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetryAndModelFallback(
  ai: GoogleGenAI,
  requestConfig: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  let lastError: GeminiApiError | null = null;

  for (const model of GEMINI_FREE_TIER_MODELS) {
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await ai.models.generateContent({
          ...requestConfig,
          model,
        });
      } catch (err) {
        const parsedErr = parseGeminiError(err);
        lastError = parsedErr;

        // If auth/key issue or invalid 400, do not retry or try other models
        if (parsedErr.code === 'PERMISSION_DENIED' || parsedErr.code === 'API_KEY_INVALID') {
          throw parsedErr;
        }

        // If daily quota exhausted on this model, immediately try next active free-tier model
        if (parsedErr.code === 'QUOTA_EXCEEDED') {
          break;
        }

        // Transient rate limit or 5xx: exponential backoff once before falling back
        if ((parsedErr.code === 'RATE_LIMITED' || parsedErr.statusCode >= 500) && attempt < maxAttempts) {
          await sleep(800 * attempt);
          continue;
        }
        break;
      }
    }
  }

  throw lastError || new GeminiApiError({
    statusCode: 500,
    code: 'AI_GENERATION_FAILED',
    userMessage: 'AI প্রশ্নপত্র তৈরিতে সমস্যা হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।',
  });
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = SERVER_ENV.geminiApiKey || process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiApiError({
      statusCode: 400,
      code: 'MISSING_API_KEY',
      userMessage:
        'GEMINI_API_KEY কনফিগার করা নেই। সার্ভার এনভায়রনমেন্টে (Settings > Secrets) আপনার Gemini API Key যুক্ত করুন।',
    });
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface GeneratePaperInput {
  metadata: ExamPaperMetadata;
  syllabus: SyllabusSpec;
  distribution: QuestionDistributionRule[];
  difficulty: {
    mode: 'easy' | 'moderate' | 'difficult' | 'mixed';
    easyPercent: number;
    moderatePercent: number;
    difficultPercent: number;
  };
  sets: SetDefinition[];
  syllabusReferenceText?: string;
}

export interface GeneratedPaperResult {
  questions: QuestionBlock[];
  validationReport: ValidationReport;
}

function sanitizeInlineSvg(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const start = trimmed.indexOf('<svg');
  const end = trimmed.lastIndexOf('</svg>');
  if (start === -1 || end === -1 || end <= start) return undefined;
  let svg = trimmed.slice(start, end + 6);
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/javascript:/gi, '');
  if (!svg.includes('viewBox')) {
    svg = svg.replace('<svg', '<svg viewBox="0 0 220 135"');
  }
  return svg;
}

function isPrimaryClass(className: string): boolean {
  const lower = String(className || '').toLowerCase();
  return (
    /class\s*[1-5]\b/.test(lower) ||
    /১ম|২য়|২য়|৩য়|৩য়|৪র্থ|৫ম|প্রাথমিক|primary|ebtedayee|ইবতেদায়ি/.test(lower)
  );
}

const QUESTION_TYPE_ALIAS_GROUPS: Array<{ canonical: QuestionBlock['type']; aliases: string[] }> = [
  { canonical: 'fill_in_blanks', aliases: ['fill_in_blanks', 'fill_in_the_blanks', 'fill_in_blank', 'fillintheblanks', 'blanks', 'gap_fill', 'cloze', 'শূন্যস্থান'] },
  { canonical: 'true_false', aliases: ['true_false', 'true-false', 'truefalse', 'tf', 'boolean', 'সত্য মিথ্যা'] },
  { canonical: 'very_short', aliases: ['very_short', 'very_short_question', 'very_short_answer', 'one_word', 'one_sentence', 'অতি সংক্ষিপ্ত'] },
  { canonical: 'short_question', aliases: ['short_question', 'short_answer', 'short', 'brief', 'সংক্ষিপ্ত'] },
  { canonical: 'broad_question', aliases: ['broad_question', 'broad', 'long_question', 'long_answer', 'extended_response', 'বড় প্রশ্ন'] },
  { canonical: 'descriptive', aliases: ['descriptive', 'descriptive_question', 'narrative', 'explanatory', 'বর্ণনামূলক'] },
  { canonical: 'geometry', aliases: ['geometry', 'geometry_draw', 'geometry_drawing', 'theorem', 'construction', 'জ্যামিতি'] },
  { canonical: 'creative_cq', aliases: ['creative_cq', 'creative', 'cq', 'creative_stem', 'সৃজনশীল'] },
  { canonical: 'mcq', aliases: ['mcq', 'multiple_choice'] },
  { canonical: 'multiple_select', aliases: ['multiple_select', 'multi_select'] },
  { canonical: 'mathematical', aliases: ['mathematical', 'math', 'math_problem', 'গাণিতিক'] },
  { canonical: 'grammar', aliases: ['grammar', 'ব্যাকরণ'] },
  { canonical: 'translation', aliases: ['translation', 'অনুবাদ'] },
  { canonical: 'essay', aliases: ['essay', 'composition', 'রচনা'] },
  { canonical: 'practical', aliases: ['practical', 'ব্যবহারিক'] },
  { canonical: 'custom', aliases: ['custom'] },
];

function canonicalizeRawType(raw: string): QuestionBlock['type'] | null {
  const norm = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!norm) return null;
  for (const grp of QUESTION_TYPE_ALIAS_GROUPS) {
    if (grp.aliases.some((a) => a.replace(/[\s-]+/g, '_') === norm)) {
      return grp.canonical;
    }
  }
  return null;
}

const QUESTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: ['questions', 'validationSummary'],
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['setId', 'type', 'numberLabel', 'text', 'marks'],
        properties: {
          setId: { type: Type.STRING },
          sectionTitle: { type: Type.STRING },
          type: { type: Type.STRING },
          numberLabel: { type: Type.STRING },
          text: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          correctAnswer: { type: Type.STRING },
          correctOptionIndices: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
          },
          markingScheme: { type: Type.STRING },
          diagramSvg: { type: Type.STRING },
          subQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['label', 'text', 'marks'],
              properties: {
                label: { type: Type.STRING },
                text: { type: Type.STRING },
                marks: { type: Type.NUMBER },
                correctAnswer: { type: Type.STRING },
              },
            },
          },
          marks: { type: Type.NUMBER },
          difficulty: { type: Type.STRING },
          sourceType: { type: Type.STRING },
          sourceNote: { type: Type.STRING },
        },
      },
    },
    validationSummary: {
      type: Type.OBJECT,
      properties: {
        syllabusCoverageSummary: { type: Type.STRING },
        spellingAndGrammarNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
        clarityWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
        ambiguityFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
        mathVerificationNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
        repetitionCheckPassed: { type: Type.BOOLEAN },
      },
    },
  },
};

export function parseModelJson<T>(rawText: string): T {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    throw new GeminiApiError({
      statusCode: 502,
      code: 'AI_GENERATION_FAILED',
      userMessage: 'AI মডেল থেকে কোনো প্রশ্ন পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    });
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      try {
        return JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as T;
      } catch {
        // fall through
      }
    }
    throw new GeminiApiError({
      statusCode: 502,
      code: 'AI_GENERATION_FAILED',
      userMessage:
        'AI মডেলের আউটপুট অসম্পূর্ণ বা ভেঙে গেছে (বড় প্রশ্নপত্র তৈরির সময় এটি হতে পারে)। অনুগ্রহ করে পুনরায় চেষ্টা করুন অথবা ম্যানুয়াল প্রশ্নপত্র অপশন ব্যবহার করুন।',
    });
  }
}

export function validateDistributionAndDuration(
  metadata: ExamPaperMetadata,
  distribution: QuestionDistributionRule[]
): { valid: boolean; error?: string; computedDistributionTotal: number } {
  const totalMinutes = (Number(metadata.durationHours) || 0) * 60 + (Number(metadata.durationMinutes) || 0);
  if (totalMinutes <= 0) {
    return {
      valid: false,
      error: 'পরীক্ষার সময়কাল অবশ্যই ০ মিনিটের বেশি হতে হবে (ঘণ্টা ও মিনিট সঠিকভাবে দিন)।',
      computedDistributionTotal: 0,
    };
  }
  if (!metadata.totalMarks || metadata.totalMarks <= 0) {
    return {
      valid: false,
      error: 'মোট নম্বর অবশ্যই ০-এর বেশি হতে হবে।',
      computedDistributionTotal: 0,
    };
  }
  if (!distribution || distribution.length === 0) {
    return {
      valid: false,
      error: 'কমপক্ষে একটি প্রশ্নের ধরন ও নম্বর বণ্টন যুক্ত করুন।',
      computedDistributionTotal: 0,
    };
  }

  let computedTotal = 0;
  for (const rule of distribution) {
    if (rule.totalQuestions <= 0 || rule.answerCount <= 0 || rule.marksPerQuestion <= 0) {
      return {
        valid: false,
        error: 'প্রতিটি প্রশ্নের ধরনের সংখ্যা, উত্তর দেওয়ার সংখ্যা এবং নম্বর ০-এর বেশি হতে হবে।',
        computedDistributionTotal: 0,
      };
    }
    if (rule.answerCount > rule.totalQuestions) {
      return {
        valid: false,
        error: 'উত্তর দেওয়ার প্রশ্নের সংখ্যা মোট প্রশ্নের সংখ্যার চেয়ে বেশি হতে পারবে না।',
        computedDistributionTotal: 0,
      };
    }
    computedTotal += rule.answerCount * rule.marksPerQuestion;
  }

  if (Math.abs(computedTotal - metadata.totalMarks) > 0.01) {
    return {
      valid: false,
      error: `নম্বর বণ্টনের যোগফল (${computedTotal}) এবং ঘোষিত মোট নম্বর (${metadata.totalMarks}) মিলছে না।`,
      computedDistributionTotal: computedTotal,
    };
  }

  return { valid: true, computedDistributionTotal: computedTotal };
}

function buildPerRuleTypeGuidelines(
  rules: QuestionDistributionRule[],
  isPrimary: boolean,
  lang: 'bn' | 'en'
): string {
  const types = new Set(rules.map((r) => r.type));
  const lines: string[] = [];

  if (types.has('fill_in_blanks')) {
    lines.push(
      'RULE FOR "fill_in_blanks": Write a complete curriculum sentence containing a visible blank "_______" (5+ underscores) in "text". Put the exact missing word/phrase in "correctAnswer".'
    );
  }
  if (types.has('true_false')) {
    lines.push(
      lang === 'bn'
        ? 'RULE FOR "true_false": Write a clear factual or mathematical statement in "text". Always set "options": ["সত্য", "মিথ্যা"], set "correctOptionIndices": [0] (if সত্য) or [1] (if মিথ্যা), and "correctAnswer" to "সত্য" or "মিথ্যা".'
        : 'RULE FOR "true_false": Write a clear factual statement in "text". Always set "options": ["True", "False"], "correctOptionIndices": [0] or [1], and "correctAnswer" to "True" or "False".'
    );
  }
  if (types.has('very_short')) {
    lines.push(
      'RULE FOR "very_short": Write direct 1-sentence or one-word answer questions (অতি সংক্ষিপ্ত প্রশ্ন / সংজ্ঞা / সূত্র / একক / মান) in "text" with concise exact answer in "correctAnswer".'
    );
  }
  if (types.has('short_question')) {
    lines.push(
      'RULE FOR "short_question": Write focused 2–3 mark short questions (সংক্ষিপ্ত প্রশ্ন — ব্যাখ্যা, পার্থক্য, ছোট গাণিতিক সমস্যা বা কারণ) in "text" with key points in "correctAnswer" and "markingScheme".'
    );
  }
  if (types.has('descriptive')) {
    lines.push(
      lang === 'bn'
        ? 'RULE FOR "descriptive" (বর্ণনামূলক প্রশ্ন — মানসম্মত): Write a clear, syllabus-anchored descriptive question (বর্ণনামূলক প্রশ্ন — সংজ্ঞা, মূল বৈশিষ্ট্য, ধাপ/কারণ ও উদাহরণসহ ব্যাখ্যা) in "text". Include numbered key answer points in "correctAnswer" and a clear step-by-step marks breakdown summing to marksPerQuestion in "markingScheme" (e.g., "সংজ্ঞা ১ + মূল পয়েন্ট ও ব্যাখ্যা ২ + উদাহরণ ১ = ৪ নম্বর"). Do NOT skip this section.'
        : 'RULE FOR "descriptive": Write a substantive descriptive/explanatory question in "text" specifying the exact analytical scope (definition, key points/reasons, examples). Provide numbered model answer points in "correctAnswer" and a marks breakdown summing to marksPerQuestion in "markingScheme". Do NOT skip this section.'
    );
  }
  if (types.has('broad_question')) {
    lines.push(
      lang === 'bn'
        ? 'RULE FOR "broad_question" (রচনামূলক / বড় প্রশ্ন — বোর্ড ও কলেজ মান): Craft a comprehensive, high-standard broad question requiring structured critical explanation, step-by-step derivation/proof, or essay-style analysis strictly tied to the target chapter. Put clear scope cues in "text" (যেমন: ভূমিকা/মূল ধারণা, প্রধান কারণ বা ধাপসমূহ, উদাহরণ ও গুরুত্ব/সিদ্ধান্ত). If multi-part works better for the subject, you may populate 2–3 complementary parts in "subQuestions" (e.g., ক, খ) whose marks sum strictly to marksPerQuestion; otherwise keep it a unified analytical prompt. ALWAYS provide a thorough multi-point model answer in "correctAnswer" and exact marks rubric summing to marksPerQuestion in "markingScheme". Do NOT skip this section.'
        : 'RULE FOR "broad_question" (COMPREHENSIVE LONG/BROAD QUESTION): Craft a thorough board-standard analytical, essay, or multi-step proof/problem question in "text" with explicit scope requirements. Optionally include 2–3 structured parts in "subQuestions" summing to marksPerQuestion, plus a detailed numbered model answer in "correctAnswer" and explicit step-by-step rubric summing to marksPerQuestion in "markingScheme". Do NOT skip this section.'
    );
  }
  if (types.has('geometry')) {
    if (isPrimary) {
      lines.push(
        'RULE FOR "geometry" (PRIMARY CLASS 1–5 LEVEL): Craft age-appropriate NCTB Primary Geometry questions (বিন্দু, রেখা, রেখাংশ, রশ্মি, সমকোণ/সূক্ষ্মকোণ/স্থূলকোণ, বাহু ও কোণভেদে ত্রিভুজ, আয়ত, বর্গ, সামান্তরিক, রম্বস, ট্রাপিজিয়াম, বৃত্তের কেন্দ্র/ব্যাসার্ধ/ব্যাস/জ্যা — সংজ্ঞা, বৈশিষ্ট্য লেখা, পরিমাপ ও চিত্র অঙ্কন). Do NOT give Class 9–10 theorems. Include a crisp black-stroke SVG diagram (<svg viewBox="0 0 220 135" width="220" height="135" xmlns="http://www.w3.org/2000/svg">...</svg> with white background, black #0f172a lines, and Bengali/English vertex labels) in "diagramSvg", and clear drawing steps/properties in "markingScheme" and "correctAnswer".'
      );
    } else {
      lines.push(
        'RULE FOR "geometry" (SECONDARY CLASS 6–10+ LEVEL): Craft authentic NCTB Geometry theorems (উপপাদ্য প্রমাণ), constructions (সম্পাদ্য — প্রদত্ত উপাত্ত ও অঙ্কনের বিবরণসহ), or triangle/quadrilateral/circle riders using exact notation (△ABC, ∠BAC, O কেন্দ্রবিশিষ্ট বৃত্ত). Include a crisp geometric SVG figure (<svg viewBox="0 0 220 135" width="220" height="135" xmlns="http://www.w3.org/2000/svg">...</svg> with labeled vertices) in "diagramSvg", plus proof/construction rubric in "markingScheme" and "correctAnswer". If marksPerQuestion >= 6, you may break it into ক, খ, গ parts in "subQuestions" summing to marksPerQuestion.'
      );
    }
  }
  if (types.has('creative_cq')) {
    lines.push(
      lang === 'bn'
        ? [
            'RULE FOR "creative_cq" (সৃজনশীল প্রশ্ন — NCTB বোর্ড স্ট্যান্ডার্ড বাধ্যতামূলক):',
            '1) "text" MUST contain ONLY an original, realistic, 3–5 sentence উদ্দীপক (Stimulus — বাস্তব ঘটনা, সংক্ষিপ্ত অনুচ্ছেদ, পরীক্ষণ, বা গাণিতিক উপাত্তসহ পরিস্থিতি) strictly relevant to the target chapter. NEVER embed questions (ক/খ/গ/ঘ), answers, or labels like "প্রশ্ন:" inside "text".',
            '2) "subQuestions" MUST contain EXACTLY 4 items labeled ["ক", "খ", "গ", "ঘ"] whose marks strictly follow NCTB split (e.g., [1, 2, 3, 4] for 10 marks, or exact proportional split summing to marksPerQuestion):',
            '   • ক (জ্ঞানমূলক — ১ নম্বর): সরাসরি পাঠ্যবই-ভিত্তিক একটি সুনির্দিষ্ট সংজ্ঞা, তথ্য বা সূত্র জিজ্ঞাসা করুন (উদ্দীপক থেকে কপি নয়; ১ বাক্যে উত্তরযোগ্য)।',
            '   • খ (অনুধাবনমূলক — ২ নম্বর): পাঠ্যবইয়ের মূল ধারণার কারণ বা অর্থ ব্যাখ্যা করতে বলুন ("কেন / কীভাবে / কী বোঝায় — ব্যাখ্যা কর") যা উদ্দীপকের গল্প পুনরাবৃত্তি না করে।',
            '   • গ (প্রয়োগমূলক — ৩ নম্বর): উদ্দীপকের নির্দিষ্ট ঘটনা, চরিত্র বা সংখ্যাত্মক উপাত্ত সরাসরি ব্যবহার করে পাঠ্যবইয়ের নিয়ম/সূত্র প্রয়োগ করতে বলুন ("উদ্দীপকের ... আলোকে নির্ণয়/ব্যাখ্যা কর")।',
            '   • ঘ (উচ্চতর দক্ষতামূলক — ৪ নম্বর): উদ্দীপকের সার্বিক পরিস্থিতি ও পাঠ্যবইয়ের জ্ঞান সমন্বয় করে বিশ্লেষণ, তুলনা, মূল্যায়ন বা যৌক্তিক সিদ্ধান্ত দিতে বলুন ("বিশ্লেষণ কর / মূল্যায়ন কর / মতামতের যথার্থতা যাচাই কর")।',
            '3) Provide exact model answers inside each subQuestion\'s "correctAnswer", and summarize rubric in "markingScheme" (যেমন: "ক (১): সঠিক সংজ্ঞা | খ (২): মূল ধারণা ১ + ব্যাখ্যা ১ | গ (৩): উদ্দীপক সংযোগ ১ + প্রয়োগ/হিসাব ২ | ঘ (৪): বিশ্লেষণ ২ + যুক্তিসঙ্গত সিদ্ধান্ত ২").',
          ].join('\n')
        : [
            'RULE FOR "creative_cq" (BANGLADESH BOARD / NCTB STANDARD CREATIVE QUESTION):',
            '1) "text" MUST contain ONLY an original, engaging 3–5 sentence Stimulus (Uddipok / realistic scenario, passage, experiment, or numerical situation) with concrete details grounded in the chapter. NEVER embed sub-questions inside "text".',
            '2) "subQuestions" MUST contain EXACTLY 4 items labeled ["a", "b", "c", "d"] summing strictly to marksPerQuestion (typically [1, 2, 3, 4] for 10 marks):',
            '   • a (Knowledge - 1): Direct textbook factual/definitional recall question (independent of stem).',
            '   • b (Comprehension - 2): Conceptual explanation ("Why/How/Explain") testing understanding without repeating the stem.',
            '   • c (Application - 3): Must explicitly use the stem scenario/data to solve, calculate, or explain using textbook principles.',
            '   • d (Higher-Order Thinking - 4): Critical analysis, comparison, evaluation, or reasoned decision integrating stem details + curriculum theory.',
            '3) Populate "correctAnswer" for EVERY sub-question and a complete breakdown in "markingScheme".',
          ].join('\n')
    );
  }
  if (types.has('mcq') || types.has('multiple_select')) {
    lines.push(
      'RULE FOR "mcq"/"multiple_select": Provide 4 clear distinct options in "options", accurate 0-based "correctOptionIndices", and matching "correctAnswer".'
    );
  }
  if (types.has('mathematical')) {
    lines.push(
      'RULE FOR "mathematical": Write complete numerical/algebraic word problems or equations with units and step-by-step solution in "correctAnswer" and "markingScheme".'
    );
  }

  return lines.join('\n');
}

export async function generateQuestionPaperWithAI(
  input: GeneratePaperInput
): Promise<GeneratedPaperResult> {
  const ai = getGeminiClient();
  const isPrimary = isPrimaryClass(input.metadata.className);
  const lang = input.metadata.language || 'bn';

  const pageRangeText =
    input.syllabus.pageRanges.length > 0
      ? input.syllabus.pageRanges.map((r) => `Pages ${r.startPage}-${r.endPage}`).join(', ')
      : 'Not specified';

  const baseSystemInstruction = [
    'You are an expert Bangladeshi curriculum and examination paper architect (NCTB, General, Madrasah, English Medium).',
    'Generate accurate, unambiguous, age-appropriate examination questions strictly grounded in the provided syllabus, chapters, topics, and page ranges.',
    'Do NOT invent textbook-specific facts or claim official board approval.',
    'Mark sourceType as "verified_syllabus" ONLY when directly derived from the provided syllabus excerpt/topics, otherwise mark "ai_supplementary" with a brief sourceNote.',
    'CRITICAL COMPLETION RULE: You MUST generate EVERY single section/type requested in questionDistribution with its exact "totalQuestionsToGeneratePerSet" count. NEVER skip descriptive, broad_question, short_question, very_short, fill_in_blanks, true_false, or geometry sections.',
    'Every item in "questions" MUST have non-empty "text", exact "setId", exact "type" from questionDistribution, and exact "marks".',
    buildPerRuleTypeGuidelines(input.distribution, isPrimary, lang),
    'When multiple sets are requested, generate genuinely equivalent sets with alternative non-repeated questions.',
    'Verify mathematical calculations carefully and document math checks in validationSummary.mathVerificationNotes.',
    `Write all questions in ${lang === 'bn' ? 'standard academic Bengali (বাংলা)' : 'academic English'} unless the subject itself requires the other language (e.g. English subject).`,
  ].join('\n');

  type RawAiItem = Partial<QuestionBlock> & {
    subQuestions?: Array<{ label?: string; text?: string; marks?: number; correctAnswer?: string }>;
  };

  type RawAiResponse = {
    questions?: RawAiItem[];
    validationSummary?: {
      syllabusCoverageSummary?: string;
      spellingAndGrammarNotes?: string[];
      clarityWarnings?: string[];
      ambiguityFlags?: string[];
      mathVerificationNotes?: string[];
      repetitionCheckPassed?: boolean;
    };
  };

  const toQuestionBlock = (
    raw: RawAiItem,
    rule: QuestionDistributionRule,
    setId: string,
    seq: number,
    uidSuffix: string
  ): QuestionBlock => {
    const qType = rule.type;
    const expectedMarks = Number(rule.marksPerQuestion) || 1;
    const sectionTitle =
      QUESTION_TYPE_LABELS[qType]?.[lang] || rule.customLabel || qType;

    let text = String(raw.text || '').trim();
    if (qType === 'fill_in_blanks' && !text.includes('_')) {
      text = `${text} (শূন্যস্থান: _______)`;
    }

    let options =
      Array.isArray(raw.options) && raw.options.filter((o) => String(o || '').trim()).length > 0
        ? raw.options.map((o) => String(o).trim()).filter(Boolean)
        : undefined;
    let correctOptionIndices = Array.isArray(raw.correctOptionIndices)
      ? raw.correctOptionIndices
      : undefined;
    let correctAnswer = raw.correctAnswer ? String(raw.correctAnswer).trim() : undefined;

    if (qType === 'true_false') {
      const defaultOpts = lang === 'en' ? ['True', 'False'] : ['সত্য', 'মিথ্যা'];
      if (!options || options.length < 2) {
        options = defaultOpts;
      }
      if (!correctOptionIndices || correctOptionIndices.length === 0) {
        const lowerAns = String(correctAnswer || '').toLowerCase();
        const isFalse = /মিথ্যা|false|incorrect|wrong|no/.test(lowerAns);
        correctOptionIndices = [isFalse ? 1 : 0];
      }
      if (!correctAnswer) {
        correctAnswer = options[correctOptionIndices[0]] || defaultOpts[0];
      }
    }

    const rawSubQs = Array.isArray(raw.subQuestions)
      ? raw.subQuestions
          .filter((sq) => typeof sq?.text === 'string' && sq.text.trim().length > 0)
          .map((sq, sIdx) => ({
            id: `sq_${crypto.randomBytes(4).toString('hex')}_${sIdx}`,
            label:
              sq.label ||
              (lang === 'bn' ? ['ক', 'খ', 'গ', 'ঘ', 'ঙ'][sIdx] : ['a', 'b', 'c', 'd', 'e'][sIdx]) ||
              String(sIdx + 1),
            text: (sq.text || '').trim(),
            marks: Number(sq.marks) || 0,
            correctAnswer: sq.correctAnswer,
          }))
      : undefined;

    const cleanSvg =
      qType === 'geometry' || raw.diagramSvg ? sanitizeInlineSvg(raw.diagramSvg) : undefined;

    const baseBlock: QuestionBlock = {
      id: `q_${crypto.randomBytes(5).toString('hex')}_${uidSuffix}`,
      setId,
      sectionTitle,
      type: qType,
      numberLabel: lang === 'bn' ? toBnDigits(seq) : String(seq),
      text,
      options,
      correctAnswer,
      correctOptionIndices,
      markingScheme: raw.markingScheme ? String(raw.markingScheme).trim() : undefined,
      diagramSvg: cleanSvg,
      subQuestions: rawSubQs && rawSubQs.length > 0 ? rawSubQs : undefined,
      marks: expectedMarks,
      difficulty:
        raw.difficulty === 'easy' || raw.difficulty === 'difficult' ? raw.difficulty : 'moderate',
      sourceType:
        raw.sourceType === 'verified_syllabus' ? 'verified_syllabus' : 'ai_supplementary',
      sourceNote: raw.sourceNote,
      isApproved: true,
    };

    return normalizeCreativeQuestionBlock(baseBlock, {
      language: lang,
      subject: input.metadata.subject,
      chapters: input.syllabus.chapters,
      topics: input.syllabus.topics,
      expectedMarks,
    });
  };

  const buildScopedPrompt = (
    setDef: SetDefinition,
    scopedRules: Array<{ rule: QuestionDistributionRule; count: number }>,
    avoidTitles: string[] = []
  ): string => {
    return JSON.stringify({
      examMetadata: {
        title: input.metadata.title,
        examType: input.metadata.examType,
        className: input.metadata.className,
        educationLevel: isPrimary ? 'Primary (Class 1-5)' : 'Secondary/Higher (Class 6-12)',
        group: input.metadata.group,
        subject: input.metadata.subject,
        subjectCode: input.metadata.subjectCode,
        board: input.metadata.board,
        curriculum: input.metadata.curriculum,
        academicYear: input.metadata.academicYear,
        textbookEdition: input.metadata.textbookEdition || 'Latest',
        duration: `${input.metadata.durationHours}h ${input.metadata.durationMinutes}m`,
        totalMarks: input.metadata.totalMarks,
        language: lang,
      },
      syllabus: {
        pageRanges: pageRangeText,
        chapters: input.syllabus.chapters,
        topics: input.syllabus.topics,
        manualText: input.syllabus.manualText,
        savedSyllabusExcerpt: input.syllabusReferenceText || '',
      },
      questionDistribution: scopedRules.map(({ rule, count }) => ({
        type: rule.type,
        typeLabelBn: QUESTION_TYPE_LABELS[rule.type]?.bn || rule.customLabel || rule.type,
        customLabel: rule.customLabel,
        exactQuestionsRequiredNow: count,
        totalQuestionsToGeneratePerSet: count,
        studentMustAnswerCount: Math.min(rule.answerCount, count),
        marksPerQuestion: rule.marksPerQuestion,
        instruction: rule.instruction,
      })),
      exactCountChecklist: scopedRules.map(({ rule, count }) => ({
        type: rule.type,
        requiredCount: count,
        marksEach: rule.marksPerQuestion,
      })),
      difficultyMix: input.difficulty,
      setsToGenerate: [setDef],
      ...(avoidTitles.length > 0 ? { avoidRepeatingQuestionsLike: avoidTitles.slice(0, 14) } : {}),
    });
  };

  const normalizedQuestions: QuestionBlock[] = [];
  let summary: NonNullable<RawAiResponse['validationSummary']> = {};

  // Process each set independently, verifying & repairing every distribution rule until complete
  for (const setDef of input.sets) {
    const buckets: QuestionBlock[][] = input.distribution.map(() => []);
    const seenTextsInSet = new Set<string>();

    const assignBatchToBuckets = (
      rawItems: RawAiItem[] | undefined,
      candidateIndices: number[]
    ) => {
      const validRaw = (rawItems || []).filter(
        (item) => typeof item?.text === 'string' && item.text.trim().length > 0
      );

      for (const raw of validRaw) {
        const cleanNormText = String(raw.text || '').trim().toLowerCase();
        if (!cleanNormText || seenTextsInSet.has(cleanNormText)) continue;

        const canonical = canonicalizeRawType(String(raw.type || ''));
        const openCandidates = candidateIndices.filter(
          (idx) => buckets[idx].length < input.distribution[idx].totalQuestions
        );
        if (openCandidates.length === 0) break;

        let chosenIdx = -1;

        // 1) Exact type + marks match among open rules
        if (canonical) {
          chosenIdx =
            openCandidates.find(
              (idx) =>
                input.distribution[idx].type === canonical &&
                Math.abs(input.distribution[idx].marksPerQuestion - (Number(raw.marks) || 0)) < 0.01
            ) ?? -1;
        }
        // 2) Exact type match ignoring marks
        if (chosenIdx === -1 && canonical) {
          chosenIdx =
            openCandidates.find((idx) => input.distribution[idx].type === canonical) ?? -1;
        }
        // 3) Descriptive <-> Broad cross-fallback only if caller has one open and the other is absent
        if (chosenIdx === -1 && (canonical === 'descriptive' || canonical === 'broad_question')) {
          chosenIdx =
            openCandidates.find(
              (idx) =>
                input.distribution[idx].type === 'broad_question' ||
                input.distribution[idx].type === 'descriptive'
            ) ?? -1;
        }
        // 4) Single-rule call: force-assign to that sole target rule
        if (chosenIdx === -1 && candidateIndices.length === 1 && openCandidates.length === 1) {
          chosenIdx = openCandidates[0];
        }

        if (chosenIdx !== -1) {
          const rule = input.distribution[chosenIdx];
          const seq = buckets[chosenIdx].length + 1;
          const block = toQuestionBlock(
            raw,
            rule,
            setDef.id,
            seq,
            `${setDef.id}_${chosenIdx}_${seq}`
          );
          buckets[chosenIdx].push(block);
          seenTextsInSet.add(cleanNormText);
        }
      }
    };

    const callModelForRules = async (
      ruleEntries: Array<{ index: number; rule: QuestionDistributionRule; count: number }>,
      extraDirective = ''
    ): Promise<RawAiResponse> => {
      const avoidSamples = [
        ...normalizedQuestions.slice(-10).map((q) => q.text.slice(0, 80)),
        ...buckets.flat().slice(-12).map((q) => q.text.slice(0, 80)),
      ];
      const totalRequestedNow = ruleEntries.reduce((s, r) => s + r.count, 0);
      const scopedSys = [
        baseSystemInstruction,
        buildPerRuleTypeGuidelines(
          ruleEntries.map((e) => e.rule),
          isPrimary,
          lang
        ),
      ].join('\n');

      const promptJson = buildScopedPrompt(
        setDef,
        ruleEntries.map(({ rule, count }) => ({ rule, count })),
        avoidSamples
      );

      const response = await generateWithRetryAndModelFallback(ai, {
        contents: `Generate EXACTLY ${totalRequestedNow} complete questions for setId="${setDef.id}" (${setDef.name}) covering ALL items in "exactCountChecklist". Every returned object MUST have non-empty "text", exact "setId": "${setDef.id}", exact "type" matching "exactCountChecklist", and exact "marks".${extraDirective}\nSpecification:\n${promptJson}`,
        config: {
          systemInstruction: scopedSys,
          responseMimeType: 'application/json',
          responseSchema: QUESTION_RESPONSE_SCHEMA,
          maxOutputTokens: 8192,
        },
      });
      return parseModelJson<RawAiResponse>(response.text || '{}');
    };

    // Pass 1: Initial full-set request
    const allIndices = input.distribution.map((_, i) => i);
    const initialParsed = await callModelForRules(
      input.distribution.map((rule, index) => ({
        index,
        rule,
        count: rule.totalQuestions,
      }))
    );
    assignBatchToBuckets(initialParsed.questions, allIndices);
    if (initialParsed.validationSummary && !summary.syllabusCoverageSummary) {
      summary = initialParsed.validationSummary;
    }

    // Pass 2: Batched completion for any rules that Gemini skipped or under-generated
    const getMissingEntries = () =>
      input.distribution
        .map((rule, index) => ({
          index,
          rule,
          count: Math.max(0, rule.totalQuestions - buckets[index].length),
        }))
        .filter((entry) => entry.count > 0);

    let missingEntries = getMissingEntries();
    if (missingEntries.length > 0) {
      const missingSummary = missingEntries
        .map((m) => `${m.rule.type} (${m.count} questions @ ${m.rule.marksPerQuestion} marks)`)
        .join(', ');
      const repairParsed = await callModelForRules(
        missingEntries,
        `\nCRITICAL SECTION REPAIR: The previous pass missed these sections: ${missingSummary}. Generate ONLY these missing sections completely with non-empty text and exact "type" values.`
      );
      assignBatchToBuckets(
        repairParsed.questions,
        missingEntries.map((m) => m.index)
      );
    }

    // Pass 3: Focused individual-rule generation for any remaining missing section (e.g. descriptive / broad_question / geometry)
    missingEntries = getMissingEntries();
    for (const m of missingEntries) {
      try {
        const singleRuleParsed = await callModelForRules(
          [m],
          `\nFOCUSED SINGLE-TYPE GENERATION: Generate ONLY "${m.rule.type}" (${QUESTION_TYPE_LABELS[m.rule.type]?.bn || m.rule.type}) questions — exact count: ${m.count}, marksPerQuestion: ${m.rule.marksPerQuestion}. Do NOT return any other type.`
        );
        assignBatchToBuckets(singleRuleParsed.questions, [m.index]);
      } catch (err) {
        const parsedErr = parseGeminiError(err);
        if (
          parsedErr.code === 'QUOTA_EXCEEDED' ||
          parsedErr.code === 'PERMISSION_DENIED' ||
          parsedErr.code === 'API_KEY_INVALID'
        ) {
          throw parsedErr;
        }
      }
    }

    // Assemble set questions in exact distribution order and assign clean sequential numbers
    let runningSeq = 1;
    input.distribution.forEach((rule, idx) => {
      const sectionLabel =
        QUESTION_TYPE_LABELS[rule.type]?.[lang] || rule.customLabel || rule.type;
      buckets[idx].slice(0, rule.totalQuestions).forEach((block) => {
        normalizedQuestions.push({
          ...block,
          sectionTitle: sectionLabel,
          numberLabel: lang === 'bn' ? toBnDigits(runningSeq) : String(runningSeq),
        });
        runningSeq += 1;
      });
    });
  }

  if (normalizedQuestions.length === 0) {
    throw new GeminiApiError({
      statusCode: 502,
      code: 'AI_GENERATION_FAILED',
      userMessage:
        'AI মডেল থেকে কোনো পূর্ণাঙ্গ প্রশ্ন তৈরি হয়নি (ফাঁকা আউটপুট)। অনুগ্রহ করে পুনরায় চেষ্টা করুন অথবা নিচের "ম্যানুয়াল প্রশ্নপত্র তৈরি" বাটন ব্যবহার করুন।',
    });
  }

  // Compute actual marks per set accounting for optional questions ("answer X out of Y")
  const computedTotalMarksPerSet: Record<string, number> = {};
  for (const setDef of input.sets) {
    const setQuestions = normalizedQuestions.filter((q) => q.setId === setDef.id);
    let setTotal = 0;
    const usedIds = new Set<string>();
    for (const rule of input.distribution) {
      const matching = setQuestions.filter((q) => q.type === rule.type && !usedIds.has(q.id));
      const counted = matching.slice(0, rule.answerCount);
      counted.forEach((m) => {
        usedIds.add(m.id);
        setTotal += m.marks;
      });
    }
    setQuestions.forEach((q) => {
      if (!usedIds.has(q.id)) {
        setTotal += q.marks;
      }
    });
    computedTotalMarksPerSet[setDef.id] = setTotal;
  }

  const allSetsMatch = Object.values(computedTotalMarksPerSet).every(
    (val) => Math.abs(val - input.metadata.totalMarks) <= 0.01
  );

  const validationReport: ValidationReport = {
    marksVerified: allSetsMatch,
    declaredTotalMarks: input.metadata.totalMarks,
    computedTotalMarksPerSet,
    syllabusCoverageSummary:
      summary.syllabusCoverageSummary || 'প্রদত্ত সিলেবাস অনুযায়ী প্রশ্নপত্র তৈরি করা হয়েছে।',
    spellingAndGrammarNotes: summary.spellingAndGrammarNotes || [],
    clarityWarnings: summary.clarityWarnings || [],
    ambiguityFlags: summary.ambiguityFlags || [],
    mathVerificationNotes: summary.mathVerificationNotes || [],
    repetitionCheckPassed: summary.repetitionCheckPassed ?? true,
    generatedAt: new Date().toISOString(),
  };

  return {
    questions: normalizedQuestions,
    validationReport,
  };
}

export async function regenerateSingleQuestionWithAI(params: {
  metadata: ExamPaperMetadata;
  syllabus: SyllabusSpec;
  existingQuestion: QuestionBlock;
  reason?: string;
}): Promise<QuestionBlock> {
  const ai = getGeminiClient();
  const isPrimary = isPrimaryClass(params.metadata.className);

  const singleSchema = {
    type: Type.OBJECT,
    required: ['text'],
    properties: {
      text: { type: Type.STRING },
      options: { type: Type.ARRAY, items: { type: Type.STRING } },
      correctAnswer: { type: Type.STRING },
      correctOptionIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
      markingScheme: { type: Type.STRING },
      diagramSvg: { type: Type.STRING },
      subQuestions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: ['label', 'text', 'marks'],
          properties: {
            label: { type: Type.STRING },
            text: { type: Type.STRING },
            marks: { type: Type.NUMBER },
            correctAnswer: { type: Type.STRING },
          },
        },
      },
      sourceType: { type: Type.STRING },
      sourceNote: { type: Type.STRING },
    },
  };

  const qType = params.existingQuestion.type;
  const typeGuideline = buildPerRuleTypeGuidelines(
    [
      {
        id: 'single',
        type: qType,
        totalQuestions: 1,
        answerCount: 1,
        marksPerQuestion: params.existingQuestion.marks,
        totalMarks: params.existingQuestion.marks,
        isRequired: true,
      },
    ],
    isPrimary,
    params.metadata.language || 'bn'
  );

  const response = await generateWithRetryAndModelFallback(ai, {
    contents: `Replace this single examination question with a fresh, non-repetitive alternative of the exact same type (${qType}), marks (${params.existingQuestion.marks}), and difficulty (${params.existingQuestion.difficulty}).
Subject: ${params.metadata.subject}, Class: ${params.metadata.className} (${isPrimary ? 'Primary 1-5' : 'Secondary 6-12'}), Language: ${params.metadata.language}.
Syllabus chapters: ${params.syllabus.chapters.join(', ')}. Topics: ${params.syllabus.topics.join(', ')}.
${typeGuideline}
Previous question to avoid repeating: "${params.existingQuestion.text}".
Teacher note: ${params.reason || 'Generate a clearer alternative.'}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: singleSchema,
      maxOutputTokens: 2048,
    },
  });

  const data = parseModelJson<Partial<QuestionBlock>>(response.text || '{}');
  if (!data.text || !data.text.trim()) {
    throw new GeminiApiError({
      statusCode: 502,
      code: 'AI_GENERATION_FAILED',
      userMessage: 'AI নতুন প্রশ্নটি তৈরি করতে পারেনি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    });
  }

  const rebuilt: QuestionBlock = {
    ...params.existingQuestion,
    id: `q_${crypto.randomBytes(5).toString('hex')}`,
    text: data.text || params.existingQuestion.text,
    options: Array.isArray(data.options) && data.options.length > 0 ? data.options : params.existingQuestion.options,
    correctAnswer: data.correctAnswer ?? params.existingQuestion.correctAnswer,
    correctOptionIndices:
      Array.isArray(data.correctOptionIndices) && data.correctOptionIndices.length > 0
        ? data.correctOptionIndices
        : params.existingQuestion.correctOptionIndices,
    markingScheme: data.markingScheme ?? params.existingQuestion.markingScheme,
    diagramSvg:
      qType === 'geometry' || data.diagramSvg
        ? sanitizeInlineSvg(data.diagramSvg) || params.existingQuestion.diagramSvg
        : params.existingQuestion.diagramSvg,
    subQuestions:
      Array.isArray(data.subQuestions) && data.subQuestions.length > 0
        ? data.subQuestions.map((sq, idx) => ({
            id: `sq_${crypto.randomBytes(4).toString('hex')}_${idx}`,
            label: sq.label || String(idx + 1),
            text: sq.text || '',
            marks: Number(sq.marks) || 0,
            correctAnswer: sq.correctAnswer,
          }))
        : params.existingQuestion.subQuestions,
    sourceType: data.sourceType === 'verified_syllabus' ? 'verified_syllabus' : 'ai_supplementary',
    sourceNote: data.sourceNote,
    isApproved: true,
  };

  return normalizeCreativeQuestionBlock(rebuilt, {
    language: params.metadata.language,
    subject: params.metadata.subject,
    chapters: params.syllabus.chapters,
    topics: params.syllabus.topics,
    expectedMarks: params.existingQuestion.marks,
  });
}

function computeCreativeMarkSplit(totalMarks: number): [number, number, number, number] {
  const m = Math.max(4, Math.round(totalMarks));
  if (m === 10) return [1, 2, 3, 4];
  if (m === 8) return [1, 2, 2, 3];
  if (m === 6) return [1, 1, 2, 2];
  if (m === 5) return [1, 1, 1, 2];
  if (m === 4) return [1, 1, 1, 1];
  const k = 1;
  const kh = Math.max(1, Math.round(m * 0.2));
  const g = Math.max(1, Math.round(m * 0.3));
  const gh = Math.max(1, m - k - kh - g);
  return [k, kh, g, gh];
}

function extractInlineSubQuestionsFromText(
  rawText: string,
  isEnglish: boolean
): { stem: string; parsedSubs: Array<{ label: string; text: string }> } {
  const text = (rawText || '').trim();
  const labels = isEnglish ? ['a', 'b', 'c', 'd'] : ['ক', 'খ', 'গ', 'ঘ'];
  // Match lines or segments starting with ক) / (ক) / ক. / a) / (a) / a.
  const pattern = isEnglish
    ? /(?:^|\n)\s*\(?([a-dA-D])[)\.]\s+([^\n]+)/g
    : /(?:^|\n)\s*\(?([কখগঘ])[)\.]\s+([^\n]+)/g;
  const matches: Array<{ index: number; label: string; text: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    matches.push({
      index: m.index,
      label: isEnglish ? m[1].toLowerCase() : m[1],
      text: m[2].trim(),
    });
  }
  if (matches.length >= 2) {
    const stem = text.slice(0, matches[0].index).trim();
    return {
      stem: stem || text,
      parsedSubs: labels.map((lbl, idx) => {
        const hit = matches.find((item) => item.label === lbl) || matches[idx];
        return { label: lbl, text: hit?.text || '' };
      }),
    };
  }
  return { stem: text, parsedSubs: [] };
}

function normalizeCreativeQuestionBlock(
  q: QuestionBlock,
  ctx: {
    language: 'bn' | 'en';
    subject: string;
    chapters: string[];
    topics: string[];
    expectedMarks: number;
  }
): QuestionBlock {
  const isEn = ctx.language === 'en';
  const totalMarks = ctx.expectedMarks > 0 ? ctx.expectedMarks : (q.marks > 0 ? q.marks : 10);
  const chName = ctx.chapters[0] || ctx.subject;
  const topicName = ctx.topics[0] || chName;

  if (q.type === 'broad_question' || q.type === 'descriptive') {
    const subs = Array.isArray(q.subQuestions) && q.subQuestions.length > 0 ? [...q.subQuestions] : undefined;
    if (subs && subs.length > 0) {
      const sum = subs.reduce((acc, s) => acc + (Number(s.marks) || 0), 0);
      if (Math.abs(sum - totalMarks) > 0.01) {
        const each = Math.max(1, Math.floor(totalMarks / subs.length));
        let rem = totalMarks;
        subs.forEach((sq, idx) => {
          const val = idx === subs.length - 1 ? Math.max(1, rem) : each;
          sq.marks = val;
          rem -= val;
        });
      }
    }
    const defaultMarking = isEn
      ? `Rubric (${totalMarks} marks): Concept & definition (${Math.max(1, Math.round(totalMarks * 0.2))}) + Core analysis & examples (${Math.max(1, totalMarks - Math.max(1, Math.round(totalMarks * 0.2)) - 1)}) + Logical conclusion (1).`
      : `মানবণ্টন (মোট ${toBnDigits(totalMarks)} নম্বর): মূল ধারণা ও সংজ্ঞা (${toBnDigits(Math.max(1, Math.round(totalMarks * 0.2)))}) + পয়েন্টভিত্তিক বিশ্লেষণ ও উদাহরণ (${toBnDigits(Math.max(1, totalMarks - Math.max(1, Math.round(totalMarks * 0.2)) - 1))}) + উপসংহার (${toBnDigits(1)})।`;

    const combinedSubAnswer =
      subs && subs.some((s) => s.correctAnswer)
        ? subs
            .filter((s) => s.correctAnswer)
            .map((s) => `${s.label}) ${s.correctAnswer}`)
            .join('\n')
        : '';

    return {
      ...q,
      marks: totalMarks,
      subQuestions: subs,
      correctAnswer: (q.correctAnswer || '').trim() || combinedSubAnswer || undefined,
      markingScheme: (q.markingScheme || '').trim() || defaultMarking,
    };
  }

  if (q.type !== 'creative_cq') {
    return q;
  }

  const labels = isEn ? ['a', 'b', 'c', 'd'] : ['ক', 'খ', 'গ', 'ঘ'];
  const targetSplit = computeCreativeMarkSplit(totalMarks);

  let stemText = (q.text || '').trim();
  let existingSubs = Array.isArray(q.subQuestions) ? [...q.subQuestions] : [];

  // Recover inline sub-questions if AI embedded ক/খ/গ/ঘ inside q.text
  if (existingSubs.length < 4) {
    const extracted = extractInlineSubQuestionsFromText(stemText, isEn);
    if (extracted.parsedSubs.length >= 2) {
      stemText = extracted.stem;
      if (existingSubs.length === 0) {
        existingSubs = extracted.parsedSubs.map((ps, idx) => ({
          id: `sq_${crypto.randomBytes(4).toString('hex')}_${idx}`,
          label: ps.label,
          text: ps.text,
          marks: targetSplit[idx] || 1,
        }));
      }
    }
  }

  const fallbackPrompts = isEn
    ? [
        `What is meant by "${topicName}"? (Knowledge)`,
        `Explain why "${topicName}" is essential in studying "${chName}". (Comprehension)`,
        `Using the information from the stimulus, explain or determine how the principle of "${topicName}" applies to the situation. (Application)`,
        `Analyze the situation presented in the stimulus and evaluate the outcome with logical justification based on "${chName}". (Higher-Order Thinking)`,
      ]
    : [
        `"${topicName}" কাকে বলে বা এর মূল তথ্যটি কী?`,
        `"${topicName}" বলতে কী বোঝায় তা পাঠ্যবইয়ের আলোকে সংক্ষেপে ব্যাখ্যা কর।`,
        `উদ্দীপকের ঘটনা ও তথ্যের আলোকে "${chName}" অধ্যায়ের সংশ্লিষ্ট নিয়ম বা সূত্র প্রয়োগ করে সমাধান/ব্যাখ্যা কর।`,
        `উদ্দীপকে উল্লিখিত পরিস্থিতির যথার্থতা ও ফলাফল "${chName}"-এর আলোকে বিশ্লেষণপূর্বক যৌক্তিক সিদ্ধান্ত দাও।`,
      ];

  const fallbackSubAnswers = isEn
    ? [
        `Direct textbook definition/fact of ${topicName}.`,
        `Key explanation of ${topicName} in 2–3 clear sentences.`,
        `Step-by-step application linking the stimulus clues to ${chName}.`,
        `Critical comparison/evaluation integrating stem context with textbook judgment.`,
      ]
    : [
        `"${topicName}" সম্পর্কিত সুনির্দিষ্ট এক-বাক্যের সংজ্ঞা/তথ্য।`,
        `মূল ধারণা (১) এবং উদাহরণ বা কারণসহ ব্যাখ্যা (১)।`,
        `উদ্দীপকের প্রদত্ত তথ্য শনাক্তকরণ (১) ও নিয়ম/সূত্র প্রয়োগে সমাধান (২)।`,
        `উদ্দীপক ও পাঠ্যতথ্যের তুলনামূলক বিশ্লেষণ (২) এবং যৌক্তিক মূল্যায়ন/সিদ্ধান্ত (২)।`,
      ];

  const normalizedSubs = labels.map((lbl, idx) => {
    const match =
      existingSubs.find((s) => (s.label || '').trim().replace(/[).।]/g, '').toLowerCase() === lbl) ||
      existingSubs[idx];
    const cleanText = (match?.text || '').trim() || fallbackPrompts[idx];
    const cleanSubAns = (match?.correctAnswer || '').trim() || fallbackSubAnswers[idx];
    return {
      id: match?.id || `sq_${crypto.randomBytes(4).toString('hex')}_${idx}`,
      label: lbl,
      text: cleanText,
      marks: targetSplit[idx],
      correctAnswer: cleanSubAns,
    };
  });

  // Preserve model sub-marks if all 4 exist and already sum strictly to totalMarks
  if (
    existingSubs.length === 4 &&
    existingSubs.every((s) => Number(s.marks) > 0) &&
    Math.abs(existingSubs.reduce((acc, s) => acc + Number(s.marks), 0) - totalMarks) < 0.01
  ) {
    normalizedSubs.forEach((sq, i) => {
      sq.marks = Number(existingSubs[i].marks);
    });
  }

  const combinedAnswer =
    (q.correctAnswer || '').trim() ||
    normalizedSubs
      .filter((s) => s.correctAnswer)
      .map((s) => `${s.label}) ${s.correctAnswer}`)
      .join('\n');

  const defaultCqMarking = isEn
    ? `a (${normalizedSubs[0].marks}): Knowledge | b (${normalizedSubs[1].marks}): Comprehension | c (${normalizedSubs[2].marks}): Application | d (${normalizedSubs[3].marks}): Higher-Order`
    : `ক (${toBnDigits(normalizedSubs[0].marks)}): জ্ঞানমূলক | খ (${toBnDigits(normalizedSubs[1].marks)}): অনুধাবনমূলক | গ (${toBnDigits(normalizedSubs[2].marks)}): প্রয়োগমূলক | ঘ (${toBnDigits(normalizedSubs[3].marks)}): উচ্চতর দক্ষতামূলক`;

  return {
    ...q,
    text: stemText,
    marks: totalMarks,
    subQuestions: normalizedSubs,
    correctAnswer: combinedAnswer || q.correctAnswer,
    markingScheme: (q.markingScheme || '').trim() || defaultCqMarking,
  };
}
