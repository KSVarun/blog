// Fireflies stay still among the leaves in the two night gardens.
const lights = [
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

export function GardenLights({ day }: { day: boolean }) {
  return (
    <div className="garden-lights" aria-hidden="true">
      <div className="temple-lamps">
        <div className="diya">
          <i />
        </div>
        <div className="diya">
          <i />
        </div>
      </div>
      {!day &&
        lights.map(([x, y], i) => (
          <i
            className="firefly"
            key={i}
            style={{
              left: x + "%",
              top: y + "%",
            }}
          />
        ))}
    </div>
  );
}
