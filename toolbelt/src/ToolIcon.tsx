import { iconUrl, type ToolEntry } from "./tools";

/** A tool's picture with the site's rounded corners, or its first letter on its colour until the picture exists. */
export function ToolIcon({ tool, size }: { tool: ToolEntry; size: number }) {
  const url = iconUrl(tool.icon);
  const shape = "flex-none rounded-[22%] shadow-[0_1px_2px_rgba(0,0,0,.12),0_4px_10px_-4px_rgba(0,0,0,.25)] ring-1 ring-black/5";
  if (url) return <img src={url} alt="" width={size} height={size} className={shape} />;
  return (
    <span aria-hidden className={`${shape} flex items-center justify-center font-semibold text-white`} style={{ width: size, height: size, background: tool.color, fontSize: size * 0.45 }}>
      {tool.name.en[0]}
    </span>
  );
}
