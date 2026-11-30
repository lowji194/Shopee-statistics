export interface TempNoteResult {
  ok: true;
  noteUrl: string;
  provider: 'anotepad' | 'dpaste';
}

export interface TempNoteFailure {
  ok: false;
  error: string;
}

const ANOTEPAD_MAX_CHARS = 1_000_000;
const DPASTE_MAX_CHARS = 240_000;
const REQUEST_TIMEOUT_MS = 12_000;

const cachedNotes = new Map<string, TempNoteResult>();

function hashKey(title: string, content: string): string {
  // Fast deterministic key to avoid duplicate uploads on repeated clicks
  let h = 2166136261;
  const sample = `${title}\n${content.length}\n${content.slice(0, 512)}\n${content.slice(-512)}`;
  for (let i = 0; i < sample.length; i++) {
    h ^= sample.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${content.length}:${(h >>> 0).toString(36)}`;
}

async function uploadToAnotepad(title: string, content: string): Promise<string> {
  const cleanTitle = title.replace(/[\r\n]+/g, ' ').trim().slice(0, 190) || 'Shopee Reviews';
  const body = new URLSearchParams({
    notetype: 'PlainText',
    noteaccess: '2',
    notepassword: '',
    notequickedit: 'false',
    notequickeditpassword: '',
    notetitle: cleanTitle,
    notecontent: content.slice(0, ANOTEPAD_MAX_CHARS),
  });

  const res = await fetch('https://anotepad.com/note/create', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`aNotepad HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    status?: string;
    notenumber?: string;
    message?: string;
  };
  if (
    data.status !== 'success' ||
    typeof data.notenumber !== 'string' ||
    !/^[a-z0-9_-]{4,32}$/i.test(data.notenumber)
  ) {
    throw new Error(data.message || 'Invalid aNotepad response');
  }
  return `https://anotepad.com/note/read/${data.notenumber}`;
}

async function uploadToDpaste(content: string): Promise<string> {
  const body = new URLSearchParams({
    content: content.slice(0, DPASTE_MAX_CHARS),
    syntax: 'text',
    expiry_days: '1',
    format: 'url',
  });

  const res = await fetch('https://dpaste.org/api/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`dpaste HTTP ${res.status}`);
  }
  const rawUrl = (await res.text()).trim().replace(/\/+$/, '');
  if (!/^https:\/\/dpaste\.org\/[a-z0-9_-]+$/i.test(rawUrl)) {
    throw new Error('Invalid dpaste response URL');
  }
  return `${rawUrl}/raw`;
}

/**
 * Uploads full review prompt text to a temporary public read-only note so AI
 * assistants can fetch 100% of long review lists without URL length limits.
 */
export async function uploadTempNote(params: {
  title: string;
  content: string;
}): Promise<TempNoteResult | TempNoteFailure> {
  const { title, content } = params;
  const key = hashKey(title, content);
  const existing = cachedNotes.get(key);
  if (existing) return existing;

  const errors: string[] = [];
  try {
    const noteUrl = await uploadToAnotepad(title, content);
    const out: TempNoteResult = { ok: true, noteUrl, provider: 'anotepad' };
    cachedNotes.set(key, out);
    return out;
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  try {
    const noteUrl = await uploadToDpaste(content);
    const out: TempNoteResult = { ok: true, noteUrl, provider: 'dpaste' };
    cachedNotes.set(key, out);
    return out;
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  return { ok: false, error: errors.join('; ') };
}
