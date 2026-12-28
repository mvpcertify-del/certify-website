import { useCallback, useMemo, useState } from 'react';

// Tick boxes on a list (client, 28 Dec: "add an option to deselect all accounts, since some of the accounts
// must not get the action: delete, deactivate"). `canSelect` keeps rows that must never be bulk-changed
// (your own account, other Super Admins) out of the selection altogether.
export function useBulkSelection(rows, getId = (r) => r.id, canSelect = () => true) {
  const [selected, setSelected] = useState(() => new Set());
  const selectable = useMemo(() => (rows || []).filter(canSelect), [rows, canSelect]);
  // A filtered-out row can never stay selected: only what is on screen is acted on.
  const visibleIds = useMemo(() => new Set(selectable.map(getId)), [selectable, getId]);
  const live = useMemo(() => new Set([...selected].filter((id) => visibleIds.has(id))), [selected, visibleIds]);

  const toggle = useCallback((row) => {
    const id = getId(row);
    setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }, [getId]);
  const selectAll = useCallback(() => setSelected(new Set(visibleIds)), [visibleIds]);
  const clear = useCallback(() => setSelected(new Set()), []);
  const toggleAll = useCallback(() => (live.size === visibleIds.size ? clear() : selectAll()), [live, visibleIds, clear, selectAll]);

  return {
    selected: live, count: live.size, total: visibleIds.size,
    allChecked: visibleIds.size > 0 && live.size === visibleIds.size,
    someChecked: live.size > 0 && live.size < visibleIds.size,
    toggle, toggleAll, selectAll, clear, canSelect, getId,
  };
}
