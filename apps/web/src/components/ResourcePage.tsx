"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/api";
import {
  Avatar,
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageHeader,
  SuccessBox,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./ui";

export interface ResourceField {
  key: string;
  label: string;
  type?: "text" | "email" | "password" | "number" | "date" | "select" | "checkbox";
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  createOnly?: boolean;
  step?: string;
}

interface ResourcePageProps<T extends { id: string }> {
  eyebrow: string;
  title: string;
  detail: string;
  fields: ResourceField[];
  canCreate: boolean;
  canEdit: boolean;
  load: () => Promise<T[]>;
  create: (body: Record<string, unknown>) => Promise<unknown>;
  update: (id: string, body: Record<string, unknown>) => Promise<unknown>;
  renderRow: (item: T) => { primary: string; secondary?: string };
  initialValues: (item: T | null) => Record<string, string>;
  toPayload: (values: Record<string, string>, editing: T | null) => Record<string, unknown>;
  reloadKey?: string;
}

export function ResourcePage<T extends { id: string }>(props: ResourcePageProps<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [editing, setEditing] = useState<T | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => props.initialValues(null));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await props.load());
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.reloadKey]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    setValues(props.initialValues(editing));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = props.toPayload(values, editing);
      if (editing) {
        await props.update(editing.id, payload);
        setNotice("Saved changes.");
      } else {
        await props.create(payload);
        setNotice("Created successfully.");
      }
      setEditing(null);
      setValues(props.initialValues(null));
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const row = props.renderRow(item);
      return `${row.primary} ${row.secondary ?? ""}`.toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, query]);

  const showForm = editing ? props.canEdit : props.canCreate;
  const singular = props.title.endsWith("ies")
    ? `${props.title.slice(0, -3)}y`
    : props.title.endsWith("ches")
      ? props.title.slice(0, -2)
      : props.title.endsWith("s")
        ? props.title.slice(0, -1)
        : props.title;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader eyebrow={props.eyebrow} title={props.title} detail={props.detail} />
      {error ? <ErrorBox message={error} /> : null}
      {notice ? <SuccessBox message={notice} /> : null}

      <div className="grid items-start gap-5 xl:grid-cols-[1.45fr_1fr]">
        <Card
          title={`${props.title}`}
          subtitle={`${filtered.length} of ${items.length} shown`}
          action={
            <div className="w-full sm:w-56">
              <input
                className={inputClass}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${props.title.toLowerCase()}…`}
                aria-label={`Search ${props.title}`}
              />
            </div>
          }
        >
          {loading ? (
            <Loading label={`Loading ${props.title.toLowerCase()}…`} />
          ) : filtered.length === 0 ? (
            <Empty label={query ? "No records match your search." : `No ${props.title.toLowerCase()} yet.`} />
          ) : (
            <div className="divide-y divide-line">
              {filtered.map((item) => {
                const row = props.renderRow(item);
                const selected = editing?.id === item.id;
                return (
                  <div key={item.id} className={`flex flex-wrap items-center gap-3 rounded-xl px-2 py-3 ${selected ? "bg-accentSoft" : "hover:bg-canvas"}`}>
                    <Avatar name={row.primary} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{row.primary}</p>
                      {row.secondary ? <p className="mt-0.5 truncate text-xs leading-5 text-muted">{row.secondary}</p> : null}
                    </div>
                    {props.canEdit ? (
                      <button type="button" className={secondaryButtonClass} onClick={() => setEditing(item)}>
                        {selected ? "Editing" : "Edit"}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {showForm ? (
          <Card title={editing ? `Edit ${singular}` : `Add ${singular}`} subtitle={editing ? "Review the fields, then save your changes." : "Fill the required fields to create this record."} className="xl:sticky xl:top-20">
            <form onSubmit={onSubmit} className="space-y-4">
              {props.fields
                .filter((field) => !(editing && field.createOnly))
                .map((field) => (
                  <Field key={field.key} label={field.required ? `${field.label} *` : field.label}>
                    {field.type === "select" ? (
                      <select
                        className={inputClass}
                        value={values[field.key] ?? ""}
                        required={field.required}
                        onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                      >
                        <option value="">Select…</option>
                        {(field.options ?? []).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === "checkbox" ? (
                      <span className="flex min-h-11 items-center gap-3 rounded-lg border border-line bg-canvas px-3">
                        <input
                          type="checkbox"
                          className="h-5 w-5 accent-teal-700"
                          checked={values[field.key] === "true"}
                          onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.checked ? "true" : "false" }))}
                        />
                        <span className="text-sm font-medium text-slate-700">{values[field.key] === "true" ? "Enabled" : "Disabled"}</span>
                      </span>
                    ) : (
                      <input
                        className={inputClass}
                        type={field.type ?? "text"}
                        step={field.step}
                        value={values[field.key] ?? ""}
                        required={field.required}
                        onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                      />
                    )}
                  </Field>
                ))}
              <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                <button type="submit" className={primaryButtonClass} disabled={saving}>
                  {saving ? "Saving…" : editing ? "Save changes" : `Create ${singular.toLowerCase()}`}
                </button>
                {editing ? (
                  <button type="button" className={secondaryButtonClass} onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>
          </Card>
        ) : (
          <Card title="Read-only" subtitle="Permissions">
            <Empty label="Your role can view this list but cannot make changes." />
          </Card>
        )}
      </div>
    </div>
  );
}

export function optionalString(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function optionalNumber(value: string | undefined): number | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}
