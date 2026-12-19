import { useMemo } from "react";
import type { StepType } from "../workflow/schema.ts";
import { toText } from "./edit/field-value.ts";
import { type FieldSpec, STEP_FIELDS } from "./edit/step-catalog.ts";
import { rawStep } from "./edit/yaml-fields.ts";
import { FieldInput } from "./field-input.tsx";
import { InspectorActions } from "./inspector-actions.tsx";
import type { Messages } from "./messages.ts";
import type { GuiEdit } from "./use-gui-edit.ts";

const ID: FieldSpec = { key: "id", kind: "text", required: true };
const CONDITION: FieldSpec = { key: "if", kind: "json" };

type Props = {
  t: Messages;
  source: string;
  gui: GuiEdit;
  variables: string[];
};

/** 選んだステップの設定。項目を変えると YAML を書き換える */
export function Inspector({ t, source, gui, variables }: Props) {
  const path = gui.selected;
  // 打つたびに描き直すので、YAML を読み直すのは文書か選んだステップが変わったときだけにする
  const raw = useMemo(
    function readStep() {
      return path === null ? null : rawStep(source, path);
    },
    [source, path],
  );
  if (
    path === null ||
    raw === null ||
    typeof raw.type !== "string" ||
    !Object.hasOwn(STEP_FIELDS, raw.type)
  ) {
    return <p className="muted inspector-empty">{t.pickStep}</p>;
  }
  const type = raw.type as StepType;
  const disabled = !gui.enabled;

  function field(spec: FieldSpec) {
    const value = raw?.[spec.key];
    return (
      <div key={spec.key} className="inspector-field">
        <span>{spec.key}</span>
        <FieldInput
          key={`${path}:${spec.key}:${toText(spec.kind, value)}`}
          t={t}
          spec={spec}
          value={value}
          variables={variables}
          disabled={disabled}
          onCommit={function commit(next) {
            if (path !== null) {
              gui.setField(path, spec.key, next);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="inspector">
      <InspectorActions t={t} path={path} type={type} gui={gui} />
      {field(ID)}
      {STEP_FIELDS[type].map(field)}
      {field(CONDITION)}
    </div>
  );
}
