"use client";

import { FileUp } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button, Field, TextArea, TextInput } from "../ui";

export const EXAMPLE_REQUIREMENT = {
  title: "Password reset via email",
  description:
    "As a registered user, I want to reset my password using my email address so that I can regain access to my account.",
};

const MAX_FILE_BYTES = 200_000;

export function RequirementForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  showExample,
}: {
  initial?: { title: string; description: string };
  submitLabel: string;
  onSubmit: (data: { title: string; description: string }) => Promise<void>;
  onCancel?: () => void;
  showExample?: boolean;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [errors, setErrors] = useState<{ title?: string; description?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const validate = () => {
    const e: typeof errors = {};
    if (!title.trim()) e.title = "Title is required";
    if (description.trim().length < 10) e.description = "Describe the requirement in at least 10 characters";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev?: FormEvent) => {
    ev?.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      await onSubmit({ title: title.trim(), description: description.trim() });
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const importFile = async (file: File) => {
    if (!/\.(txt|md)$/i.test(file.name)) return setErrors({ form: "Only .txt and .md files are supported." });
    if (file.size > MAX_FILE_BYTES) return setErrors({ form: "The file is too large (max 200 KB)." });
    const text = (await file.text()).trim();
    if (!text) return setErrors({ form: "The file is empty." });
    setDescription(text);
    if (!title.trim()) setTitle(file.name.replace(/\.(txt|md)$/i, "").replace(/[-_]+/g, " ").slice(0, 200));
    setErrors({});
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Title" htmlFor="req-title" error={errors.title}>
        <TextInput
          id="req-title"
          value={title}
          maxLength={200}
          placeholder="Short name, e.g. “Password reset via email”"
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <Field
        label="Requirement / user story"
        htmlFor="req-desc"
        error={errors.description}
        hint="Paste a user story, a requirement or acceptance criteria. Any language is supported."
      >
        <TextArea
          id="req-desc"
          rows={7}
          value={description}
          maxLength={20000}
          placeholder="As a <role>, I want <goal> so that <benefit>…"
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      {errors.form && <p role="alert" className="text-sm text-rose-300">{errors.form}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" loading={saving}>{submitLabel}</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
        <div className="ml-auto flex flex-wrap gap-2">
          {showExample && (
            <Button variant="ghost" size="sm" onClick={() => { setTitle(EXAMPLE_REQUIREMENT.title); setDescription(EXAMPLE_REQUIREMENT.description); setErrors({}); }}>
              Use example
            </Button>
          )}
          <Button variant="ghost" size="sm" icon={<FileUp className="h-4 w-4" />} onClick={() => fileRef.current?.click()}>
            Import .txt / .md
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,text/plain,text/markdown"
            hidden
            data-testid="requirement-file"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }}
          />
        </div>
      </div>
    </form>
  );
}
