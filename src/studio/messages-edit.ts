/** GUI 編集（グラフの操作・フォーム・表示の切り替え）の文言 */
export type EditMessages = {
  viewModes: { visual: string; split: string; yaml: string };
  undo: string;
  redo: string;
  pickStep: string;
  stepType: string;
  moveUp: string;
  moveDown: string;
  duplicate: string;
  remove: string;
  addAfter: string;
  addInside: string;
  insertVariable: string;
  invalidJson: string;
  jsonHint: string;
  editInYaml: string;
};

export const EDIT_MESSAGES: Record<"ja" | "en", EditMessages> = {
  ja: {
    viewModes: { visual: "グラフ", split: "分割", yaml: "YAML" },
    undo: "元に戻す",
    redo: "やり直す",
    pickStep:
      "グラフのステップを押すと、ここで設定を変えられる。線の ＋ で間にステップを足し、ドラッグで並べ替える",
    stepType: "種類",
    moveUp: "上へ",
    moveDown: "下へ",
    duplicate: "複製",
    remove: "削除",
    addAfter: "後ろに足す",
    addInside: "中に足す",
    insertVariable: "{{ }} を入れる",
    invalidJson: "JSON として読めない",
    jsonHint: "JSON で書く。空にすると項目を消す",
    editInYaml: "この項目は YAML で書き換える",
  },
  en: {
    viewModes: { visual: "Graph", split: "Split", yaml: "YAML" },
    undo: "Undo",
    redo: "Redo",
    pickStep:
      "Click a step in the graph to change its settings here. Use + on a line to add a step there, and drag to reorder",
    stepType: "Type",
    moveUp: "Up",
    moveDown: "Down",
    duplicate: "Duplicate",
    remove: "Delete",
    addAfter: "Add after",
    addInside: "Add inside",
    insertVariable: "Insert {{ }}",
    invalidJson: "Not valid JSON",
    jsonHint: "Write JSON. Leave empty to remove the field",
    editInYaml: "Change this field in the YAML",
  },
};
