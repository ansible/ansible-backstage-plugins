import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** Request lifecycle only: providers, selected values and rendering stay in each field. */
export function usePickerRequests<K extends string>() {
  const generations = useRef<Partial<Record<K, number>>>({});
  const mounted = useRef(false);
  const [loading, setLoading] = useState<Partial<Record<K, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  useLayoutEffect(() => {
    mounted.current = true;
    const currentGenerations = generations.current;
    return () => {
      mounted.current = false;
      for (const key of Object.keys(currentGenerations) as K[]) {
        currentGenerations[key] = (currentGenerations[key] ?? 0) + 1;
      }
    };
  }, []);
  const reset = useCallback((key: K) => {
    generations.current[key] = (generations.current[key] ?? 0) + 1;
    setLoading(state => ({ ...state, [key]: false }));
    setErrors(state => ({ ...state, [key]: undefined }));
  }, []);
  const run = useCallback(
    async <T>(
      key: K,
      load: (current: () => boolean, startLoading: () => void) => Promise<T>,
      success: (value: T) => void,
      failure: () => string | undefined,
      deferredLoading = false,
    ) => {
      const generation = (generations.current[key] ?? 0) + 1;
      generations.current[key] = generation;
      const current = () =>
        mounted.current && generations.current[key] === generation;
      const startLoading = () => {
        if (current()) setLoading(state => ({ ...state, [key]: true }));
      };
      setErrors(state => ({ ...state, [key]: undefined }));
      if (!deferredLoading) startLoading();
      try {
        const value = await load(current, startLoading);
        if (current()) success(value);
      } catch {
        if (current()) {
          const message = failure();
          setErrors(state => ({ ...state, [key]: message }));
        }
      } finally {
        if (current()) setLoading(state => ({ ...state, [key]: false }));
      }
    },
    [],
  );
  return { loading, errors, reset, run };
}
