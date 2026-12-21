export type IconName =
  | "home"
  | "bell"
  | "clock"
  | "settings"
  | "search"
  | "chart"
  | "qr"
  | "camera"
  | "users"
  | "building"
  | "wallet"
  | "check"
  | "shield"
  | "list"
  | "logout"
  | "grid" | "menu" | "close" | "collapse" | "expand" | "sun" | "pin" | "arrow" | "chevron";

const PATHS: Record<IconName, string> = {
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6 6 18",
  collapse: "M15 6l-6 6 6 6M4 4v16",
  expand: "M9 6l6 6-6 6M4 4v16",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5",
  pin: "M9 3h6l-1 7 4 4H6l4-4-1-7M12 14v7",
  arrow: "M4 12h16M14 6l6 6-6 6",
  chevron: "M9 6l6 6-6 6",
  home: "M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z",
  bell: "M6 9a6 6 0 1 1 12 0c0 6 3 7 3 7H3s3-1 3-7 M10 20a2 2 0 0 0 4 0",
  clock: "M12 7v5l3 2 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18",
  settings: "M4 7h10M18 7h2M4 12h2M10 12h10M4 17h12M14 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0M6 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M20 20l-3.2-3.2",
  chart: "M4 19V10M10 19V5M16 19v-7M22 19H2",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z",
  camera: "M4 8h3l2-2h6l2 2h3v11H4z M12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7",
  users: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M2 20a6 6 0 0 1 12 0 M16 6.5a3 3 0 0 1 0 6 M16 14.2A6 6 0 0 1 22 20",
  building: "M5 21V4h9v17 M14 9h5v12 M3 21h18 M8 8h2 M8 12h2 M8 16h2",
  wallet: "M3 7h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z M3 7l2-3h12 M16 13h3",
  check: "M5 12.5 9.2 17 19 7",
  shield: "M12 3 5 6v6c0 4.5 3 7.2 7 8 4-0.8 7-3.5 7-8V6z",
  list: "M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01",
  logout: "M9 6H5v12h4 M10 12h10 M16 8l4 4-4 4",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export function moduleIcon(id: string): IconName {
  const map: Record<string, IconName> = {
    bmb: "chart",
    incidents: "shield",
    onoff: "clock",
    "patrol-admin": "qr",
    "patrol-field": "camera",
    "cs-admin": "users",
    "cs-resident": "building",
    finance: "wallet",
    tasks: "check",
  };
  return map[id] ?? "grid";
}
