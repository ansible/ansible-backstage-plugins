import type { KeyboardEvent } from 'react';

const enabledItems = (element: HTMLElement) =>
  Array.from(
    element.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    ),
  );

export function focusFirstAction(element: HTMLElement) {
  enabledItems(element)[0]?.focus();
}

/** Native contributions can be nested behind permission and error boundaries. */
export function handleActionMenuKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = enabledItems(event.currentTarget);
  if (!items.length) return;
  event.preventDefault();
  event.stopPropagation();
  const current = items.indexOf(document.activeElement as HTMLElement);
  let index =
    (current + (event.key === 'ArrowUp' ? -1 : 1) + items.length) %
    items.length;
  if (event.key === 'Home') index = 0;
  else if (event.key === 'End') index = items.length - 1;
  items[index].focus();
}
