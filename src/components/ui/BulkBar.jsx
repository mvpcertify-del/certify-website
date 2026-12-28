import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Power, PowerOff, X, CheckSquare } from 'lucide-react';
import { apiPost } from '../../lib/apiClient';

// The bar above a list of accounts once boxes are ticked: select all, deselect all, activate, deactivate,
// delete. It runs the same two server actions the row buttons use (`set-active`, `delete-user`), one account
// at a time, and tells the page which ones worked so it can update its own list. Delete and deactivate ask once.
export default function BulkBar({ selection, onDone, onMessage }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  if (selection.total === 0) return null;

  const run = async (action) => {
    const ids = [...selection.selected];
    if (ids.length === 0) return;
    if (action === 'delete' && !window.confirm(t('bulk.confirmDelete', { count: ids.length }))) return;
    if (action === 'deactivate' && !window.confirm(t('bulk.confirmDeactivate', { count: ids.length }))) return;
    setBusy(true);
    const ok = [];
    let failed = 0;
    for (const id of ids) {
      try {
        if (action === 'delete') await apiPost('/api/user', { action: 'delete-user', userId: id });
        else await apiPost('/api/user', { action: 'set-active', userId: id, isActive: action === 'activate' });
        ok.push(id);
      } catch { failed += 1; }
    }
    setBusy(false);
    onDone(action, ok);
    selection.clear();
    if (onMessage) onMessage(t('bulk.result', { ok: ok.length, failed }), failed > 0);
  };

  const btn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 6, border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: busy ? 'not-allowed' : 'pointer', fontSize: 'var(--font-size-sm, 0.85rem)' };
  return (
    <div role="toolbar" aria-label={t('bulk.selected', { count: selection.count })}
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '0 0 12px', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: 8, background: 'var(--color-bg-secondary)' }}>
      <strong style={{ marginInlineEnd: 4 }}>{t('bulk.selected', { count: selection.count })}</strong>
      <button type="button" style={btn} disabled={busy || selection.allChecked} onClick={selection.selectAll}><CheckSquare size={14} />{t('bulk.selectAll', { count: selection.total })}</button>
      <button type="button" style={btn} disabled={busy || selection.count === 0} onClick={selection.clear}><X size={14} />{t('bulk.deselectAll')}</button>
      <span style={{ flex: 1 }} />
      <button type="button" style={btn} disabled={busy || selection.count === 0} onClick={() => run('activate')}><Power size={14} />{t('bulk.activate')}</button>
      <button type="button" style={btn} disabled={busy || selection.count === 0} onClick={() => run('deactivate')}><PowerOff size={14} />{t('bulk.deactivate')}</button>
      <button type="button" style={{ ...btn, color: 'var(--color-error, #dc2626)', borderColor: 'rgba(220,38,38,0.4)' }} disabled={busy || selection.count === 0} onClick={() => run('delete')}><Trash2 size={14} />{t('bulk.delete')}</button>
    </div>
  );
}
