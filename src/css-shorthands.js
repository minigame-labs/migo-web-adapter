// The longhands a shorthand sets: writing one sets every one of them, to what it leaves out as well (CSS Cascade 5, 3), so
// what was said of a longhand before is said no more. Listed for the shorthands something here reads by their parts.
const SIDES = ["Top", "Right", "Bottom", "Left"];
const CORNERS = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"];
const named = (prefix, names) => names.trim().split(/\s+/).map((name) => prefix + name);
const lineOf = (side) => ["Width", "Style", "Color"].map((part) => `border${side}${part}`);

export const LONGHANDS_OF = new Map(Object.entries({
  background: named("background", "Color Image Position PositionX PositionY Size Repeat Origin Clip Attachment"),
  backgroundPosition: ["backgroundPositionX", "backgroundPositionY"],
  margin: SIDES.map((side) => `margin${side}`),
  padding: SIDES.map((side) => `padding${side}`),
  inset: ["top", "right", "bottom", "left"],
  border: [...SIDES.flatMap((side) => [`border${side}`, ...lineOf(side)]), "borderWidth", "borderStyle", "borderColor"],
  borderWidth: SIDES.map((side) => `border${side}Width`),
  borderStyle: SIDES.map((side) => `border${side}Style`),
  borderColor: SIDES.map((side) => `border${side}Color`),
  ...Object.fromEntries(SIDES.map((side) => [`border${side}`, lineOf(side)])),
  borderRadius: CORNERS.map((corner) => `border${corner}Radius`),
  overflow: ["overflowX", "overflowY"],
  gap: ["rowGap", "columnGap"],
  flex: ["flexGrow", "flexShrink", "flexBasis"],
  flexFlow: ["flexDirection", "flexWrap"],
  outline: ["outlineColor", "outlineStyle", "outlineWidth"],
  listStyle: ["listStyleImage", "listStylePosition", "listStyleType"],
  textDecoration: ["textDecorationColor", "textDecorationLine", "textDecorationStyle"],
  transition: named("transition", "Property Duration TimingFunction Delay"),
  animation: named("animation", "Name Duration TimingFunction Delay IterationCount Direction FillMode PlayState"),
}));

/// The shorthands a longhand is set by, the nearest first: `borderTopWidth` by `borderTop`, `borderWidth` and `border`.
export const SHORTHANDS_OF = new Map();
for (const [shorthand, longhands] of LONGHANDS_OF) {
  for (const longhand of longhands) SHORTHANDS_OF.set(longhand, [...(SHORTHANDS_OF.get(longhand) ?? []), shorthand]);
}
