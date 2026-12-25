import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { brandService } from '../../services/pos.service';
import type { Brand } from '../../types/pos';
import { Modal } from './Modal';
import { fieldCls, labelCls, footerCls, btnSecondaryCls, btnPrimaryCls } from './formClasses';

interface QuickBrandAddProps {
    open: boolean;
    onClose: () => void;
    onCreated: (brand: Brand) => void;
}

export function QuickBrandAdd({ open, onClose, onCreated }: QuickBrandAddProps) {
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const reset = () => { setName(''); setError(''); };
    const handleClose = () => { reset(); onClose(); };

    const save = async () => {
        if (!name.trim()) return;
        setSaving(true);
        setError('');
        try {
            const created = await brandService.create({ name: name.trim(), active: true });
            reset();
            onCreated(created);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to create brand');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal open={open} onClose={handleClose} title="New brand" size="sm">
            <label htmlFor="quick-brand-name" className={labelCls}>Brand name *</label>
            <input
                id="quick-brand-name"
                autoFocus
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && save()}
                placeholder="e.g. Samsung, Nike..."
                className={fieldCls}
            />
            {error && <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{error}</p>}
            <div className={footerCls}>
                <button type="button" onClick={handleClose} className={btnSecondaryCls}>Cancel</button>
                <button type="button" onClick={save} disabled={!name.trim() || saving} className={btnPrimaryCls}>
                    {saving && <Loader2 size={13} className="animate-spin" />} Save
                </button>
            </div>
        </Modal>
    );
}
