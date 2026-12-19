import type { Messages } from "./messages.ts";

type Props = {
  t: Messages;
  variables: string[];
  disabled: boolean;
  onPick: (variable: string) => void;
};

/** そのステップから引ける値を選んで、テンプレートの {{ }} として入れる */
export function VariableMenu({ t, variables, disabled, onPick }: Props) {
  return (
    <select
      className="variable-menu"
      value=""
      disabled={disabled}
      onChange={function pick(event) {
        if (event.target.value !== "") {
          onPick(event.target.value);
        }
      }}
    >
      <option value="">{t.insertVariable}</option>
      {variables.map(function renderVariable(variable) {
        return (
          <option key={variable} value={variable}>
            {variable}
          </option>
        );
      })}
    </select>
  );
}
