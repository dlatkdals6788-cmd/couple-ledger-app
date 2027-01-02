import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

const activeCleanup = new WeakMap<HTMLElement, () => void>();

/**
 * Enter 키 이동 직후 다음 요소에 안전하게 포커스를 옮기는 도우미.
 * Chromium/Playwright 등에서 이전 칸의 Enter 키가 보낸 후속 keypress('\r')가
 * 새로 포커스된 버튼(드롭다운·저장 버튼)을 의도치 않게 클릭하는 현상을 차단한다.
 * 다음 실제 keydown / pointerdown / blur 시 가드가 즉시 해제된다.
 */
export function focusAfterEnter(next: HTMLElement | null | undefined): void {
  if (!next) return;

  activeCleanup.get(next)?.();
  next.focus();

  if (next instanceof HTMLInputElement && (next.type === 'text' || next.type === 'number')) {
    next.select();
    return;
  }

  const cleanup = () => {
    next.removeEventListener('keypress', blockStrayKeypress, true);
    next.removeEventListener('click', blockStrayClick, true);
    next.removeEventListener('keydown', cleanup, true);
    next.removeEventListener('pointerdown', cleanup, true);
    next.removeEventListener('blur', cleanup, true);
    activeCleanup.delete(next);
  };

  const blockStrayKeypress = (ev: KeyboardEvent) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
  };

  const blockStrayClick = (ev: MouseEvent) => {
    if (ev.isTrusted && ev.detail === 0) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      cleanup();
    }
  };

  activeCleanup.set(next, cleanup);
  next.addEventListener('keypress', blockStrayKeypress, true);
  next.addEventListener('click', blockStrayClick, true);
  next.addEventListener('keydown', cleanup, true);
  next.addEventListener('pointerdown', cleanup, true);
  next.addEventListener('blur', cleanup, true);
}

/**
 * 폼 내 Enter 키 이동 도우미
 * - 일반 Enter: 오른쪽 칸 -> 다음 줄 -> 마지막엔 data-enter-save="true" 저장 버튼으로 포커스 이동
 * - 저장 버튼에 포커스가 있을 때 Enter: 브라우저 기본 동작으로 저장 실행
 * - Ctrl+Enter / Cmd+Enter: 어디서나 즉시 저장 버튼 클릭
 */
export function handleEnterFocusNext(
  event: ReactKeyboardEvent<HTMLElement>,
  container: HTMLElement | null,
): void {
  if (event.nativeEvent.isComposing) return;

  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    const saveBtn = container?.querySelector<HTMLButtonElement>('[data-enter-save="true"]');
    if (saveBtn && !saveBtn.disabled) {
      event.preventDefault();
      saveBtn.click();
    }
    return;
  }

  if (event.key !== 'Enter' || event.shiftKey || !container) return;

  const target = event.target as HTMLElement | null;
  if (!target) return;

  const tag = target.tagName.toUpperCase();
  if (tag === 'BUTTON' || tag === 'TEXTAREA') return;

  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]):not(:disabled), select:not(:disabled), [data-enter-save="true"]:not(:disabled)',
    ),
  ).filter((el) => el.offsetParent !== null);

  const currentIdx = candidates.indexOf(target);
  if (currentIdx === -1) return;

  const next = candidates[currentIdx + 1];
  if (!next) return;

  event.preventDefault();
  event.stopPropagation();
  focusAfterEnter(next);
}
