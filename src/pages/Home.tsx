import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowRight, Check, ChevronDown, Menu, X, ScanLine, Boxes, BookOpenCheck, ReceiptText, WifiOff,
    Languages, ShieldCheck, Printer, Users, BarChart3, Gift, ClipboardCheck, CalendarClock, Undo2,
    Ticket, Wallet, Store, Shirt, Smartphone, Pill, Sparkles, Gem, Cake, Wrench, BookOpen, Armchair,
    Cog, Footprints, Phone, Mail, Globe,
} from 'lucide-react';
import { AppLogo, APP_NAME } from '../components/ui/AppLogo';

const WHATSAPP = 'https://wa.me/923007395147';
const DEMO_LINK = `${WHATSAPP}?text=${encodeURIComponent('Hi, I would like a demo of Aazify POS.')}`;

const NAV = [
    { href: '#features', label: 'Features' },
    { href: '#businesses', label: 'Who it’s for' },
    { href: '#pricing', label: 'Pricing' },
    { href: '#faq', label: 'FAQ' },
];

/** Three jobs a shop does every day; each pillar lists what the app really does for it. */
const PILLARS = [
    {
        icon: ScanLine,
        title: 'Sell faster at the counter',
        desc: 'A till built for queues: scan, take payment and print in seconds.',
        points: ['Barcode scanning with pack sizes', 'Split payments: cash, card, wallets', 'Hold and resume bills', 'Returns and exchanges'],
    },
    {
        icon: Boxes,
        title: 'Know your stock',
        desc: 'Every sale, purchase and return moves stock, and you can see why.',
        points: ['Variants, brands and categories', 'Low and negative stock alerts', 'Physical stock counts with variance', 'Barcode label printing'],
    },
    {
        icon: BookOpenCheck,
        title: 'Keep the books straight',
        desc: 'Credit, payments and expenses land in the right ledger automatically.',
        points: ['Customer and supplier ledgers', 'Credit limits and due recovery', 'Expenses, accounts and transfers', 'Daily, sales and profit reports'],
    },
];

const EXTRAS = [
    { icon: ShieldCheck, title: 'FBR integration', desc: 'Fiscal invoice numbers and QR codes on every bill.' },
    { icon: Languages, title: 'Urdu & English receipts', desc: 'Print each bill in the language your customers read.' },
    { icon: Gift, title: 'Loyalty rewards', desc: 'Reward repeat customers every N visits or rupees spent.' },
    { icon: Ticket, title: 'Coupons & promotions', desc: 'Discount codes, bundle offers and lucky draws.' },
    { icon: CalendarClock, title: 'Advance bookings', desc: 'Take deposits on orders and deliver later.' },
    { icon: Users, title: 'Staff & permissions', desc: 'Roles for owners, managers and cashiers, plus payroll.' },
    { icon: ClipboardCheck, title: 'Stock audits', desc: 'Count shelves, review variances, post them in one step.' },
    { icon: Undo2, title: 'Purchase returns', desc: 'Send stock back to suppliers with the ledger updated.' },
    { icon: BarChart3, title: 'PDF reports', desc: 'Sales, stock, balances and loyalty, ready to print.' },
];

const BUSINESSES = [
    { name: 'General stores & marts', icon: Store },
    { name: 'Pharmacies', icon: Pill },
    { name: 'Garments & boutiques', icon: Shirt },
    { name: 'Mobile & electronics', icon: Smartphone },
    { name: 'Cosmetics & beauty', icon: Sparkles },
    { name: 'Shoe stores', icon: Footprints },
    { name: 'Jewellers', icon: Gem },
    { name: 'Bakeries & sweets', icon: Cake },
    { name: 'Hardware & sanitary', icon: Wrench },
    { name: 'Books & stationery', icon: BookOpen },
    { name: 'Furniture', icon: Armchair },
    { name: 'Spare parts', icon: Cog },
];

/** The one plan: a one-time license per branch, plus an optional yearly support & updates fee. */
const PLAN = {
    price: '35,000',
    period: 'one-time, per branch',
    support: 'Support & updates: Rs 10,000 / year',
    desc: 'Runs on your shop’s own computer. No internet needed to sell.',
    features: [
        'Single branch deployment',
        'Local database, works without internet',
        'Thermal receipt & invoice printing',
        'Sales & inventory tracking',
        'Customer & supplier ledgers',
        'Lifetime software usage license',
    ],
};

const FAQS = [
    {
        q: 'Does it work without internet?',
        a: 'Yes. Aazify POS runs entirely on your shop’s computer, so billing never stops when the connection does.',
    },
    {
        q: 'Is it FBR compliant?',
        a: 'Aazify POS connects to the FBR fiscal gateway and prints the FBR invoice number and QR code on each receipt.',
    },
    {
        q: 'What hardware do I need?',
        a: 'A Windows computer, a 58mm or 80mm thermal receipt printer and a barcode scanner.',
    },
    {
        q: 'Can my staff use it with limited access?',
        a: 'Yes. Give each user a role and choose exactly which screens they can view, edit or delete.',
    },
    {
        q: 'How is my data backed up?',
        a: 'You can take a full database backup from Settings at any time and keep a copy on a USB drive or another computer.',
    },
    {
        q: 'How do I get started?',
        a: 'Message us on WhatsApp. We will show you a live demo, install the software and help set up your products.',
    },
];

const SOCIALS = [
    { label: 'Facebook', href: 'https://www.facebook.com/aazify', path: 'M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z' },
    { label: 'Instagram', href: 'https://www.instagram.com/aazify_', path: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3H7zm5 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm5.5-4a1 1 0 1 1 0 2 1 1 0 0 1 0-2z' },
    { label: 'YouTube', href: 'https://www.youtube.com/@aazify.official', path: 'M23.498 6.163a3.003 3.003 0 0 0-2.11-2.108C19.53 3.5 12 3.5 12 3.5s-7.53 0-9.388.555A3.003 3.003 0 0 0 .502 6.163C0 8.07 0 12 0 12s0 3.93.502 5.837a3.003 3.003 0 0 0 2.11 2.108C4.47 20.5 12 20.5 12 20.5s7.53 0 9.388-.555a3.003 3.003 0 0 0 2.11-2.108C24 15.93 24 12 24 12s0-3.93-.502-5.837zM9.545 15.568V8.432L15.818 12l-6.273 3.568z' },
    { label: 'TikTok', href: 'https://www.tiktok.com/@aazify', path: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z' },
    { label: 'Pinterest', href: 'https://www.pinterest.com/aazifycom/', path: 'M12 2C6.48 2 2 6.48 2 12c0 4.24 2.64 7.86 6.36 9.32-.09-.79-.17-2 .03-2.86l1.24-5.25s-.32-.63-.32-1.57c0-1.47.85-2.57 1.92-2.57.9 0 1.34.68 1.34 1.49 0 .91-.58 2.27-.88 3.53-.25 1.05.53 1.91 1.57 1.91 1.88 0 3.33-1.98 3.33-4.85 0-2.53-1.82-4.3-4.42-4.3-3.01 0-4.78 2.26-4.78 4.6 0 .91.35 1.89.79 2.42.09.1.1.2.07.3l-.29 1.2c-.05.19-.15.23-.35.14-1.31-.61-2.13-2.53-2.13-4.07 0-3.31 2.41-6.36 6.94-6.36 3.64 0 6.48 2.6 6.48 6.07 0 3.62-2.28 6.54-5.45 6.54-1.06 0-2.07-.55-2.41-1.21l-.66 2.5c-.24.91-.88 2.05-1.31 2.75.99.3 2.03.47 3.12.47 5.52 0 10-4.48 10-10S17.52 2 12 2z' },
];

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600';
const btnPrimary = `inline-flex items-center justify-center gap-2 rounded-lg bg-primary-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-700 ${focusRing}`;
const btnSecondary = `inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-50 ${focusRing}`;

function SectionHeading({ eyebrow, title, desc }: { eyebrow: string; title: string; desc?: string }) {
    return (
        <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-primary-600">{eyebrow}</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
            {desc && <p className="mt-4 text-base leading-relaxed text-slate-600">{desc}</p>}
        </div>
    );
}

/** A drawn (not screenshotted) till, so the hero shows the product without a stale image. */
function TillPreview() {
    const lines = [
        ['Lemon Max Liquid 475ml', 2, 285],
        ['Pepsi 1.5L', 3, 180],
        ['Dettol Soap 115g', 4, 120],
        ['Nestlé Milkpak 1L', 2, 310],
    ] as const;
    const subtotal = lines.reduce((s, [, q, p]) => s + q * p, 0);
    const discount = Math.round(subtotal * 0.1);
    const fmt = (n: number) => n.toLocaleString('en-PK');

    return (
        <div aria-hidden="true" className="relative">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
                <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    <span className="ml-3 text-xs font-medium text-slate-500">New sale · Counter 1</span>
                </div>
                <div className="grid grid-cols-5">
                    <div className="col-span-3 border-r border-slate-100 p-4">
                        <div className="mb-3 flex items-center gap-2 rounded-md border border-primary-200 bg-primary-50/50 px-3 py-2 text-xs text-slate-400">
                            <ScanLine size={14} className="text-primary-600" /> Scan or type a barcode…
                        </div>
                        <ul className="divide-y divide-slate-100 text-xs">
                            {lines.map(([name, qty, price]) => (
                                <li key={name} className="flex items-center justify-between py-2">
                                    <span className="truncate pr-2 font-medium text-slate-700">{name}</span>
                                    <span className="shrink-0 tabular-nums text-slate-500">{qty} × {price}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div className="col-span-2 flex flex-col p-4 text-xs">
                        <p className="font-semibold text-slate-800">Ahmed Traders</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <Gift size={11} /> Reward applied
                        </p>
                        <dl className="mt-4 space-y-1.5 tabular-nums">
                            <div className="flex justify-between text-slate-500"><dt>Subtotal</dt><dd>{fmt(subtotal)}</dd></div>
                            <div className="flex justify-between text-emerald-700"><dt>Loyalty 10%</dt><dd>−{fmt(discount)}</dd></div>
                        </dl>
                        <div className="mt-auto border-t border-slate-100 pt-3">
                            <p className="text-[11px] text-slate-500">Total payable</p>
                            <p className="text-xl font-bold tabular-nums text-slate-900">Rs {fmt(subtotal - discount)}</p>
                            <div className="mt-2 rounded-md bg-primary-600 py-1.5 text-center text-[11px] font-semibold text-white">Save & print</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function Home() {
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [openFaq, setOpenFaq] = useState<number | null>(0);

    useEffect(() => {
        document.title = `${APP_NAME} | Point of Sale & Inventory Software for Pakistani Shops`;
        const onScroll = () => setScrolled(window.scrollY > 8);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Esc closes the mobile menu; the page behind it must not scroll.
    useEffect(() => {
        if (!menuOpen) return;
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }, [menuOpen]);

    return (
        <div className="min-h-screen bg-white text-slate-700 antialiased">
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:shadow">
                Skip to content
            </a>

            {/* Header */}
            <header className={`sticky top-0 z-50 border-b bg-white/90 backdrop-blur transition-colors ${scrolled ? 'border-slate-200' : 'border-transparent'}`}>
                <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8" aria-label="Main">
                    <a href="#" className={`flex items-center gap-2.5 rounded ${focusRing}`}>
                        <AppLogo size={28} />
                        <span className="text-lg font-bold tracking-tight text-slate-900">{APP_NAME}</span>
                    </a>
                    <div className="hidden items-center gap-8 md:flex">
                        {NAV.map(n => (
                            <a key={n.href} href={n.href} className={`rounded text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 ${focusRing}`}>{n.label}</a>
                        ))}
                    </div>
                    <div className="hidden items-center gap-3 md:flex">
                        <Link to="/login" className={`rounded px-3 py-2 text-sm font-semibold text-slate-700 hover:text-slate-900 ${focusRing}`}>Sign in</Link>
                        <a href={DEMO_LINK} target="_blank" rel="noopener noreferrer" className={`${btnPrimary} py-2`}>Book a demo</a>
                    </div>
                    <button
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        className={`rounded-md p-2 text-slate-700 hover:bg-slate-100 md:hidden ${focusRing}`}
                        aria-label="Open menu"
                        aria-expanded={menuOpen}
                        aria-controls="mobile-menu"
                    >
                        <Menu size={22} />
                    </button>
                </nav>
            </header>

            {/* Mobile menu */}
            {menuOpen && (
                <div id="mobile-menu" className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
                    <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMenuOpen(false)} />
                    <div className="absolute inset-x-0 top-0 rounded-b-2xl bg-white p-5 shadow-xl">
                        <div className="flex items-center justify-between">
                            <span className="flex items-center gap-2.5">
                                <AppLogo size={26} />
                                <span className="font-bold text-slate-900">{APP_NAME}</span>
                            </span>
                            <button type="button" onClick={() => setMenuOpen(false)} className={`rounded-md p-2 text-slate-600 hover:bg-slate-100 ${focusRing}`} aria-label="Close menu" autoFocus>
                                <X size={22} />
                            </button>
                        </div>
                        <nav className="mt-4 flex flex-col" aria-label="Mobile">
                            {NAV.map(n => (
                                <a key={n.href} href={n.href} onClick={() => setMenuOpen(false)} className="rounded-md px-2 py-3 text-base font-medium text-slate-700 hover:bg-slate-50">{n.label}</a>
                            ))}
                        </nav>
                        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                            <Link to="/login" className={btnSecondary}>Sign in</Link>
                            <a href={DEMO_LINK} target="_blank" rel="noopener noreferrer" className={btnPrimary}>Book a demo</a>
                        </div>
                    </div>
                </div>
            )}

            <main id="main">
                {/* Hero */}
                <section className="relative overflow-hidden border-b border-slate-100 bg-linear-to-b from-slate-50 to-white">
                    <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-2 lg:pb-28 lg:pt-20">
                        <div>
                            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> FBR-integrated POS for Pakistani retail
                            </p>
                            <h1 className="mt-6 text-4xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl lg:text-[3.4rem]">
                                Run the counter, the stockroom and the books from one place.
                            </h1>
                            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
                                {APP_NAME} is point-of-sale and inventory software for retail shops. Bill customers in seconds, track every item of stock and keep customer and supplier accounts up to date, even when the internet is down.
                            </p>
                            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                                <a href={DEMO_LINK} target="_blank" rel="noopener noreferrer" className={`${btnPrimary} px-6 text-base`}>
                                    Book a free demo <ArrowRight size={18} />
                                </a>
                                <a href="#features" className={`${btnSecondary} px-6 text-base`}>See what it does</a>
                            </div>
                            <ul className="mt-10 grid max-w-lg grid-cols-1 gap-3 text-sm text-slate-600 sm:grid-cols-3">
                                {[[WifiOff, 'Works offline'], [Languages, 'Urdu & English bills'], [Printer, 'Thermal printing']].map(([Icon, label]) => {
                                    const I = Icon as typeof WifiOff;
                                    return (
                                        <li key={label as string} className="flex items-center gap-2">
                                            <I size={16} className="shrink-0 text-primary-600" /> {label as string}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                        <TillPreview />
                    </div>
                </section>

                {/* Pillars */}
                <section id="features" className="scroll-mt-20 py-20 sm:py-24">
                    <div className="mx-auto max-w-6xl px-5 sm:px-8">
                        <SectionHeading
                            eyebrow="Features"
                            title="Built around how a shop actually runs"
                            desc="Sales, stock and accounts share one database, so a bill updates your stock and your ledgers the moment it is saved."
                        />
                        <div className="mt-14 grid gap-6 lg:grid-cols-3">
                            {PILLARS.map(p => (
                                <article key={p.title} className="rounded-2xl border border-slate-200 bg-white p-7">
                                    <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                                        <p.icon size={22} />
                                    </div>
                                    <h3 className="mt-5 text-lg font-semibold text-slate-900">{p.title}</h3>
                                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{p.desc}</p>
                                    <ul className="mt-5 space-y-2.5">
                                        {p.points.map(pt => (
                                            <li key={pt} className="flex items-start gap-2.5 text-sm text-slate-700">
                                                <Check size={16} className="mt-0.5 shrink-0 text-primary-600" /> {pt}
                                            </li>
                                        ))}
                                    </ul>
                                </article>
                            ))}
                        </div>

                        <div className="mt-16 rounded-2xl bg-slate-50 p-8 sm:p-10">
                            <h3 className="text-center text-sm font-semibold uppercase tracking-wider text-slate-500">Also included</h3>
                            <div className="mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
                                {EXTRAS.map(e => (
                                    <div key={e.title} className="flex gap-3.5">
                                        <e.icon size={20} className="mt-0.5 shrink-0 text-primary-600" />
                                        <div>
                                            <p className="text-sm font-semibold text-slate-900">{e.title}</p>
                                            <p className="mt-1 text-sm leading-relaxed text-slate-600">{e.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                {/* Spotlight */}
                <section className="bg-slate-900 py-20 text-white sm:py-24">
                    <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-2">
                        <div>
                            <p className="text-sm font-semibold text-primary-300">Receipts & compliance</p>
                            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Bills your customers can read. Invoices reported to FBR.</h2>
                            <p className="mt-5 text-base leading-relaxed text-slate-300">
                                Print receipts in Urdu or English on 58mm or 80mm thermal printers, with your logo, the FBR invoice number and QR code, payment QR codes and the customer’s balance. Loyalty rewards and coupon codes print right on the bill.
                            </p>
                            <ul className="mt-8 space-y-3 text-sm text-slate-200">
                                {['Urdu letters join correctly, as they should', 'FBR fiscal gateway with invoice QR', 'Duplicate bills and reprints from sale history'].map(t => (
                                    <li key={t} className="flex items-start gap-2.5"><Check size={16} className="mt-0.5 shrink-0 text-primary-300" /> {t}</li>
                                ))}
                            </ul>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            {[
                                [ReceiptText, 'Thermal receipts', '58mm and 80mm printers'],
                                [ShieldCheck, 'FBR integrated', 'Fiscal invoice per sale'],
                                [Wallet, 'Customer balances', 'Previous and new balance on the bill'],
                                [Gift, 'Rewards on receipt', 'Earned codes print automatically'],
                            ].map(([Icon, t, d]) => {
                                const I = Icon as typeof Gift;
                                return (
                                    <div key={t as string} className="rounded-xl border border-white/10 bg-white/5 p-5">
                                        <I size={20} className="text-primary-300" />
                                        <p className="mt-4 text-sm font-semibold">{t as string}</p>
                                        <p className="mt-1 text-sm text-slate-400">{d as string}</p>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* Businesses */}
                <section id="businesses" className="scroll-mt-20 py-20 sm:py-24">
                    <div className="mx-auto max-w-6xl px-5 sm:px-8">
                        <SectionHeading
                            eyebrow="Who it’s for"
                            title="Made for retail shops of every kind"
                            desc="If you sell from a counter and keep stock, Aazify POS fits the way you work."
                        />
                        <ul className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                            {BUSINESSES.map(b => (
                                <li key={b.name} className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3.5 text-sm font-medium text-slate-800">
                                    <b.icon size={18} className="shrink-0 text-slate-500" /> {b.name}
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                {/* Pricing */}
                <section id="pricing" className="scroll-mt-20 border-y border-slate-100 bg-slate-50 py-20 sm:py-24">
                    <div className="mx-auto max-w-6xl px-5 sm:px-8">
                        <SectionHeading eyebrow="Pricing" title="One price, no hidden charges" desc="Buy the license once for each branch. Keep getting support and updates for a small yearly fee." />
                        <article className="mx-auto mt-14 grid max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-5">
                            <div className="flex flex-col justify-center bg-slate-900 p-8 text-white md:col-span-2 sm:p-10">
                                <h3 className="text-lg font-semibold">{APP_NAME}</h3>
                                <p className="mt-1.5 text-sm text-slate-300">{PLAN.desc}</p>
                                <p className="mt-8 flex items-baseline gap-1.5">
                                    <span className="text-sm font-semibold text-slate-400">Rs</span>
                                    <span className="text-5xl font-bold tracking-tight">{PLAN.price}</span>
                                </p>
                                <p className="mt-1 text-sm text-slate-300">{PLAN.period}</p>
                                <p className="mt-4 text-sm text-slate-400">{PLAN.support}</p>
                                <a href={DEMO_LINK} target="_blank" rel="noopener noreferrer" className={`mt-8 ${btnPrimary}`}>
                                    Get Aazify POS <ArrowRight size={16} />
                                </a>
                            </div>
                            <div className="p-8 md:col-span-3 sm:p-10">
                                <p className="text-sm font-semibold text-slate-900">What’s included</p>
                                <ul className="mt-6 grid gap-x-6 gap-y-3.5 sm:grid-cols-2">
                                    {PLAN.features.map(f => (
                                        <li key={f} className="flex items-start gap-2.5 text-sm text-slate-700">
                                            <Check size={16} className="mt-0.5 shrink-0 text-primary-600" /> {f}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </article>
                    </div>
                </section>

                {/* FAQ */}
                <section id="faq" className="scroll-mt-20 py-20 sm:py-24">
                    <div className="mx-auto max-w-3xl px-5 sm:px-8">
                        <SectionHeading eyebrow="FAQ" title="Questions shop owners ask us" />
                        <dl className="mt-12 divide-y divide-slate-200 border-y border-slate-200">
                            {FAQS.map((f, i) => {
                                const open = openFaq === i;
                                return (
                                    <div key={f.q}>
                                        <dt>
                                            <button
                                                type="button"
                                                onClick={() => setOpenFaq(open ? null : i)}
                                                aria-expanded={open}
                                                aria-controls={`faq-${i}`}
                                                className={`flex w-full items-center justify-between gap-4 py-5 text-left text-base font-semibold text-slate-900 ${focusRing}`}
                                            >
                                                {f.q}
                                                <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                                            </button>
                                        </dt>
                                        <dd id={`faq-${i}`} hidden={!open} className="pb-5 pr-10 text-sm leading-relaxed text-slate-600">{f.a}</dd>
                                    </div>
                                );
                            })}
                        </dl>
                    </div>
                </section>

                {/* Closing CTA */}
                <section id="contact" className="scroll-mt-20 px-5 pb-20 sm:px-8 sm:pb-24">
                    <div className="mx-auto max-w-6xl rounded-3xl bg-primary-700 px-6 py-14 text-center sm:px-12 sm:py-16">
                        <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">See it running in your shop</h2>
                        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-primary-100">
                            Book a free demo on WhatsApp. We will walk you through billing, stock and reports with your kind of products.
                        </p>
                        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                            <a href={DEMO_LINK} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center justify-center gap-2 rounded-lg bg-white px-6 py-3 text-base font-semibold text-primary-700 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}>
                                Chat on WhatsApp <ArrowRight size={18} />
                            </a>
                            <a href="mailto:contact@aazify.com" className="inline-flex items-center justify-center rounded-lg border border-white/30 px-6 py-3 text-base font-semibold text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                                Email us
                            </a>
                        </div>
                    </div>
                </section>
            </main>

            {/* Footer */}
            <footer className="border-t border-slate-200 bg-white">
                <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-4">
                    <div className="md:col-span-2">
                        <div className="flex items-center gap-2.5">
                            <AppLogo size={28} />
                            <span className="text-lg font-bold tracking-tight text-slate-900">{APP_NAME}</span>
                        </div>
                        <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-600">
                            Point-of-sale, inventory and accounts software for retail and wholesale businesses in Pakistan.
                        </p>
                        <div className="mt-5 flex gap-2">
                            {SOCIALS.map(s => (
                                <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label}
                                    className={`rounded-md p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 ${focusRing}`}>
                                    <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true"><path fillRule="evenodd" d={s.path} /></svg>
                                </a>
                            ))}
                        </div>
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-slate-900">Product</h3>
                        <ul className="mt-4 space-y-2.5 text-sm">
                            {NAV.map(n => <li key={n.href}><a href={n.href} className="text-slate-600 hover:text-slate-900">{n.label}</a></li>)}
                            <li><Link to="/login" className="text-slate-600 hover:text-slate-900">Sign in</Link></li>
                        </ul>
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-slate-900">Contact</h3>
                        <ul className="mt-4 space-y-2.5 text-sm">
                            <li><a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900"><Phone size={15} /> 0300 7395147</a></li>
                            <li><a href="mailto:contact@aazify.com" className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900"><Mail size={15} /> contact@aazify.com</a></li>
                            <li><a href="https://www.aazify.com" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900"><Globe size={15} /> www.aazify.com</a></li>
                        </ul>
                    </div>
                </div>
                <div className="border-t border-slate-100">
                    <p className="mx-auto max-w-6xl px-5 py-6 text-xs text-slate-500 sm:px-8">&copy; {new Date().getFullYear()} AAZ Solutions. All rights reserved.</p>
                </div>
            </footer>

            {/* WhatsApp shortcut */}
            <a
                href={WHATSAPP}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Chat with us on WhatsApp"
                className={`fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-all duration-300 hover:bg-[#20ba5a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366] ${scrolled ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'}`}
            >
                <svg className="h-7 w-7 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.513 2.262 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.458L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.965C16.428 2.025 13.96 1 11.348 1 5.908 1 1.482 5.37 1.479 10.8c-.001 1.73.456 3.418 1.323 4.925L1.82 20.898l5.247-1.378c1.5.82 3.111 1.254 4.747 1.256-.002 0-.002 0 0 0zm11.348-7.854c-.26-.13-1.536-.759-1.774-.846-.237-.087-.41-.13-.58.13-.17.26-.66.846-.808 1.018-.149.172-.299.195-.56.065-.26-.13-1.1-.405-2.096-1.292-.775-.69-1.299-1.544-1.45-1.804-.15-.26-.016-.401.115-.53.118-.117.26-.303.39-.455.13-.152.173-.26.26-.433.087-.173.043-.325-.022-.455-.065-.13-.58-1.4-.795-1.92-.21-.51-.43-.44-.58-.448-.15-.008-.323-.008-.495-.008-.172 0-.452.065-.688.323-.236.258-.902.88-.902 2.148 0 1.268.923 2.496 1.05 2.67.127.172 1.817 2.775 4.402 3.89 1.08.463 1.9.742 2.549.948.748.238 1.43.204 1.97.124.6-.089 1.536-.628 1.752-1.236.216-.607.216-1.127.151-1.236-.065-.11-.237-.172-.497-.302z" />
                </svg>
            </a>
        </div>
    );
}
