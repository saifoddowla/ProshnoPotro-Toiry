import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { SERVER_ENV } from '../../config/env';
import {
  EDUCATION_SECTORS,
  EDUCATION_SECTOR_MAP,
  EducationSectorKey,
  normalizeEducationSector,
} from '../../../../data/educationSectors';

export interface GroundedSourceRef {
  title: string;
  url: string;
}

export type SyncedNoticeCategory =
  | 'Breaking News'
  | 'Urgent Notice'
  | 'Important Notice'
  | 'Academic Notice'
  | 'Examination Notice'
  | 'Admission Notice'
  | 'Holiday Notice';

export interface SyncedEduNewsItem {
  id: string;
  sector: EducationSectorKey;
  title: string;
  summary: string;
  content: string;
  publishedDate: string;
  author: string;
  noticeCategory: SyncedNoticeCategory;
  isUrgent: boolean;
  isBreakingNews: boolean;
  badgeText: string;
  priority: 'Normal' | 'High' | 'Emergency';
  targetAudience: 'All' | 'Students' | 'Teachers' | 'Guardians';
  sourceUrls: GroundedSourceRef[];
  syncedAt: string;
}

export interface SectorSyncMeta {
  lastSyncedAt: string;
  addedCount: number;
  lastError?: string;
}

export interface EduNewsStoreState {
  autoSyncEnabled: boolean;
  syncIntervalHours: number;
  lastAutoSyncAt: string | null;
  lastSyncBySector: Record<string, SectorSyncMeta>;
  items: SyncedEduNewsItem[];
}

const FEED_FILE_PATH = path.resolve(process.cwd(), './data/edu-news-feed.json');
const ACTIVE_SEARCH_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
const ALLOWED_NOTICE_CATEGORIES = new Set<SyncedNoticeCategory>([
  'Breaking News',
  'Urgent Notice',
  'Important Notice',
  'Academic Notice',
  'Examination Notice',
  'Admission Notice',
  'Holiday Notice',
]);

let syncInProgress = false;
let schedulerStarted = false;

function ensureStoreDir(): void {
  const dir = path.dirname(FEED_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function readEduNewsStore(): EduNewsStoreState {
  try {
    if (fs.existsSync(FEED_FILE_PATH)) {
      const raw = fs.readFileSync(FEED_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<EduNewsStoreState>;
      return {
        autoSyncEnabled: parsed.autoSyncEnabled ?? true,
        syncIntervalHours:
          typeof parsed.syncIntervalHours === 'number' && parsed.syncIntervalHours >= 1
            ? Math.min(168, parsed.syncIntervalHours)
            : 12,
        lastAutoSyncAt: parsed.lastAutoSyncAt || null,
        lastSyncBySector: parsed.lastSyncBySector || {},
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    }
  } catch (err) {
    console.warn('[edu-news] Failed to read store, using clean default:', err);
  }
  return {
    autoSyncEnabled: true,
    syncIntervalHours: 12,
    lastAutoSyncAt: null,
    lastSyncBySector: {},
    items: [],
  };
}

function writeEduNewsStore(state: EduNewsStoreState): void {
  ensureStoreDir();
  const tmpPath = `${FEED_FILE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, FEED_FILE_PATH);
}

export function hasConfiguredGeminiKey(): boolean {
  const key = SERVER_ENV.geminiApiKey || process.env.GEMINI_API_KEY || '';
  return Boolean(key && key.trim() && key.trim() !== 'MY_GEMINI_API_KEY');
}

export class EduNewsSyncError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'EDU_NEWS_SYNC_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = SERVER_ENV.geminiApiKey || process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim() || apiKey.trim() === 'MY_GEMINI_API_KEY') {
    throw new EduNewsSyncError(
      'GEMINI_API_KEY কনফিগার করা নেই। Settings > Secrets প্যানেলে আপনার Gemini API Key যুক্ত করুন।',
      400,
      'MISSING_API_KEY'
    );
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGeminiFailure(err: unknown): EduNewsSyncError {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return new EduNewsSyncError(
      'GEMINI_API_KEY সঠিক নয়। অনুগ্রহ করে Settings > Secrets প্যানেল থেকে বৈধ API Key যাচাই করুন।',
      400,
      'API_KEY_INVALID'
    );
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return new EduNewsSyncError(
      'Gemini API অ্যাক্সেস অনুমোদিত নয়। Settings > Secrets প্যানেল পরীক্ষা করুন।',
      403,
      'PERMISSION_DENIED'
    );
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return new EduNewsSyncError(
      'Gemini API কোটা বা রেট লিমিট পূর্ণ হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
      429,
      'RATE_LIMITED'
    );
  }
  return new EduNewsSyncError(
    `সর্বশেষ শিক্ষা সংবাদ সার্চে ত্রুটি হয়েছে: ${raw.slice(0, 180)}`,
    502,
    'UPSTREAM_ERROR'
  );
}

function extractJsonArrayFromText(rawText: string): Array<Record<string, unknown>> {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  if (firstBracket === -1 || lastBracket === -1 || lastBracket <= firstBracket) {
    return [];
  }
  const jsonSlice = candidate.slice(firstBracket, lastBracket + 1);
  try {
    const parsed = JSON.parse(jsonSlice);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeTitleFingerprint(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .slice(0, 90);
}

function makeStableItemId(sector: EducationSectorKey, title: string): string {
  return crypto
    .createHash('sha1')
    .update(`${sector}::${normalizeTitleFingerprint(title)}`)
    .digest('hex')
    .slice(0, 14);
}

async function fetchLiveSectorItemsFromWeb(sectorKey: EducationSectorKey): Promise<SyncedEduNewsItem[]> {
  const ai = createGeminiClient();
  const meta = EDUCATION_SECTOR_MAP[sectorKey];
  const todayIso = new Date().toISOString().split('T')[0];

  const prompt = [
    `আজকের তারিখ: ${todayIso}।`,
    `বাংলাদেশের "${meta.label}" বিভাগের (${meta.description}) জন্য Google Search ব্যবহার করে সর্বশেষ, প্রকৃত এবং সবচেয়ে গুরুত্বপূর্ণ ২ থেকে ৩টি শিক্ষা সংবাদ, সরকারি প্রজ্ঞাপন ও ভর্তি/পরীক্ষা/বৃত্তি/এমপিও আপডেট খুঁজে বের করুন।`,
    `অনুসন্ধানের ফোকাস: ${meta.searchQueryFocus}`,
    `শর্তাবলি:`,
    `১. শুধু "${meta.label}" বিভাগের সাথে সরাসরি সম্পর্কিত সর্বশেষ প্রকৃত তথ্য দেবেন। বানানো বা কাল্পনিক কোনো তথ্য দেবেন না।`,
    `২. প্রতিটি খবরের শিরোনাম, সংক্ষিপ্ত সারসংক্ষেপ এবং বিস্তারিত বুলেট-পয়েন্ট বিবরণ সাবলীল ও নির্ভুল বাংলায় লিখবেন।`,
    `৩. আউটপুট অবশ্যই নিচের ফরম্যাটের একটি valid JSON array হিসেবে দেবেন (অতিরিক্ত কথা ছাড়া):`,
    `[`,
    `  {`,
    `    "title": "সংক্ষিপ্ত ও তথ্যসমৃদ্ধ বাংলা শিরোনাম",`,
    `    "summary": "২-৩ বাক্যে মূল সারসংক্ষেপ",`,
    `    "content": "বিস্তারিত তথ্য, সময়সূচি, যোগ্যতা ও নির্দেশনাবলি বুলেট পয়েন্টসহ বাংলায়",`,
    `    "publishedDate": "YYYY-MM-DD",`,
    `    "noticeCategory": "${meta.defaultNoticeCategory}",`,
    `    "isUrgent": true,`,
    `    "isBreakingNews": true,`,
    `    "badgeText": "${meta.shortLabel}"`,
    `  }`,
    `]`,
  ].join('\n');

  let lastErr: EduNewsSyncError | null = null;
  let response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>> | null = null;

  for (const model of ACTIVE_SEARCH_MODELS) {
    try {
      response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an authoritative Bangladeshi Education News & Official Notice Curator. Always use Google Search grounding to retrieve real, up-to-date Bangladeshi education notices, admission circulars, board exam updates, and MPO/NTRCA circulars, and respond strictly as a JSON array in clean Bengali.',
          tools: [{ googleSearch: {} }],
        },
      });
      break;
    } catch (err) {
      const parsed = parseGeminiFailure(err);
      lastErr = parsed;
      if (parsed.code === 'MISSING_API_KEY' || parsed.code === 'API_KEY_INVALID' || parsed.code === 'PERMISSION_DENIED') {
        throw parsed;
      }
    }
  }

  if (!response) {
    throw lastErr || new EduNewsSyncError('সার্চ রেসপন্স পাওয়া যায়নি।', 502);
  }

  const rawText = response.text || '';
  const parsedRows = extractJsonArrayFromText(rawText);

  // Extract grounded source links from Gemini Search Grounding metadata
  const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sourceUrls: GroundedSourceRef[] = [];
  const seenUrls = new Set<string>();
  for (const chunk of rawChunks) {
    const uri = (chunk as { web?: { uri?: string; title?: string } })?.web?.uri;
    const title = (chunk as { web?: { uri?: string; title?: string } })?.web?.title;
    if (uri && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      sourceUrls.push({
        title: (title || 'অফিশিয়াল সূত্র').slice(0, 80),
        url: uri,
      });
    }
    if (sourceUrls.length >= 4) break;
  }

  const nowIso = new Date().toISOString();
  const normalizedItems: SyncedEduNewsItem[] = [];

  for (const row of parsedRows) {
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const content = typeof row.content === 'string' ? row.content.trim() : '';
    const summary =
      typeof row.summary === 'string' && row.summary.trim()
        ? row.summary.trim()
        : content.slice(0, 220);

    if (!title || !content) continue;

    const rawCat = typeof row.noticeCategory === 'string' ? (row.noticeCategory.trim() as SyncedNoticeCategory) : meta.defaultNoticeCategory;
    const noticeCategory = ALLOWED_NOTICE_CATEGORIES.has(rawCat) ? rawCat : meta.defaultNoticeCategory;
    const publishedDate =
      typeof row.publishedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.publishedDate.trim())
        ? row.publishedDate.trim()
        : todayIso;

    normalizedItems.push({
      id: makeStableItemId(sectorKey, title),
      sector: sectorKey,
      title,
      summary,
      content,
      publishedDate,
      author: `${meta.label} অটো-নিউজ ডেস্ক | যোগ বিয়োগ`,
      noticeCategory,
      isUrgent: typeof row.isUrgent === 'boolean' ? row.isUrgent : true,
      isBreakingNews: typeof row.isBreakingNews === 'boolean' ? row.isBreakingNews : true,
      badgeText:
        typeof row.badgeText === 'string' && row.badgeText.trim()
          ? row.badgeText.trim().slice(0, 32)
          : meta.shortLabel,
      priority: row.isUrgent === false ? 'High' : 'Emergency',
      targetAudience: meta.defaultTargetAudience,
      sourceUrls,
      syncedAt: nowIso,
    });
  }

  return normalizedItems;
}

export async function syncEduNewsForSector(sectorInput: string): Promise<{
  sector: EducationSectorKey;
  addedCount: number;
  totalFetched: number;
  store: EduNewsStoreState;
}> {
  const sectorKey = normalizeEducationSector(sectorInput);
  if (!sectorKey) {
    throw new EduNewsSyncError('সঠিক শিক্ষা বিভাগ নির্বাচন করুন।', 400, 'INVALID_SECTOR');
  }

  const fetched = await fetchLiveSectorItemsFromWeb(sectorKey);
  const store = readEduNewsStore();

  const existingFingerprints = new Set(
    store.items.map((item) => `${item.sector}::${normalizeTitleFingerprint(item.title)}`)
  );
  const existingIds = new Set(store.items.map((item) => item.id));

  const newItems = fetched.filter((item) => {
    const fp = `${item.sector}::${normalizeTitleFingerprint(item.title)}`;
    return !existingIds.has(item.id) && !existingFingerprints.has(fp);
  });

  // Merge newly discovered items at top and cap per sector to keep feed crisp
  const combined = [...newItems, ...store.items];
  const perSectorCounts = new Map<string, number>();
  const capped = combined.filter((item) => {
    const count = perSectorCounts.get(item.sector) || 0;
    if (count >= 8) return false;
    perSectorCounts.set(item.sector, count + 1);
    return true;
  });

  const nowIso = new Date().toISOString();
  const nextStore: EduNewsStoreState = {
    ...store,
    lastAutoSyncAt: nowIso,
    lastSyncBySector: {
      ...store.lastSyncBySector,
      [sectorKey]: {
        lastSyncedAt: nowIso,
        addedCount: newItems.length,
      },
    },
    items: capped,
  };
  writeEduNewsStore(nextStore);

  return {
    sector: sectorKey,
    addedCount: newItems.length,
    totalFetched: fetched.length,
    store: nextStore,
  };
}

export async function syncAllEducationSectors(): Promise<{
  totalAdded: number;
  results: Array<{ sector: EducationSectorKey; addedCount: number; error?: string }>;
  store: EduNewsStoreState;
}> {
  if (syncInProgress) {
    throw new EduNewsSyncError(
      'শিক্ষা সংবাদ অটো-সার্চ ইতোমধ্যেই চলছে। অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করুন।',
      409,
      'SYNC_IN_PROGRESS'
    );
  }
  syncInProgress = true;
  try {
    let totalAdded = 0;
    const results: Array<{ sector: EducationSectorKey; addedCount: number; error?: string }> = [];

    for (const sectorMeta of EDUCATION_SECTORS) {
      try {
        const res = await syncEduNewsForSector(sectorMeta.key);
        totalAdded += res.addedCount;
        results.push({ sector: sectorMeta.key, addedCount: res.addedCount });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        const store = readEduNewsStore();
        store.lastSyncBySector[sectorMeta.key] = {
          lastSyncedAt: new Date().toISOString(),
          addedCount: 0,
          lastError: msg,
        };
        writeEduNewsStore(store);
        results.push({ sector: sectorMeta.key, addedCount: 0, error: msg });
        if (
          err instanceof EduNewsSyncError &&
          (err.code === 'MISSING_API_KEY' || err.code === 'API_KEY_INVALID')
        ) {
          throw err;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }

    return {
      totalAdded,
      results,
      store: readEduNewsStore(),
    };
  } finally {
    syncInProgress = false;
  }
}

export function updateEduNewsConfig(updates: {
  autoSyncEnabled?: boolean;
  syncIntervalHours?: number;
}): EduNewsStoreState {
  const store = readEduNewsStore();
  const next: EduNewsStoreState = {
    ...store,
    autoSyncEnabled:
      typeof updates.autoSyncEnabled === 'boolean'
        ? updates.autoSyncEnabled
        : store.autoSyncEnabled,
    syncIntervalHours:
      typeof updates.syncIntervalHours === 'number' && !Number.isNaN(updates.syncIntervalHours)
        ? Math.max(1, Math.min(168, Math.round(updates.syncIntervalHours)))
        : store.syncIntervalHours,
  };
  writeEduNewsStore(next);
  return next;
}

export function deleteSyncedEduNewsItem(id: string): EduNewsStoreState {
  const store = readEduNewsStore();
  const next: EduNewsStoreState = {
    ...store,
    items: store.items.filter((item) => item.id !== id),
  };
  writeEduNewsStore(next);
  return next;
}

async function runScheduledSyncIfDue(): Promise<void> {
  if (syncInProgress || !hasConfiguredGeminiKey()) return;
  const store = readEduNewsStore();
  if (!store.autoSyncEnabled) return;

  const intervalMs = Math.max(1, store.syncIntervalHours) * 60 * 60 * 1000;
  const lastAt = store.lastAutoSyncAt ? Date.parse(store.lastAutoSyncAt) : 0;
  const isDue = store.items.length === 0 || !lastAt || Date.now() - lastAt >= intervalMs;
  if (!isDue) return;

  try {
    const res = await syncAllEducationSectors();
    console.log(`[edu-news] Auto-sync completed. Added ${res.totalAdded} items.`);
  } catch (err) {
    console.warn(
      '[edu-news] Auto-sync skipped/deferred:',
      err instanceof Error ? err.message : err
    );
  }
}

export function startEduNewsAutoSyncScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setTimeout(() => {
    void runScheduledSyncIfDue();
  }, 8000);
  setInterval(() => {
    void runScheduledSyncIfDue();
  }, 30 * 60 * 1000);
}
