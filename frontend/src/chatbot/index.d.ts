export type Screen = 'nhap-don' | 'ke-hoach' | 'so-do';
export type Mode = 'ALL_ONE_WAY' | 'SET_ONE_WAY' | 'FREE_180';
export type Status = 'answered' | 'refused_out_of_scope' | 'refused_safety' | 'rate_limited' | 'error';
export interface GuideStep { target: string; text: string }
export type ChatEvent =
  | { type: 'status'; status: Status; retryAfter?: number; reason?: 'server' | 'network' | 'timeout' | 'interrupted' }
  | { type: 'token'; text: string }
  | { type: 'done'; message_id?: string; is_ai_generated?: boolean; scope_version?: string; model_notice?: string; sources?: { title: string }[]; guide?: GuideStep[]; figure?: 'huong' | 'lop' | 'hieusuat'; suggestions?: string[]; pin?: boolean };
export interface ChatAdapter {
  isMock: boolean;
  send(req: { messages: { role: 'user' | 'assistant'; content: string }[]; context: { screen?: Screen; lang?: 'en'; mode?: Mode; error_codes?: string[] }; images?: { media_type: string; data: string }[]; signal: AbortSignal }): AsyncIterable<ChatEvent>;
  feedback(v: { messageId?: string; value: 'up' | 'down' | null }): Promise<void>;
}
export class TxChat extends HTMLElement {
  adapter: ChatAdapter; screen: Screen; allowedHosts: string[]; readonly isOpen: boolean;
  /** lang attribute: 'en' for English, anything else for Vietnamese. Each language keeps its own conversation. */
  lang: string;
  get context(): { screen?: Screen; lang?: 'en'; mode?: Mode; error_codes?: string[] };
  set context(c: { mode?: Mode; errorCodes?: string[] });
  set guideTargets(t: Record<string, { screen?: Screen; el: () => Element | null }>);
  set navigate(fn: (screen: Screen) => void);
  open(): void; close(): void; stop(): void; clear(): void;
  ask(question: string, imageDataUrl?: string): Promise<void>; attach(file: File): Promise<void>; explainError(code: 'MISSING_PIECE' | 'OVERLAP' | 'OUT_OF_FABRIC' | 'BAD_FILE'): Promise<void>;
}
export function createHttpAdapter(o?: { url?: string; feedbackUrl?: string | null; headers?: Record<string, string>; credentials?: RequestCredentials; idleTimeoutMs?: number }): ChatAdapter;
export function createMockAdapter(o?: { thinkMs?: number; tokenMs?: number; scenario?: null | 'rate_limited' | 'error' | 'network' | 'cut' }): ChatAdapter & { scenario: string | null };
declare global { interface HTMLElementTagNameMap { 'tx-chat': TxChat } }
