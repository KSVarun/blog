// Lamps share the print's coordinates, so they stay on their tread or on
// the water as the garden moves with the phone. Positions are in percent.
const steps = [
  [30, 67.5, 3.8],
  [66.5, 67.5, 3.8],
  [36, 78.4, 5.4],
  [64, 78.4, 5.4],
  [31.5, 87.4, 6.8],
  [68.5, 87.4, 6.8],
];
const landing = [
  [41.5, 88, 1.7],
  [56, 88, 1.7],
];
const water = [
  [20, 71.5, 1.3],
  [80, 71.5, 1.3],
  [14, 76, 1.9],
  [86, 76, 1.9],
];

function Diyas({ places, kind }: { places: number[][]; kind: string }) {
  return (
    <div className={kind}>
      {places.map(([x, y, width], i) => (
        <div
          key={x}
          className="diya"
          style={{
            left: x + "%",
            top: y + "%",
            width: width + "%",
            animationDelay: -i * 0.57 + "s",
          }}
        >
          <i />
        </div>
      ))}
    </div>
  );
}

// Confine the insects to the plantings. Their pulses run independently.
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
      <Diyas places={steps} kind="step-lamps" />
      <Diyas places={landing} kind="landing-lamps" />
      {!day && (
        <>
          <Diyas places={water} kind="floating-lamps" />
          {lights.map(([x, y], i) => (
            <i
              className="firefly"
              key={i}
              style={{
                left: x + "%",
                top: y + "%",
                animationDelay: -i * 1.38 + "s",
                animationDuration: 5.1 + (i % 6) * 0.68 + "s",
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}
