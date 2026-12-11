export type FieldErrors = Partial<Record<string, string>>;

export function fieldProps(id: string, message?: string) {
  return { id, "aria-invalid": message ? true as const : undefined, "aria-describedby": message ? `${id}-error` : undefined };
}

export function FieldFeedback({ id, message }: { id: string; message?: string }) {
  return message ? <p id={`${id}-error`} className="mt-1 break-words text-xs font-semibold text-red-800">{message}</p> : null;
}

export function focusField(id: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.focus({preventScroll:true});
    el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
  });
}
