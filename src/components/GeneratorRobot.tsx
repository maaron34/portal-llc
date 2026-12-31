/** The Concrete Generator's robot. Its parts are animated by driveway-generator.css on the Generator page only. */
export default function GeneratorRobot() {
  return (
    <svg viewBox="0 0 160 150" xmlns="http://www.w3.org/2000/svg">
      <rect x="74" y="4" width="12" height="16" rx="3" fill="#6b6b6b" />
      <circle cx="80" cy="6" r="6" fill="#fbbf24" />
      <rect x="34" y="18" width="92" height="56" rx="14" fill="#d4cfc7" />
      <rect x="46" y="30" width="68" height="32" rx="8" fill="#1a1a1a" />
      <circle className="dg-eye" cx="64" cy="46" r="7" fill="#7fb89c" />
      <circle className="dg-eye" cx="96" cy="46" r="7" fill="#7fb89c" />
      <rect x="70" y="74" width="20" height="8" fill="#6b6b6b" />
      <rect x="28" y="82" width="104" height="56" rx="12" fill="#e8e5e0" />
      <rect x="44" y="94" width="72" height="20" rx="4" fill="#3d7a5f" />
      <rect x="50" y="100" width="12" height="8" rx="2" fill="#7fb89c" />
      <rect x="66" y="100" width="12" height="8" rx="2" fill="#7fb89c" />
      <rect x="82" y="100" width="12" height="8" rx="2" fill="#7fb89c" />
      <rect x="98" y="100" width="12" height="8" rx="2" fill="#7fb89c" />
      <rect x="44" y="120" width="72" height="8" rx="4" fill="#6b6b6b" />
      <rect x="8" y="90" width="20" height="10" rx="5" fill="#d4cfc7" />
      <g className="dg-arm">
        <rect x="118" y="90" width="34" height="10" rx="5" fill="#d4cfc7" />
        <rect x="146" y="78" width="10" height="26" rx="3" fill="#6b6b6b" />
      </g>
      <rect x="40" y="138" width="20" height="10" rx="3" fill="#4a4a4a" />
      <rect x="100" y="138" width="20" height="10" rx="3" fill="#4a4a4a" />
    </svg>
  );
}
