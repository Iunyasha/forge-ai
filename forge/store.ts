export type Version = {
  code: string;
  request: string;
  summary: string;
  evidence?: import("./validation").Evidence;
  source: string;
  at: number;
};
export type Project = {
  id: string;
  name: string;
  kind: string;
  updated: number;
  versions: Version[];
  current: number;
};
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("forge-studio", 1);
    req.onupgradeneeded = () => {
      for (const s of ["projects", "records"]) req.result.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
async function visit<T>(
  table: "projects" | "records",
  op: (s: IDBObjectStore) => IDBRequest<T>,
  write = false,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, write ? "readwrite" : "readonly"),
      r = op(tx.objectStore(table));
    tx.oncomplete = () => resolve(r.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const projects = async () =>
  (await visit<Project[]>("projects", (s) => s.getAll())).sort(
    (a, b) => b.updated - a.updated,
  );
export const save = (p: Project) =>
  visit("projects", (s) => s.put(p, p.id), true);
export const records = (id: string) =>
  visit<Record<string, unknown> | undefined>("records", (s) => s.get(id));
export const persist = (id: string, v: Record<string, unknown>) =>
  visit("records", (s) => s.put(v, id), true);
export const remove = (id: string) =>
  Promise.all([
    visit("projects", (s) => s.delete(id), true),
    visit("records", (s) => s.delete(id), true),
  ]);
