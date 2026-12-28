import type { Print } from "@/lib/catalogue";

/** Overprinted shapes, slightly out of register like the real thing. */
export function PrintArt({ print }: { print: Print }) {
  const [first, second] = print.inks;
  return (
    <svg viewBox="0 0 300 400" role="img" aria-label={print.title} className="block w-full">
      <rect width="300" height="400" fill="#fbf6ea" />
      <g style={{ mixBlendMode: "multiply" }}>
        {print.shape === "tide" && (
          <>
            <circle cx="150" cy="150" r="86" fill={first} />
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <path
                key={row}
                d={`M24 ${200 + row * 30} q 32 -18 63 0 t 63 0 t 63 0 t 63 0 v 15 q -32 -18 -63 0 t -63 0 t -63 0 t -63 0 z`}
                fill={second}
                style={{ mixBlendMode: "multiply" }}
              />
            ))}
          </>
        )}
        {print.shape === "orchard" &&
          [0, 1, 2, 3].flatMap((row) =>
            [0, 1, 2].map((column) => {
              const x = 72 + column * 78;
              const y = 72 + row * 84;
              return (
                <g key={`${row}-${column}`}>
                  <circle cx={x} cy={y} r="33" fill={first} />
                  <circle
                    cx={x + 9}
                    cy={y + 12}
                    r={row === 1 && column === 2 ? 22 : 11}
                    fill={second}
                    style={{ mixBlendMode: "multiply" }}
                  />
                </g>
              );
            }),
          )}
        {print.shape === "signal" && (
          <>
            {[150, 118, 86, 54].map((radius, index) => (
              <path
                key={radius}
                d={`M${150 - radius} 300 a ${radius} ${radius} 0 0 1 ${radius * 2} 0 z`}
                fill={index % 2 ? second : first}
                style={{ mixBlendMode: "multiply" }}
              />
            ))}
            <rect x="142" y="60" width="16" height="250" fill={second} />
          </>
        )}
      </g>
    </svg>
  );
}
