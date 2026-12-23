import { useEffect, useRef } from "react";
import {
  AudioLines,
  ChartNoAxesCombined,
  CircleCheck,
  Grid2x2,
  ListTodo,
  Play,
  SlidersHorizontal,
  Wallet,
  Zap,
} from "lucide-react";
import { demos } from "./templates";

export function Waves() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    function draw() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        scale = Math.min(2, window.devicePixelRatio || 1);
      if (!w || !h) return;
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.scale((w * scale) / 1440, (h * scale) / 540);
      function line(
        right: boolean,
        t: number,
        a: number,
        lw: number,
        blur: number,
        offset = 0,
      ) {
        ctx.beginPath();
        if (right) {
          ctx.moveTo(740, 370);
          ctx.bezierCurveTo(
            1140,
            365 - 100 * t,
            1150 + 135 * t,
            105 + t * 375 + offset,
            1510,
            160 + 180 * t + offset,
          );
        } else {
          ctx.moveTo(-40, 119 + 250 * t + offset);
          ctx.bezierCurveTo(
            148,
            315 + t * 92 + offset,
            280,
            350 - 220 * t + offset,
            720,
            310 + 10 * t,
          );
        }
        ctx.strokeStyle = right
          ? "rgba(" +
            Math.round(50 + 58 * t) +
            "," +
            Math.round(136 - 48 * t) +
            ",255," +
            a +
            ")"
          : "rgba(57," + Math.round(119 + 56 * t) + ",255," + a + ")";
        ctx.lineWidth = lw;
        ctx.filter = blur ? "blur(" + blur + "px)" : "none";
        ctx.stroke();
      }
      for (const r of [true, false]) {
        for (let i = 0; i < 11; i++) line(r, i / 10, 0.052, 38, 31);
        for (let i = 0; i < 81; i++)
          line(r, i / 80, 0.28 * (1 - i / 100), 0.85, 0);
        for (let i = 0; i < 18; i++) line(r, i / 17, 0.075, 0.78, 0, 45);
      }
    }
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, []);
  return <canvas ref={ref} className="waves" aria-hidden />;
}

function Dashboard() {
  const path =
    "M0 74 Q12 70 18 59 T40 60 T64 54 T91 49 T115 45 T139 39 T169 32 T198 36 T219 34 T250 21 T275 23 T300 14 T324 11";
  return (
    <div className="mini dashboard">
      <aside>
        <Wallet size={14} fill="#5366f5" color="#5366f5" />
        <Grid2x2 />
        <ChartNoAxesCombined />
        <SlidersHorizontal />
      </aside>
      <div className="dashContent">
        <div className="flexline">
          <b>Overview</b>
          <div className="mini-avatar" />
        </div>
        <div className="amounts">
          <div>
            <span>Total Balance</span>
            <strong>¥ 12,154.00</strong>
            <em>+ 12.8 %</em>
          </div>
          <div>
            <span>Income</span>
            <b>¥ 12,800</b>
          </div>
          <div>
            <span>Expenses</span>
            <b>¥ 646</b>
          </div>
        </div>
        <section>
          <div className="flexline">
            <b>Balance trend</b>
            <span>This month &nbsp; ⌄</span>
          </div>
          <svg viewBox="0 0 324 86">
            <defs>
              <linearGradient id="finance" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#5876ff" stopOpacity=".34" />
                <stop offset="1" stopColor="#5876ff" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[17, 42, 67].map((i) => (
              <path
                key={i}
                d={"M0 " + i + "H324"}
                stroke="#f0f1f8"
                strokeDasharray="3 2"
              />
            ))}
            <path d={path + " V86H0Z"} fill="url(#finance)" />
            <path d={path} strokeWidth="2" fill="none" stroke="#4d68ff" />
            <circle
              cx="250"
              cy="21"
              r="4"
              stroke="#fff"
              strokeWidth="1.7"
              fill="#4060f8"
            />
          </svg>
        </section>
      </div>
    </div>
  );
}
function Mountain() {
  return (
    <div className="mini mountain">
      <div className="flexline">
        <b>◩ &nbsp;NORTH</b>
        <span>Work　　 About　　 Contact</span>
      </div>
      <div className="photocopy">
        <small>T R A V E L　 J O U R N A L</small>
        <strong>Wanderlust</strong>
        <p>Explore the collection</p>
      </div>
      <div className="dots">●　○　○</div>
    </div>
  );
}
function Focus() {
  return (
    <div className="mini focus">
      <div className="flexline">
        <b>✦ &nbsp;Flow</b>
        <AudioLines size={12} />
      </div>
      <svg viewBox="0 0 400 240" preserveAspectRatio="none">
        {Array.from({ length: 96 }, (_, i) => (
          <circle
            key={i}
            cx={((i * 174.321) % 400).toFixed(2)}
            cy={((i * i * 812.31) % 149).toFixed(2)}
            r={i % 9 === 0 ? 1 : 0.5}
            fill="white"
            opacity={i % 3 === 1 ? 0.89 : 0.48}
          />
        ))}
        {["#ab85cc", "#8766ac", "#664c91", "#473474", "#2c2359", "#1c183c"].map(
          (color, j) => {
            const heights = Array.from({ length: 201 }, (_, i) => {
              const x = i * 2,
                valley = 1 - Math.abs(x - 190) / 235;
              const y =
                115 +
                j * 13 +
                valley * (55 - j * 6) +
                Math.sin(x / 47 + j * 23) * 12 +
                Math.sin(i * 0.28 + j * 112) * 4 +
                Math.sin(i * 0.47 + j) * 2 +
                Math.sin(i * 931.91) * 1.45;
              return x + "," + y.toFixed(2);
            });
            return (
              <polygon
                key={color}
                fill={color}
                points={"0,240 " + heights.join(" ") + " 400,240"}
              />
            );
          },
        )}
      </svg>
      <div className="timerface">
        <small>F O C U S</small>
        <strong>25:00</strong>
        <div>
          <Play size={10} fill="currentColor" />
          开始专注
        </div>
      </div>
    </div>
  );
}
export function Cover({ kind }: { kind: string }) {
  return (
    <div className="cover">
      {kind === "money" ? (
        <Dashboard />
      ) : kind === "photo" ? (
        <Mountain />
      ) : kind === "timer" ? (
        <Focus />
      ) : (
        <div className={"mini miniList " + kind}>
          <span>
            {kind === "habit" ? (
              <Zap />
            ) : kind === "tasks" ? (
              <ListTodo />
            ) : (
              <Grid2x2 />
            )}
          </span>
          <b>{demos.find((d) => d.id === kind)?.label || "React App"}</b>
          {[1, 2, 3].map((i) => (
            <div key={i}>
              <CircleCheck size={13} />
              <i style={{ width: 70 - i * 10 + "%" }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export function Gallery({
  open,
  all = false,
}: {
  open: (id: string) => void;
  all?: boolean;
}) {
  return (
    <div className="cards">
      {demos.slice(0, all ? 5 : 3).map((d) => (
        <button
          type="button"
          key={d.id}
          className="demo"
          onClick={() => open(d.id)}
        >
          <Cover kind={d.id} />
          <div className="caption">
            <b>{d.title}</b>
            <span>{d.tag}</span>
          </div>
        </button>
      ))}
    </div>
  );
}
