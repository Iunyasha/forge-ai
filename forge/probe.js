// Only run inside the disposable inspection frame. A submit button without
// any fields can open a form or create a row, but should never silently fail.
export async function probeAddAction(root) {
  const button = Array.from(root.querySelectorAll("form button:not(:disabled)")).find(b => {
    if (b.type !== "submit" || !b.form || !b.getClientRects().length) return false;
    if (b.form.querySelector("input,textarea,select,[contenteditable]")) return false;
    const label = (b.getAttribute("aria-label") || b.title || b.textContent).trim();
    return /^(?:[+＋]|新增|添加|新建|add\b|create\b)/i.test(label) || b.querySelector(".lucide-plus");
  });
  if (!button) return;
  // Also allow inputs outside the form bound via state or the form attribute.
  const fields = root.querySelectorAll("input:not([type=hidden]),textarea,select,[contenteditable]");
  if (Array.from(fields).some(el => el.getClientRects().length &&
    !/search|搜索|查找|筛选/i.test([el.type, el.placeholder, el.getAttribute("aria-label")].join(" ")))) return;
  const body = root.ownerDocument.body;
  const before = body.innerHTML;
  button.click();
  await new Promise(resolve => setTimeout(resolve, 180));
  if (body.innerHTML === before) {
    throw Error("新增按钮提交了空表单，点击后页面没有变化。请在新增表单中直接显示名称输入框和提交按钮，输入后能新增记录。");
  }
}
