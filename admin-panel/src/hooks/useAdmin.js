import { useState, useEffect, useCallback, useRef } from 'react';

/* ── useRealtime: polls a function at interval ── */
export function useRealtime(fetchFn, interval = 5000) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const result = typeof fetchFn === 'function' ? await fetchFn() : fetchFn;
      setData(result);
    } catch (e) {
      console.error('Realtime fetch error:', e);
    } finally {
      setLoading(false);
    }
  }, [fetchFn]);

  useEffect(() => {
    refresh();
    intervalRef.current = setInterval(refresh, interval);
    return () => clearInterval(intervalRef.current);
  }, [refresh, interval]);

  return { data, loading, refresh };
}

/* ── usePagination ── */
export function usePagination(items, perPage = 10) {
  const [page, setPage] = useState(1);
  const totalPages = Math.ceil(items.length / perPage);
  const paginatedItems = items.slice((page - 1) * perPage, page * perPage);

  return {
    items: paginatedItems,
    page,
    totalPages,
    setPage,
    hasNext: page < totalPages,
    hasPrev: page > 1,
    nextPage: () => setPage(p => Math.min(p + 1, totalPages)),
    prevPage: () => setPage(p => Math.max(p - 1, 1)),
    total: items.length,
  };
}

/* ── useSearch: filter list by search term ── */
export function useSearch(items, searchFields = ['username', 'email']) {
  const [query, setQuery] = useState('');

  const filtered = items.filter(item => {
    if (!query) return true;
    const q = query.toLowerCase();
    return searchFields.some(field => {
      const val = item[field];
      return val && String(val).toLowerCase().includes(q);
    });
  });

  return { query, setQuery, filtered };
}

/* ── useDebounce ── */
export function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

/* ── useModal ── */
export function useModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [data, setData] = useState(null);

  const open = useCallback((modalData = null) => {
    setData(modalData);
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    setTimeout(() => setData(null), 300);
  }, []);

  return { isOpen, data, open, close };
}

/* ── useCountdown: seconds countdown ── */
export function useCountdown(targetTimestamp) {
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    const tick = () => {
      const diff = Math.max(0, Math.ceil((targetTimestamp - Date.now()) / 1000));
      setRemaining(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [targetTimestamp]);

  return remaining;
}
