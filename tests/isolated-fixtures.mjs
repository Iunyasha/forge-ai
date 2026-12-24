// Match the preview compiler. Node only transforms these examples.
import { transform } from "sucrase";

const cases = {
  app: `
    import React, { useMemo } from "react";
    import { Plus } from "lucide-react";
    function Child({ count }: { count: number }) {
      return <p><Plus/>{count}</p>;
    }
    export default function App() {
      const [count] = useStoredState("n", () => 3);
      return <><Child count={useMemo(() => count * 2, [count])}/></>;
    }`,
  keyboard: `
    export default function App() {
      const [n, set] = useState(0);
      useEffect(() => {
        function handle(e) {
          e.preventDefault();
          if (e.key === "ArrowUp") set(i => i + 1);
          if (e.code === "Space" && n === 2) throw Error("second move");
        }
        window.addEventListener("keydown", handle);
        return () => window.removeEventListener("keydown", handle);
      }, [n]);
      return <div>{n}</div>;
    }`,
  child: `
    function Child() { throw Error("nested"); }
    export default function App() { return <section><Child/></section>; }`,
  dom: `
    export default function App() {
      const canvas = useRef(null);
      useEffect(() => { canvas.current.getContext("2d"); }, []);
      return <canvas ref={canvas}/>;
    }`,
};
const output = {};
for (const [name, code] of Object.entries(cases)) {
  output[name] = transform(code, {
    transforms: ["jsx", "typescript", "imports"], jsxRuntime: "classic", production: true,
  }).code;
}
process.stdout.write(JSON.stringify(output));
