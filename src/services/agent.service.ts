/**
 * Client for the Retail AI Agent server (runs next to posserver on this PC).
 *
 * It authenticates with the same login token the POS uses, so roles come from
 * the POS: only an ADMIN can approve purchase orders. No AI keys live here.
 */

const STORAGE_KEY = 'pos_agent_url';

export function getAgentUrl(): string {
    return (
        localStorage.getItem(STORAGE_KEY) ||
        (import.meta.env.VITE_AGENT_URL as string | undefined) ||
        'http://127.0.0.1:8787'
    ).replace(/\/$/, '');
}

export function setAgentUrl(url: string) {
    if (url.trim()) localStorage.setItem(STORAGE_KEY, url.trim());
    else localStorage.removeItem(STORAGE_KEY);
}

export interface AgentStep {
    tool: string;
    label: string;
    ok: boolean;
    durationMs: number;
    error?: string;
}

export interface AgentToolResult {
    tool: string;
    callId: string;
    ok: boolean;
    output: any;
}

export interface AgentChatResponse {
    conversationId: string;
    reply: string;
    steps: AgentStep[];
    toolResults: AgentToolResult[];
    usage: { inputTokens: number; outputTokens: number };
    model: string;
}

export type ApprovalStatus = 'pending' | 'executing' | 'executed' | 'failed' | 'rejected' | 'expired';

export interface AgentApproval {
    id: string;
    action: string;
    summary: string;
    status: ApprovalStatus;
    createdAt: string;
    expiresAt: string;
    decidedBy?: string;
    result?: { purchaseOrderId?: string };
    error?: string;
    payload?: { draft?: { supplierName: string; totalMinor: number; lines: { name: string; quantity: number; lineTotalMinor: number }[] } };
}

export class AgentError extends Error {
    constructor(message: string, readonly status: number) {
        super(message);
        this.name = 'AgentError';
    }
}

async function request<T>(token: string | null, path: string, init: RequestInit = {}, timeoutMs = 60_000): Promise<T> {
    let res: Response;
    try {
        res = await fetch(`${getAgentUrl()}${path}`, {
            ...init,
            headers: {
                'content-type': 'application/json',
                ...(token ? { authorization: `Bearer ${token}` } : {}),
                ...(init.headers ?? {}),
            },
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch {
        throw new AgentError('The AI assistant service is not reachable on this computer.', 0);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
        const msg =
            res.status === 401 ? 'Your session is not accepted by the assistant. Please log in again.'
                : res.status === 403 ? 'Only an admin can do this.'
                    : res.status === 429 ? 'Too many requests. Please wait a moment.'
                        : body.message || body.error || `Assistant error (HTTP ${res.status})`;
        throw new AgentError(msg, res.status);
    }
    return body as T;
}

export const agentService = {
    health: () => request<{ ok: boolean; llm: string }>(null, '/health', {}, 5_000),
    chat: (token: string | null, message: string, conversationId?: string) =>
        request<AgentChatResponse>(token, '/v1/chat', { method: 'POST', body: JSON.stringify({ message, conversationId }) }),
    approvals: (token: string | null, status?: ApprovalStatus) =>
        request<{ approvals: AgentApproval[] }>(token, `/v1/approvals${status ? `?status=${status}` : ''}`),
    approve: (token: string | null, id: string) =>
        request<{ approval: AgentApproval }>(token, `/v1/approvals/${encodeURIComponent(id)}/approve`, { method: 'POST', body: '{}' }),
    reject: (token: string | null, id: string) =>
        request<{ approval: AgentApproval }>(token, `/v1/approvals/${encodeURIComponent(id)}/reject`, { method: 'POST', body: '{}' }),
};
