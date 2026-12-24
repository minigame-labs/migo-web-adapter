// The property names that are another property's (CSS Cascade 4.1's legacy name aliases, and the `-webkit-` ones a browser
// keeps), and those only written with a prefix, as Chromium 159 has them: each name was set to `inherit`, and the
// declarations that came of it read back. Regenerate it from a browser rather than edit it.

/// Properties that go by their name with `webkit` before it too: `webkitTransform` is `transform`.
const PREFIXED = `
alignContent alignItems alignSelf animation animationDelay animationDirection animationDuration animationFillMode
animationIterationCount animationName animationPlayState animationTimingFunction appRegion appearance
backfaceVisibility backgroundClip backgroundOrigin backgroundSize borderBottomLeftRadius borderBottomRightRadius
borderRadius borderTopLeftRadius borderTopRightRadius boxShadow boxSizing clipPath columnCount columnGap columnRule
columnRuleColor columnRuleStyle columnRuleWidth columnSpan columnWidth columns filter flex flexBasis flexDirection
flexFlow flexGrow flexShrink flexWrap fontFeatureSettings hyphenateCharacter justifyContent mask maskClip
maskComposite maskImage maskOrigin maskPosition maskRepeat maskSize opacity order perspective perspectiveOrigin
printColorAdjust shapeImageThreshold shapeMargin shapeOutside textEmphasis textEmphasisColor textEmphasisPosition
textEmphasisStyle textSizeAdjust transform transformOrigin transformStyle transition transitionDelay
transitionDuration transitionProperty transitionTimingFunction userSelect`;

/// Other names -> the property each is.
const OTHER = `
gridColumnGap:columnGap gridRowGap:rowGap pageBreakAfter:breakAfter pageBreakBefore:breakBefore
pageBreakInside:breakInside webkitBorderAfter:borderBlockEnd webkitBorderAfterColor:borderBlockEndColor
webkitBorderAfterStyle:borderBlockEndStyle webkitBorderAfterWidth:borderBlockEndWidth
webkitBorderBefore:borderBlockStart webkitBorderBeforeColor:borderBlockStartColor
webkitBorderBeforeStyle:borderBlockStartStyle webkitBorderBeforeWidth:borderBlockStartWidth
webkitBorderEnd:borderInlineEnd webkitBorderEndColor:borderInlineEndColor webkitBorderEndStyle:borderInlineEndStyle
webkitBorderEndWidth:borderInlineEndWidth webkitBorderStart:borderInlineStart
webkitBorderStartColor:borderInlineStartColor webkitBorderStartStyle:borderInlineStartStyle
webkitBorderStartWidth:borderInlineStartWidth webkitColumnBreakAfter:breakAfter webkitColumnBreakBefore:breakBefore
webkitColumnBreakInside:breakInside webkitLogicalHeight:blockSize webkitLogicalWidth:inlineSize
webkitMarginAfter:marginBlockEnd webkitMarginBefore:marginBlockStart webkitMarginEnd:marginInlineEnd
webkitMarginStart:marginInlineStart webkitMaxLogicalHeight:maxBlockSize webkitMaxLogicalWidth:maxInlineSize
webkitMinLogicalHeight:minBlockSize webkitMinLogicalWidth:minInlineSize webkitPaddingAfter:paddingBlockEnd
webkitPaddingBefore:paddingBlockStart webkitPaddingEnd:paddingInlineEnd webkitPaddingStart:paddingInlineStart
wordWrap:overflowWrap`;

/// Properties of their own that only have a prefixed name.
export const WEBKIT_PROPERTIES = `
webkitBorderHorizontalSpacing webkitBorderImage webkitBorderVerticalSpacing webkitBoxAlign webkitBoxDecorationBreak
webkitBoxDirection webkitBoxFlex webkitBoxOrdinalGroup webkitBoxOrient webkitBoxPack webkitBoxReflect
webkitFontSmoothing webkitLineBreak webkitLineClamp webkitLocale webkitMaskBoxImage webkitMaskBoxImageOutset
webkitMaskBoxImageRepeat webkitMaskBoxImageSlice webkitMaskBoxImageSource webkitMaskBoxImageWidth
webkitMaskPositionX webkitMaskPositionY webkitPerspectiveOriginX webkitPerspectiveOriginY webkitRtlOrdering
webkitRubyPosition webkitTapHighlightColor webkitTextCombine webkitTextDecorationsInEffect webkitTextFillColor
webkitTextOrientation webkitTextSecurity webkitTextStroke webkitTextStrokeColor webkitTextStrokeWidth
webkitTransformOriginX webkitTransformOriginY webkitTransformOriginZ webkitUserDrag webkitUserModify
webkitWritingMode`.trim().split(/\s+/);

/// name -> the property it is another name of.
export const PROPERTY_ALIASES = new Map([
  ...PREFIXED.trim().split(/\s+/).map((key) => [`webkit${key[0].toUpperCase()}${key.slice(1)}`, key]),
  ...OTHER.trim().split(/\s+/).map((pair) => pair.split(":")),
]);
