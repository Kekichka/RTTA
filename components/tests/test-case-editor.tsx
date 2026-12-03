"use client";

import { useState } from "react";
import { PRIORITIES, TEST_TYPES, TEST_TYPE_LABELS, type Priority, type RequirementSummary, type TestCase, type TestType } from "@/src/domain";
import { Button, Field, Modal, Select, TextArea, TextInput } from "../ui";

export interface EditorValues {
  requirementId: string;
  title: string;
  description: string;
  type: TestType;
  priority: Priority;
  preconditions: string[];
  steps: string[];
  expectedResult: string;
  testData: string;
}

const toLines = (s: string) => s.split("\n").map((x) => x.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean);

export function TestCaseEditor({
  open,
  onClose,
  testCase,
  requirements,
  defaultRequirementId,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  testCase: TestCase | null; // null = create a manual test case
  requirements: RequirementSummary[];
  defaultRequirementId?: string;
  onSave: (values: EditorValues) => Promise<void>;
}) {
  const [v, setV] = useState(() => ({
    requirementId: testCase?.requirementId ?? defaultRequirementId ?? requirements[0]?.id ?? "",
    title: testCase?.title ?? "",
    description: testCase?.description ?? "",
    type: testCase?.type ?? ("positive" as TestType),
    priority: testCase?.priority ?? ("medium" as Priority),
    preconditions: (testCase?.preconditions ?? []).join("\n"),
    steps: (testCase?.steps ?? []).join("\n"),
    expectedResult: testCase?.expectedResult ?? "",
    testData: testCase?.testData ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }));

  const save = async () => {
    const e: Record<string, string> = {};
    if (!v.requirementId) e.requirementId = "Choose a requirement";
    if (!v.title.trim()) e.title = "Title is required";
    if (toLines(v.steps).length === 0) e.steps = "Add at least one step";
    if (!v.expectedResult.trim()) e.expectedResult = "Expected result is required";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await onSave({
        ...v,
        title: v.title.trim(),
        description: v.description.trim(),
        expectedResult: v.expectedResult.trim(),
        testData: v.testData.trim(),
        preconditions: toLines(v.preconditions),
        steps: toLines(v.steps),
      });
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={testCase ? `Edit ${testCase.code}` : "New manual test case"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} onClick={save}>Save</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Title" htmlFor="tc-title" error={errors.title}>
            <TextInput id="tc-title" value={v.title} maxLength={300} onChange={(e) => set("title", e.target.value)} />
          </Field>
        </div>
        <Field label="Linked requirement" htmlFor="tc-req" error={errors.requirementId}>
          <Select id="tc-req" value={v.requirementId} onChange={(e) => set("requirementId", e.target.value)}>
            {requirements.map((r) => <option key={r.id} value={r.id}>{r.code} — {r.title}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Type" htmlFor="tc-type">
            <Select id="tc-type" value={v.type} onChange={(e) => set("type", e.target.value as TestType)}>
              {TEST_TYPES.map((t) => <option key={t} value={t}>{TEST_TYPE_LABELS[t]}</option>)}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="tc-priority">
            <Select id="tc-priority" value={v.priority} onChange={(e) => set("priority", e.target.value as Priority)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
            </Select>
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Description" htmlFor="tc-desc">
            <TextArea id="tc-desc" rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
        </div>
        <Field label="Preconditions" htmlFor="tc-pre" hint="One per line">
          <TextArea id="tc-pre" rows={4} value={v.preconditions} onChange={(e) => set("preconditions", e.target.value)} />
        </Field>
        <Field label="Steps" htmlFor="tc-steps" hint="One step per line" error={errors.steps}>
          <TextArea id="tc-steps" rows={4} value={v.steps} onChange={(e) => set("steps", e.target.value)} />
        </Field>
        <Field label="Expected result" htmlFor="tc-expected" error={errors.expectedResult}>
          <TextArea id="tc-expected" rows={3} value={v.expectedResult} onChange={(e) => set("expectedResult", e.target.value)} />
        </Field>
        <Field label="Test data" htmlFor="tc-data">
          <TextArea id="tc-data" rows={3} value={v.testData} onChange={(e) => set("testData", e.target.value)} />
        </Field>
      </div>
      {errors.form && <p role="alert" className="mt-4 text-sm text-rose-300">{errors.form}</p>}
    </Modal>
  );
}
