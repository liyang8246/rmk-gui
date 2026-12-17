export function restoreDialogFocus(target: HTMLElement | null | undefined) {
  if (!target) return
  if (!CSS.supports('font', '-apple-system-body')) {
    target.focus({ preventScroll: true })
    return
  }

  // Focusing inside the close callback forces WebKit to lay out the whole keyboard.
  setTimeout(() => {
    const active = document.activeElement
    if (active && active !== document.body && !active.closest('[role="dialog"][data-state="closed"]')) return
    target.focus({ preventScroll: true })
  }, 0)
}
