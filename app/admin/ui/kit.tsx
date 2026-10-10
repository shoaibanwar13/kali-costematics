"use client";

/**
 * The admin UI kit. Every admin page is built from these pieces so the dashboard reads as one
 * system: fine rules, straight edges, ink text, plum as the single data colour, lacquer only for
 * destructive actions and alerts. Styles live in ../admin.css under the `adm-` prefix.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import type { AdminApiError } from "../lib/adminApi";

// ------------------------------------------------------------------------------------------ layout

export function PageHeader({ title, eyebrow, actions, back }: { title: string; eyebrow?: string; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="adm-page-head">
      <div>
        {back && (
          <Link className="adm-back" href={back.href}>
            ← {back.label}
          </Link>
        )}
        {eyebrow && <p className="adm-eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
      </div>
      {actions && <div className="adm-page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ title, actions, children, className = "", padded = true }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={`adm-card ${padded ? "" : "adm-card--flush"} ${className}`}>
      {(title || actions) && (
        <div className="adm-card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="adm-card-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Grid({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 3 | 4 }) {
  return <div className={`adm-grid adm-grid--${columns}`}>{children}</div>;
}

/** A headline number. `delta` is a fraction (0.12 = +12%) compared with the previous period. */
export function StatTile({ label, value, delta, hint, href }: { label: string; value: string; delta?: number | null; hint?: string; href?: string }) {
  const body = (
    <>
      <span className="adm-stat-label">{label}</span>
      <strong className="adm-stat-value">{value}</strong>
      {delta !== undefined && delta !== null ? (
        <span className={`adm-stat-delta ${delta > 0 ? "is-up" : delta < 0 ? "is-down" : ""}`}>
          <span aria-hidden="true">{delta > 0 ? "▲" : delta < 0 ? "▼" : "■"}</span> {Math.abs(delta * 100).toFixed(1)}%
          <span className="sr-only">{delta > 0 ? " increase" : delta < 0 ? " decrease" : " no change"}</span>
          <span className="adm-stat-hint"> vs previous</span>
        </span>
      ) : hint ? (
        <span className="adm-stat-hint">{hint}</span>
      ) : null}
    </>
  );
  return href ? (
    <Link className="adm-stat adm-stat--link" href={href}>
      {body}
    </Link>
  ) : (
    <div className="adm-stat">{body}</div>
  );
}

// ------------------------------------------------------------------------------------------ status

const TONES: Record<string, "neutral" | "good" | "warn" | "bad" | "info"> = {
  confirmed: "info", processing: "warn", shipped: "info", delivered: "good", cancelled: "bad", refunded: "neutral",
  paid: "good", pending: "warn", failed: "bad",
  approved: "good", rejected: "bad", requested: "warn", received: "info",
  active: "good", inactive: "neutral", hidden: "neutral", new: "warn", read: "neutral", replied: "good", archived: "neutral",
  "sold out": "bad", "low stock": "warn", "in stock": "good",
};

/** Status label with an icon-free shape cue, so state is never carried by colour alone. */
export function Badge({ children, tone }: { children: string; tone?: "neutral" | "good" | "warn" | "bad" | "info" }) {
  const resolved = tone ?? TONES[children.toLowerCase()] ?? "neutral";
  return <span className={`adm-badge adm-badge--${resolved}`}>{children}</span>;
}

// ------------------------------------------------------------------------------------------ buttons

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; busy?: boolean; size?: "sm" | "md" };

export function Button({ variant = "secondary", busy = false, size = "md", className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={`adm-btn adm-btn--${variant} adm-btn--${size} ${className}`}>
      {busy ? <span className="adm-spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant = "secondary", size = "md" }: { href: string; children: ReactNode; variant?: ButtonProps["variant"]; size?: "sm" | "md" }) {
  return (
    <Link href={href} className={`adm-btn adm-btn--${variant} adm-btn--${size}`}>
      {children}
    </Link>
  );
}

/** A destructive or irreversible action that asks once more, inline, before running. */
export function ConfirmButton({ children, confirmLabel = "Confirm", onConfirm, variant = "danger", size = "md", busy, disabled }: {
  children: ReactNode; confirmLabel?: string; onConfirm: () => void | Promise<unknown>; variant?: ButtonProps["variant"]; size?: "sm" | "md"; busy?: boolean; disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(timer);
  }, [armed]);
  if (!armed) return <Button variant={variant === "danger" ? "ghost" : variant} size={size} onClick={() => setArmed(true)} disabled={disabled} busy={busy}>{children}</Button>;
  return (
    <span className="adm-confirm" role="group" aria-label="Confirm action">
      <Button variant={variant} size={size} busy={busy} onClick={async () => { await onConfirm(); setArmed(false); }}>{confirmLabel}</Button>
      <Button variant="ghost" size={size} onClick={() => setArmed(false)}>Cancel</Button>
    </span>
  );
}

// ------------------------------------------------------------------------------------------ forms

function useFieldId(id?: string) {
  const generated = useId();
  return id ?? generated;
}

export function Field({ label, hint, error, children, htmlFor, className = "" }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={`adm-field ${error ? "has-error" : ""} ${className}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <span className="adm-field-error" role="alert">{error}</span> : hint ? <span className="adm-field-hint">{hint}</span> : null}
    </div>
  );
}

export function TextInput({ label, hint, error, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  const id = useFieldId(rest.id);
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id} className={className}>
      <input {...rest} id={id} className="adm-input" aria-invalid={error ? true : undefined} />
    </Field>
  );
}

export function TextArea({ label, hint, error, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  const id = useFieldId(rest.id);
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id} className={className}>
      <textarea {...rest} id={id} className="adm-input adm-textarea" aria-invalid={error ? true : undefined} />
    </Field>
  );
}

export function Select({ label, hint, error, options, className, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string; hint?: ReactNode; error?: string | null; options: { value: string; label: string }[];
}) {
  const id = useFieldId(rest.id);
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id} className={className}>
      <select {...rest} id={id} className="adm-input">
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Toggle({ label, checked, onChange, hint, disabled }: { label: string; checked: boolean; onChange: (next: boolean) => void; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="adm-toggle-row">
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} className={`adm-toggle ${checked ? "is-on" : ""}`} onClick={() => onChange(!checked)}>
        <span />
      </button>
      <label htmlFor={id}>
        {label}
        {hint && <small>{hint}</small>}
      </label>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search", label = "Search" }: { value: string; onChange: (value: string) => void; placeholder?: string; label?: string }) {
  const [draft, setDraft] = useState(value);
  const [prop, setProp] = useState(value);
  if (prop !== value) {
    setProp(value);
    setDraft(value);
  }
  useEffect(() => {
    if (draft === value) return;
    const timer = setTimeout(() => onChange(draft), 250);
    return () => clearTimeout(timer);
  }, [draft, value, onChange]);
  return (
    <label className="adm-search">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">⌕</span>
      <input type="search" value={draft} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p className="adm-form-error" role="alert">
      {message}
    </p>
  );
}

// ------------------------------------------------------------------------------------------ data

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  width?: string;
  /** Hide on narrow screens. */
  secondary?: boolean;
};

export function DataTable<T>({ columns, rows, rowKey, onRowClick, rowHref, empty = "Nothing here yet.", loading, caption }: {
  columns: Column<T>[]; rows: T[] | undefined; rowKey: (row: T) => string | number; onRowClick?: (row: T) => void; rowHref?: (row: T) => string;
  empty?: ReactNode; loading?: boolean; caption?: string;
}) {
  const router = useRouter();
  // The whole row opens its page, not just the first cell's text: the row already looks clickable.
  // Clicks on real controls inside the row keep their own behaviour, and ctrl/cmd/middle-click opens a tab.
  const openRow = (event: React.MouseEvent<HTMLTableRowElement>, href: string) => {
    if ((event.target as HTMLElement).closest("a, button, input, select, textarea, label")) return;
    if (event.metaKey || event.ctrlKey || event.button === 1) window.open(href, "_blank", "noopener");
    else router.push(href);
  };
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" style={{ width: column.width, textAlign: column.align }} className={column.secondary ? "is-secondary" : ""}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && !rows?.length ? (
            Array.from({ length: 5 }, (_, index) => (
              <tr key={index} className="adm-row-skeleton">
                {columns.map((column) => (
                  <td key={column.key} className={column.secondary ? "is-secondary" : ""}>
                    <span />
                  </td>
                ))}
              </tr>
            ))
          ) : !rows?.length ? (
            <tr>
              <td colSpan={columns.length} className="adm-table-empty">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const href = rowHref?.(row);
              const clickable = Boolean(href || onRowClick);
              return (
                <tr
                  key={rowKey(row)}
                  className={clickable ? "is-clickable" : ""}
                  onClick={onRowClick ? () => onRowClick(row) : href ? (event) => openRow(event, href) : undefined}
                  onAuxClick={!onRowClick && href ? (event) => openRow(event, href) : undefined}
                >
                  {columns.map((column, index) => (
                    <td key={column.key} style={{ textAlign: column.align }} className={column.secondary ? "is-secondary" : ""}>
                      {href && index === 0 ? (
                        <Link href={href} className="adm-row-link">
                          {column.render(row)}
                        </Link>
                      ) : (
                        column.render(row)
                      )}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pageSize, count, onPage, total }: { page: number; pageSize: number; count: number; onPage: (page: number) => void; total?: number }) {
  const hasNext = total !== undefined ? page * pageSize < total : count === pageSize;
  if (page === 1 && !hasNext) return null;
  return (
    <nav className="adm-pagination" aria-label="Pagination">
      <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ← Previous
      </Button>
      <span>Page {page}{total !== undefined ? ` of ${Math.max(1, Math.ceil(total / pageSize))}` : ""}</span>
      <Button size="sm" variant="ghost" disabled={!hasNext} onClick={() => onPage(page + 1)}>
        Next →
      </Button>
    </nav>
  );
}

export function Tabs<K extends string>({ tabs, value, onChange, label }: { tabs: { key: K; label: string; count?: number }[]; value: K; onChange: (key: K) => void; label: string }) {
  return (
    <div className="adm-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.key} type="button" role="tab" aria-selected={tab.key === value} className={tab.key === value ? "is-active" : ""} onClick={() => onChange(tab.key)}>
          {tab.label}
          {tab.count !== undefined && <span className="adm-tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="adm-toolbar">{children}</div>;
}

export function DefinitionList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="adm-dl">
      {items.map(([term, detail]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{detail ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

// ------------------------------------------------------------------------------------------ states

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="adm-loading" role="status">
      <span className="adm-spinner" aria-hidden="true" /> {label}…
    </div>
  );
}

export function ErrorBanner({ error, onRetry }: { error: AdminApiError | Error | string | null | undefined; onRetry?: () => void }) {
  if (!error) return null;
  const message = typeof error === "string" ? error : error.message;
  return (
    <div className="adm-error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="adm-empty">
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

// ------------------------------------------------------------------------------------------ overlays

/** A modal built on <dialog>, which gives focus trapping, Escape to close and inert background for free. */
export function Modal({ open, onClose, title, children, footer, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`adm-modal ${wide ? "adm-modal--wide" : ""}`} onClose={onClose} aria-labelledby="adm-modal-title">
      <div className="adm-modal-head">
        <h2 id="adm-modal-title">{title}</h2>
        <button type="button" className="adm-icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="adm-modal-body">{open ? children : null}</div>
      {footer && <div className="adm-modal-foot">{footer}</div>}
    </dialog>
  );
}

// ------------------------------------------------------------------------------------------ toasts

type Toast = { id: number; message: string; tone: "good" | "bad" };
const ToastContext = createContext<(message: string, tone?: "good" | "bad") => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: "good" | "bad" = "good") => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current.slice(-3), { id, message, tone }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="adm-toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`adm-toast adm-toast--${toast.tone}`}>
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** `const toast = useToast(); toast("Saved"); toast("Could not save", "bad");` */
export const useToast = () => useContext(ToastContext);
