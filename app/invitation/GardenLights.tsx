import type { Garden } from "./garden";

// Keep flight centers among the leaves, outside the inscription.
const edges = [
  [8, 24],
  [22, 12],
  [30, 6],
  [62, 9],
  [83, 14],
  [94, 28],
  [6, 42],
  [17, 46],
  [26, 53],
  [72, 47],
  [80, 55],
  [94, 43],
  [10, 58],
  [17, 65],
  [7, 76],
  [21, 82],
  [79, 72],
  [94, 63],
  [88, 80],
  [30, 65],
  [67, 67],
  [34, 84],
  [68, 88],
  [91, 94],
  [14, 96],
];
const lights = [
  ...edges,
  [39, 8],
  [61, 6],
  [33, 57],
  [64, 60],
  [39, 76],
  [62, 81],
];

function DiyaPair() {
  return (
    <>
      <div className="diya">
        <i />
      </div>
      <div className="diya">
        <i />
      </div>
    </>
  );
}

export function GardenLights({ garden }: { garden: Garden }) {
  return (
    <div className="garden-lights" aria-hidden="true">
      <div className="step-lamps">
        <DiyaPair />
      </div>
      {garden !== "blue" && (
        <div className="sanctum">
          <img
            className="shivalinga"
            src="/moonlit-garden/shivalinga.svg"
            alt=""
            draggable={false}
          />
          <DiyaPair />
        </div>
      )}
      {garden !== "day" &&
        lights.map(([x, y], i) => (
          <i
            className="firefly"
            data-wide={i >= edges.length || undefined}
            key={i}
            style={{
              left: x + "%",
              top: y + "%",
              animationDuration: `${9000 + ((i * 733) % 6800)}ms, ${
                3100 + (i % 6) * 510
              }ms`,
              animationDelay: `-${i * 2370}ms, -${i * 1630}ms`,
              animationDirection: i % 2 ? "reverse, normal" : "normal",
            }}
          />
        ))}
    </div>
  );
}
