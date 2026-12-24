import { projectArchive } from "./export-project";
import { records, type Project } from "./store";

export async function downloadProject(p: Project) {
  const zip = await projectArchive(p, (await records(p.id)) ?? {});
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  const link = document.createElement("a");
  link.download = (p.name.replace(/[^a-zA-Z0-9_\u4e00-\u9fff-]/g, "_").slice(0, 64) || "app") + ".zip";
  link.href = url;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
}
