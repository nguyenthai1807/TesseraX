// Client cho POST /api/chat (SSE). Định dạng sự kiện: docs/hop-dong-sse.md

export const STATUSES = ['answered', 'refused_out_of_scope', 'refused_safety', 'rate_limited', 'error'];

/** Tách luồng byte thành sự kiện SSE. Chịu được chunk cắt giữa dòng hoặc giữa một ký tự tiếng Việt. */
export async function* parseSSE(stream, onChunk) {
  const reader = stream.getReader(); const dec = new TextDecoder();
  let buf = '', ev = '', data = [];
  try {
    for (;;) {
      const { value, done } = await reader.read(); onChunk?.();
      buf += done ? dec.decode() : dec.decode(value, { stream: true });
      let m;
      while ((m = /\r\n|\n|\r(?!$)/.exec(buf))) {
        const line = buf.slice(0, m.index); buf = buf.slice(m.index + m[0].length);
        if (line === '') { if (data.length) yield { event: ev || 'message', data: data.join('\n') }; ev = ''; data = []; }
        else if (line.startsWith('event:')) ev = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (done) return;
    }
  } finally { reader.cancel().catch(() => {}); }
}

export function createHttpAdapter({ url = '/api/chat', feedbackUrl = null, headers = {}, credentials = 'same-origin', idleTimeoutMs = 30000 } = {}) {
  return {
    isMock: false,
    async *send({ messages, context, images, signal }) {
      const ctl = new AbortController(); let timedOut = false, timer;
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctl.abort(); }, idleTimeoutMs); };
      const stop = () => ctl.abort();
      signal?.addEventListener('abort', stop, { once: true });
      if (signal?.aborted) stop();
      try {
        arm();
        const res = await fetch(url, {
          method: 'POST', credentials, signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...headers },
          body: JSON.stringify({ messages, context, ...(images?.length && { images }) }),
        });
        if (res.status === 429) {
          yield { type: 'status', status: 'rate_limited', retryAfter: Number(res.headers.get('Retry-After')) || 30 };
          return;
        }
        if (!res.ok || !res.body || !(res.headers.get('Content-Type') || '').includes('text/event-stream')) {
          yield { type: 'status', status: 'error', reason: 'server' }; return;
        }
        let finished = false;
        for await (const { event, data } of parseSSE(res.body, arm)) {
          let d; try { d = JSON.parse(data); } catch { continue; }
          if (event === 'status' && STATUSES.includes(d.status)) yield { type: 'status', status: d.status, retryAfter: Number(d.retry_after) || undefined, reason: 'server' };
          else if (event === 'token' && typeof d.text === 'string') yield { type: 'token', text: d.text };
          else if (event === 'done') { finished = true; yield { type: 'done', ...d }; break; }
        }
        if (!finished) yield { type: 'status', status: 'error', reason: 'interrupted' };
      } catch (e) {
        if (signal?.aborted) return;
        yield { type: 'status', status: 'error', reason: timedOut ? 'timeout' : 'network' };
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
    },
    async feedback({ messageId, value }) {
      if (!feedbackUrl) return;
      await fetch(feedbackUrl, { method: 'POST', credentials, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ message_id: messageId, value }) });
    },
  };
}
