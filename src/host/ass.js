/** Convert #RRGGBB plus opacity to ASS's &HAABBGGRR representation. */
function assColor(hex, opacity = 1) {
  const value = hex.replace("#", "");
  const rr = value.slice(0, 2);
  const gg = value.slice(2, 4);
  const bb = value.slice(4, 6);
  const alpha = Math.max(0, Math.min(255, Math.round((1 - opacity) * 255)))
    .toString(16)
    .padStart(2, "0");
  return `&H${alpha}${bb}${gg}${rr}`.toUpperCase();
}

function assTime(ms) {
  const csTotal = Math.max(0, Math.round(ms / 10));
  const cs = csTotal % 100;
  const totalSeconds = Math.floor(csTotal / 100);
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60) % 60;
  const h = Math.floor(totalSeconds / 3600);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/**
 * Escape user text for an ASS Dialogue line. Unicode full-width braces and
 * slashes preserve the visible characters without activating override tags.
 */
function assText(text) {
  return text
    .replaceAll("\\", "＼")
    .replaceAll("{", "｛")
    .replaceAll("}", "｝")
    .replace(/\r\n?|\n/g, "\\N");
}

function alignmentFor(value) {
  if (value === "top") return 8;
  if (value === "center") return 5;
  return 2;
}

/**
 * Generate a deterministic ASS subtitle layer shared by titles and captions.
 * Coordinates use the same pixel canvas as the project, so preview and export
 * share one set of sizes and positions.
 */
export function buildAss(project) {
  const textClips = project.clips
    .filter((clip) => clip.type === "text")
    .sort((a, b) => a.startMs - b.startMs);
  if (textClips.length === 0) return "";
  const { width, height } = project.canvas;
  const marginH = Math.round(width * 0.055);
  const marginV = Math.round(height * 0.065);
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
  ];
  const dialogues = [];
  textClips.forEach((clip, index) => {
    const style = clip.style;
    const opaqueBox = style.backgroundOpacity > 0.001;
    const name = `Cf${index}`;
    const primary = assColor(style.color, 1);
    const boxOrOutline = opaqueBox
      ? assColor(style.background, style.backgroundOpacity)
      : assColor("#000000", 0);
    const shadow = assColor("#000000", opaqueBox ? 0 : 0.72);
    const borderStyle = opaqueBox ? 3 : 1;
    const outline = opaqueBox ? Math.max(4, Math.round(style.fontSize * 0.22)) : 0;
    const shadowDepth = opaqueBox ? 0 : Math.max(1, Math.round(style.fontSize * 0.045));
    lines.push(
      `Style: ${name},Microsoft YaHei,${style.fontSize},${primary},${primary},${boxOrOutline},${shadow},${style.bold ? -1 : 0},0,0,0,100,100,0,0,${borderStyle},${outline},${shadowDepth},${alignmentFor(style.align)},${marginH},${marginH},${marginV},1`,
    );
    const endMs = clip.startMs + clip.durationMs;
    dialogues.push(`Dialogue: 0,${assTime(clip.startMs)},${assTime(endMs)},${name},,0,0,0,,${assText(clip.text)}`);
  });
  lines.push("", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text", ...dialogues, "");
  return lines.join("\r\n");
}
