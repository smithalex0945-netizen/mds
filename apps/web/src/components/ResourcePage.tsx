"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/api";
import {
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageHeader,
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
        setNotice("Created.");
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

  const showForm = editing ? props.canEdit : props.canCreate;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader eyebrow={props.eyebrow} title={props.title} detail={props.detail} />
      {error ? <ErrorBox message={error} /> : null}
      {notice ? <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</p> : null}

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card title={`${props.title} (${items.length})`}>
          {loading ? (
            <Loading />
          ) : items.length === 0 ? (
            <Empty label={`No ${props.title.toLowerCase()} yet.`} />
          ) : (
            <div className="divide-y divide-slate-100">
              {items.map((item) => {
                const row = props.renderRow(item);
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium text-slate-950">{row.primary}</p>
                      {row.secondary ? <p className="text-sm text-slate-500">{row.secondary}</p> : null}
                    </div>
                    {props.canEdit ? (
                      <button type="button" className={secondaryButtonClass} onClick={() => setEditing(item)}>
                        Edit
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {showForm ? (
          <Card title={editing ? `Edit ${props.title.slice(0, -1)}` : `Add ${props.title.slice(0, -1)}`}>
            <form onSubmit={onSubmit} className="space-y-4">
              {props.fields
                .filter((field) => !(editing && field.createOnly))
                .map((field) => (
                  <Field key={field.key} label={field.label}>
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
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        checked={values[field.key] === "true"}
                        onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.checked ? "true" : "false" }))}
                      />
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
              <div className="flex gap-2">
                <button type="submit" className={primaryButtonClass} disabled={saving}>
                  {saving ? "Saving…" : editing ? "Save changes" : "Create"}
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
          <Card title="Read-only">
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
