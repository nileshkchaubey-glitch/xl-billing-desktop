// This function is serialized into the existing WebDriver execute call.
export function modalDismissedWithRestoredFocus(opener) {
  return (
    !!opener?.isConnected &&
    !document.querySelector('[role="dialog"]:not([aria-modal="false"])') &&
    document.activeElement === opener
  );
}
