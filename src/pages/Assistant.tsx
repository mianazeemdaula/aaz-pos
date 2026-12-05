import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
    Sparkles, Send, Loader2, CheckCircle2, XCircle, RefreshCw, ClipboardCheck, Trash2, Settings2, PlugZap,
} from 'lucide-react';
import { useAuth } from '../contexts';
import { Badge, Button, Card, ConfirmDialog } from '../components/ui';
import {
    agentService, getAgentUrl, setAgentUrl, AgentError,
    type AgentApproval, type AgentChatResponse,
} from '../services/agent.service';
import { buildCards, parseReply, type Inline, type PoDraftCard } from '../utils/agentDisplay';

type Msg =
    | { id: string; role: 'user'; text: string }
    | { id: string; role: 'assistant'; res: AgentChatResponse }
    | { id: string; role: 'error'; text: string };

const SUGGESTIONS = [
    "Today's sales report",
    'Aaj ka munafa kitna hai aur kal se compare karo',
    'Which products are low on stock?',
    'Prepare purchase orders for low-stock products',
];

const uid = () => Math.random().toString(36).slice(2);
const storageKey = (userId?: number) => `pos_agent_chat_${userId ?? 'anon'}`;

function InlineText({ parts }: { parts: Inline[] }) {
    return <>{parts.map((p, i) => (p.bold ? <strong key={i} className="font-semibold text-gray-900 dark:text-gray-100">{p.text}</strong> : <span key={i}>{p.text}</span>))}</>;
}

function Reply({ text }: { text: string }) {
    const blocks = useMemo(() => parseReply(text), [text]);
    return (
        <div className="space-y-1.5 text-[13px] leading-relaxed text-gray-700 dark:text-gray-300">
            {blocks.map((b, i) =>
                b.kind === 'rule' ? <hr key={i} className="border-gray-200 dark:border-gray-750" />
                    : b.kind === 'heading' ? <p key={i} className="pt-1 font-semibold text-gray-900 dark:text-gray-100"><InlineText parts={b.parts} /></p>
                        : b.kind === 'bullet' ? <p key={i} className="flex gap-2 pl-1"><span className="text-gray-400">•</span><span><InlineText parts={b.parts} /></span></p>
                            : <p key={i}><InlineText parts={b.parts} /></p>,
            )}
        </div>
    );
}

const statusVariant = (s: string) =>
    s === 'executed' ? 'success' : s === 'pending' ? 'warning' : s === 'failed' ? 'danger' : 'default';
const statusLabel = (s: string) =>
    ({ executed: 'Submitted', pending: 'Awaiting approval', failed: 'Failed', rejected: 'Rejected', expired: 'Expired', executing: 'Submitting…', submission_not_supported: 'Manual order' } as Record<string, string>)[s] ?? s;

export function Assistant() {
    const { user, token } = useAuth();
    const isAdmin = user?.role === 'ADMIN';
    const [messages, setMessages] = useState<Msg[]>(() => {
        try { return JSON.parse(sessionStorage.getItem(storageKey(user?.id)) ?? '{}').messages ?? []; } catch { return []; }
    });
    const [conversationId, setConversationId] = useState<string | undefined>(() => {
        try { return JSON.parse(sessionStorage.getItem(storageKey(user?.id)) ?? '{}').conversationId; } catch { return undefined; }
    });
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [online, setOnline] = useState<boolean | null>(null);
    const [model, setModel] = useState('');
    const [approvals, setApprovals] = useState<AgentApproval[]>([]);
    const [statusById, setStatusById] = useState<Record<string, { status: string; note?: string }>>({});
    const [confirm, setConfirm] = useState<{ id: string; summary: string; action: 'approve' | 'reject' } | null>(null);
    const [deciding, setDeciding] = useState<string | null>(null);
    const [showSettings, setShowSettings] = useState(false);
    const [urlDraft, setUrlDraft] = useState(getAgentUrl());
    const endRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        sessionStorage.setItem(storageKey(user?.id), JSON.stringify({ messages: messages.slice(-30), conversationId }));
    }, [messages, conversationId, user?.id]);

    useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);

    const checkHealth = useCallback(async () => {
        try {
            const h = await agentService.health();
            setOnline(h.ok);
            setModel(h.llm);
        } catch {
            setOnline(false);
        }
    }, []);

    const loadApprovals = useCallback(async () => {
        try {
            const { approvals } = await agentService.approvals(token, 'pending');
            setApprovals(approvals);
        } catch {
            // shown via the online badge / chat errors
        }
    }, [token]);

    useEffect(() => {
        void checkHealth().then(loadApprovals);
    }, [checkHealth, loadApprovals]);

    const send = useCallback(async (text: string) => {
        const message = text.trim();
        if (!message || busy) return;
        setInput('');
        setMessages((m) => [...m, { id: uid(), role: 'user', text: message }]);
        setBusy(true);
        try {
            const res = await agentService.chat(token, message, conversationId);
            setConversationId(res.conversationId);
            setMessages((m) => [...m, { id: uid(), role: 'assistant', res }]);
            setOnline(true);
            if (res.toolResults.some((r) => r.tool === 'create_purchase_order_drafts')) void loadApprovals();
        } catch (e) {
            const err = e instanceof AgentError ? e : new AgentError(String(e), 0);
            if (err.status === 0) setOnline(false);
            setMessages((m) => [...m, { id: uid(), role: 'error', text: err.message }]);
        } finally {
            setBusy(false);
            setTimeout(() => inputRef.current?.focus(), 0);
        }
    }, [busy, token, conversationId, loadApprovals]);

    const decide = useCallback(async () => {
        if (!confirm) return;
        const { id, action } = confirm;
        setConfirm(null);
        setDeciding(id);
        try {
            const { approval } = action === 'approve' ? await agentService.approve(token, id) : await agentService.reject(token, id);
            setStatusById((s) => ({
                ...s,
                [id]: {
                    status: approval.status,
                    note: approval.result?.purchaseOrderId
                        ? `Saved as held purchase ${approval.result.purchaseOrderId}`
                        : approval.error,
                },
            }));
        } catch (e) {
            setStatusById((s) => ({ ...s, [id]: { status: 'pending', note: e instanceof Error ? e.message : String(e) } }));
        } finally {
            setDeciding(null);
            void loadApprovals();
        }
    }, [confirm, token, loadApprovals]);

    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send(input);
        }
    };

    const clearChat = () => {
        setMessages([]);
        setConversationId(undefined);
    };

    const DraftCard = ({ d }: { d: PoDraftCard }) => {
        const local = d.approvalId ? statusById[d.approvalId] : undefined;
        const status = local?.status ?? d.approvalStatus;
        return (
            <div className="rounded-md border border-gray-200 dark:border-gray-750">
                <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 dark:border-gray-800">
                    <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-gray-900 dark:text-gray-100">{d.supplier}</p>
                        <p className="text-xs text-gray-500">{d.lines.length} item(s) · <span className="font-medium tabular-nums text-gray-700 dark:text-gray-300">{d.total}</span></p>
                    </div>
                    <Badge variant={statusVariant(status)} dot>{statusLabel(status)}</Badge>
                </div>
                <table className="w-full text-xs tabular-nums">
                    <tbody>
                        {d.lines.map((l, i) => (
                            <tr key={i} className="border-b border-gray-50 last:border-0 dark:border-gray-800/60">
                                <td className="px-3 py-1 text-gray-700 dark:text-gray-300">{l.name}</td>
                                <td className="px-3 py-1 text-right text-gray-500">× {l.quantity}</td>
                                <td className="px-3 py-1 text-right text-gray-700 dark:text-gray-300">{l.lineTotal}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {d.approvalId && status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-3 py-2 dark:border-gray-800">
                        {isAdmin ? (
                            <>
                                <Button size="sm" disabled={deciding === d.approvalId} icon={deciding === d.approvalId ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                                    onClick={() => setConfirm({ id: d.approvalId!, summary: `${d.supplier} — ${d.total}`, action: 'approve' })}>
                                    Approve
                                </Button>
                                <Button size="sm" variant="secondary" disabled={deciding === d.approvalId}
                                    onClick={() => setConfirm({ id: d.approvalId!, summary: `${d.supplier} — ${d.total}`, action: 'reject' })}>
                                    Reject
                                </Button>
                            </>
                        ) : (
                            <span className="text-xs text-gray-500">An admin must approve this order.</span>
                        )}
                        {local?.note && <span className="text-xs text-red-600 dark:text-red-400">{local.note}</span>}
                    </div>
                )}
                {status === 'executed' && (
                    <p className="border-t border-gray-100 px-3 py-2 text-xs text-green-700 dark:border-gray-800 dark:text-green-500">
                        {local?.note ?? 'Submitted'} — open it from <Link to="/purchase" className="underline">New Purchase</Link> (F9) when the goods arrive.
                    </p>
                )}
            </div>
        );
    };

    return (
        <div className="flex h-[calc(100vh-7rem)] min-h-[480px] gap-3">
            {/* Chat */}
            <div className="flex min-w-0 flex-1 flex-col rounded-lg border border-gray-200 bg-white dark:border-gray-750 dark:bg-gray-900">
                <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-2.5 dark:border-gray-750">
                    <Sparkles size={16} className="text-primary-600" />
                    <h1 className="text-[15px] font-semibold tracking-tight text-gray-900 dark:text-gray-100">AI Assistant</h1>
                    {online === null ? <Badge size="sm">Checking…</Badge>
                        : online ? <Badge size="sm" variant="success" dot>Online</Badge>
                            : <Badge size="sm" variant="danger" dot>Offline</Badge>}
                    {online && model && <span className="hidden text-[11px] text-gray-400 sm:inline">{model}</span>}
                    <div className="ml-auto flex items-center gap-1">
                        <Button size="sm" variant="ghost" icon={<Settings2 size={13} />} onClick={() => setShowSettings((v) => !v)} title="Assistant connection">Connection</Button>
                        {messages.length > 0 && <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={clearChat}>New chat</Button>}
                    </div>
                </div>

                {showSettings && (
                    <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-gray-50 px-4 py-2 text-xs dark:border-gray-750 dark:bg-gray-800">
                        <label className="text-gray-500" htmlFor="agent-url">Assistant service URL</label>
                        <input id="agent-url" value={urlDraft} onChange={(e) => setUrlDraft(e.target.value)}
                            className="h-7 w-64 rounded-md border border-gray-300 bg-white px-2 text-xs dark:border-gray-700 dark:bg-gray-800" />
                        <Button size="sm" onClick={() => { setAgentUrl(urlDraft); setUrlDraft(getAgentUrl()); void checkHealth().then(loadApprovals); }}>Save & test</Button>
                    </div>
                )}

                <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                    {online === false && messages.length === 0 && (
                        <Card className="mx-auto max-w-lg text-center" padding="lg">
                            <PlugZap size={22} className="mx-auto mb-2 text-gray-400" />
                            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">The assistant service is not running</p>
                            <p className="mt-1 text-xs text-gray-500">Start the Retail AI Agent on this computer (<code>start-agent.bat</code>), then press retry. Expected at <code>{getAgentUrl()}</code>.</p>
                            <Button className="mt-3" size="sm" variant="secondary" icon={<RefreshCw size={12} />} onClick={() => void checkHealth().then(loadApprovals)}>Retry</Button>
                        </Card>
                    )}

                    {messages.length === 0 && online !== false && (
                        <div className="mx-auto max-w-xl pt-8 text-center">
                            <Sparkles size={26} className="mx-auto mb-2 text-primary-600" />
                            <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Ask about sales, profit, stock and purchasing</p>
                            <p className="mt-1 text-xs text-gray-500">English, Urdu or Roman Urdu. Figures come straight from your POS; purchase orders always wait for an admin's approval.</p>
                            <div className="mt-4 flex flex-wrap justify-center gap-2">
                                {SUGGESTIONS.map((s) => (
                                    <button key={s} onClick={() => void send(s)} disabled={busy}
                                        className="rounded-full border border-gray-200 px-3 py-1.5 text-xs text-gray-700 transition-colors hover:border-primary-600 hover:text-primary-700 dark:border-gray-700 dark:text-gray-300 dark:hover:text-primary-400">
                                        {s}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {messages.map((m) => {
                        if (m.role === 'user')
                            return (
                                <div key={m.id} className="flex justify-end">
                                    <div className="max-w-[75%] whitespace-pre-wrap rounded-lg bg-primary-600 px-3 py-2 text-[13px] text-white">{m.text}</div>
                                </div>
                            );
                        if (m.role === 'error')
                            return (
                                <div key={m.id} className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-600/30 dark:bg-red-600/10 dark:text-red-400">
                                    <XCircle size={14} className="mt-0.5 shrink-0" /> {m.text}
                                </div>
                            );
                        const cards = buildCards(m.res.toolResults);
                        return (
                            <div key={m.id} className="max-w-[92%] space-y-3">
                                {m.res.steps.length > 0 && (
                                    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500">
                                        {m.res.steps.map((s, i) => (
                                            <li key={i} className="flex items-center gap-1">
                                                {s.ok ? <CheckCircle2 size={11} className="text-green-600" /> : <XCircle size={11} className="text-red-500" />}
                                                {s.label}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {cards.kpis.length > 0 && (
                                    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                                        {cards.kpis.map((k) => (
                                            <div key={k.label} className="rounded-md border border-gray-200 px-3 py-2 dark:border-gray-750">
                                                <p className="truncate text-[11px] text-gray-500">{k.label}</p>
                                                <p className="text-base font-semibold tabular-nums text-gray-900 dark:text-gray-100">{k.value}</p>
                                                {k.hint && <p className="truncate text-[11px] text-gray-400">{k.hint}</p>}
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <Reply text={m.res.reply} />
                                {cards.lowStock.length > 0 && cards.drafts.length === 0 && (
                                    <div className="overflow-hidden rounded-md border border-gray-200 dark:border-gray-750">
                                        <table className="w-full text-xs tabular-nums">
                                            <thead><tr className="bg-gray-50 text-left text-gray-500 dark:bg-gray-800">
                                                <th className="px-3 py-1.5 font-medium">Product</th><th className="px-3 py-1.5 text-right font-medium">Stock</th>
                                                <th className="px-3 py-1.5 text-right font-medium">Reorder at</th><th className="px-3 py-1.5 text-right font-medium">Suggested</th>
                                                <th className="px-3 py-1.5 font-medium">Supplier</th>
                                            </tr></thead>
                                            <tbody>
                                                {cards.lowStock.slice(0, 15).map((p, i) => (
                                                    <tr key={i} className="border-t border-gray-100 dark:border-gray-800">
                                                        <td className="px-3 py-1 text-gray-700 dark:text-gray-300">{p.name}</td>
                                                        <td className={clsx('px-3 py-1 text-right', p.stock <= 0 ? 'text-red-600' : 'text-gray-700 dark:text-gray-300')}>{p.stock}</td>
                                                        <td className="px-3 py-1 text-right text-gray-500">{p.reorderLevel}</td>
                                                        <td className="px-3 py-1 text-right text-gray-700 dark:text-gray-300">{p.recommendedOrderQty}</td>
                                                        <td className="px-3 py-1 text-gray-500">{p.supplier ?? '—'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        {cards.lowStock.length > 15 && <p className="border-t border-gray-100 px-3 py-1.5 text-[11px] text-gray-400 dark:border-gray-800">+ {cards.lowStock.length - 15} more</p>}
                                    </div>
                                )}
                                {cards.drafts.length > 0 && (
                                    <div className="grid gap-2 lg:grid-cols-2">
                                        {cards.drafts.map((d) => <DraftCard key={d.draftId} d={d} />)}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {busy && (
                        <div className="flex items-center gap-2 text-xs text-gray-500">
                            <Loader2 size={14} className="animate-spin text-primary-600" /> Working on it…
                        </div>
                    )}
                    <div ref={endRef} />
                </div>

                <div className="border-t border-gray-200 p-3 dark:border-gray-750">
                    <div className="flex items-end gap-2">
                        <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown}
                            rows={1} maxLength={2000} placeholder="Ask about sales, profit, stock, suppliers…  (Enter to send, Shift+Enter for a new line)"
                            className="max-h-32 min-h-[38px] flex-1 resize-none rounded-md border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 placeholder:text-gray-400 focus:border-primary-600 focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100" />
                        <Button size="lg" disabled={busy || !input.trim()} onClick={() => void send(input)}
                            icon={busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}>Send</Button>
                    </div>
                </div>
            </div>

            {/* Pending approvals */}
            <aside className="hidden w-72 shrink-0 flex-col rounded-lg border border-gray-200 bg-white dark:border-gray-750 dark:bg-gray-900 xl:flex">
                <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2.5 dark:border-gray-750">
                    <ClipboardCheck size={14} className="text-gray-500" />
                    <p className="text-[13px] font-semibold text-gray-900 dark:text-gray-100">Pending approvals</p>
                    {approvals.length > 0 && <Badge size="sm" variant="warning">{approvals.length}</Badge>}
                    <button onClick={() => void loadApprovals()} className="ml-auto rounded p-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200" title="Refresh"><RefreshCw size={13} /></button>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                    {approvals.length === 0 && <p className="py-6 text-center text-xs text-gray-400">Nothing waiting for approval.</p>}
                    {approvals.map((a) => (
                        <div key={a.id} className="rounded-md border border-gray-200 p-2.5 dark:border-gray-750">
                            <p className="text-xs text-gray-700 dark:text-gray-300">{a.summary}</p>
                            <p className="mt-0.5 text-[11px] text-gray-400">{new Date(a.createdAt).toLocaleString()}</p>
                            {isAdmin ? (
                                <div className="mt-2 flex gap-1.5">
                                    <Button size="sm" disabled={deciding === a.id} onClick={() => setConfirm({ id: a.id, summary: a.summary, action: 'approve' })}>Approve</Button>
                                    <Button size="sm" variant="secondary" disabled={deciding === a.id} onClick={() => setConfirm({ id: a.id, summary: a.summary, action: 'reject' })}>Reject</Button>
                                </div>
                            ) : <p className="mt-1.5 text-[11px] text-gray-500">Waiting for an admin.</p>}
                            {statusById[a.id]?.note && <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{statusById[a.id]!.note}</p>}
                        </div>
                    ))}
                </div>
            </aside>

            <ConfirmDialog
                open={!!confirm}
                title={confirm?.action === 'approve' ? 'Approve purchase order' : 'Reject purchase order'}
                message={confirm?.action === 'approve'
                    ? <><span className="block font-medium text-gray-900 dark:text-gray-100">{confirm.summary}</span><span className="mt-1 block">It will be saved as a Held Purchase. Stock and accounts change only when you complete it on the purchase screen.</span></>
                    : `Reject ${confirm?.summary ?? ''}?`}
                variant={confirm?.action === 'reject' ? 'danger' : 'default'}
                confirmLabel={confirm?.action === 'approve' ? 'Approve' : 'Reject'}
                onConfirm={() => void decide()}
                onCancel={() => setConfirm(null)}
            />
        </div>
    );
}
