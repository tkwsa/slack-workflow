import type { StepType } from "../workflow/schema.ts";
import { STEP_TYPES } from "./edit/step-catalog.ts";
import { splitPath } from "./edit/yaml-document.ts";
import type { Messages } from "./messages.ts";
import type { GuiEdit } from "./use-gui-edit.ts";

type Props = { t: Messages; path: string; type: StepType; gui: GuiEdit };

/** ステップの種類の切り替えと、並べ替え・複製・削除・追加のボタン */
export function InspectorActions({ t, path, type, gui }: Props) {
  const { seq, index } = splitPath(path);
  // loop の中には loop を書けない
  const types = seq.endsWith(".steps")
    ? STEP_TYPES.filter(function notLoop(candidate) {
        return candidate !== "loop";
      })
    : STEP_TYPES;
  const disabled = !gui.enabled;

  function button(label: string, action: () => void) {
    return (
      <button type="button" disabled={disabled} onClick={action}>
        {label}
      </button>
    );
  }

  return (
    <div className="inspector-actions">
      <label className="inspector-field">
        <span>{t.stepType}</span>
        <select
          value={type}
          disabled={disabled}
          onChange={function change(event) {
            gui.changeType(path, event.target.value as StepType);
          }}
        >
          {types.map(function renderType(candidate) {
            return (
              <option key={candidate} value={candidate}>
                {candidate}
              </option>
            );
          })}
        </select>
      </label>
      <div className="inspector-buttons">
        {button(t.moveUp, function up() {
          gui.move(path, seq, index - 1);
        })}
        {button(t.moveDown, function down() {
          gui.move(path, seq, index + 2);
        })}
        {button(t.duplicate, function duplicate() {
          gui.duplicate(path);
        })}
        {button(t.addAfter, function addAfter() {
          gui.insert(seq, index + 1, "template");
        })}
        {type === "loop"
          ? button(t.addInside, function addInside() {
              gui.insert(`${path}.steps`, Number.MAX_SAFE_INTEGER, "template");
            })
          : null}
        {button(t.remove, function remove() {
          gui.remove(path);
        })}
      </div>
    </div>
  );
}
