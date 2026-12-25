import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { categoryService } from '../../services/pos.service';
import type { Category } from '../../types/pos';
import { Modal } from './Modal';
import { fieldCls, labelCls, footerCls, btnSecondaryCls, btnPrimaryCls } from './formClasses';

interface QuickCategoryAddProps {
    open: boolean;
    onClose: () => void;
    onCreated: (category: Category) => void;
}

export function QuickCategoryAdd({ open, onClose, onCreated }: QuickCategoryAddProps) {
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
            const created = await categoryService.create({ name: name.trim() });
            reset();
            onCreated(created);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to create category');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal open={open} onClose={handleClose} title="New category" size="sm">
            <label htmlFor="quick-category-name" className={labelCls}>Category name *</label>
            <input
                id="quick-category-name"
                autoFocus
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && save()}
                placeholder="e.g. Electronics, Clothing..."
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
