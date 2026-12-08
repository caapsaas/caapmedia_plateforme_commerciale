import { useEffect, useState } from 'react';

/** Renvoie `value` une fois qu'elle n'a plus changé pendant `delay` ms. */
export function useDebouncedValue<T>(value: T, delay: number): T {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}
