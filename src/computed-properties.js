// The properties a computed style has (CSSOM's CSSStyleProperties), as Chromium has them: the value each starts from, which
// of them a child takes from its parent, and which are the longhands the style lists. Taken from Chromium 155 -- regenerate
// it from a browser rather than edit it. `currentcolor` stands for the element's `color`; the sizes and origins that a
// browser answers in px of the box are here as CSS has them, and so are the automatic minimum sizes.
const LISTS = [
  ["auto", `
    minHeight minWidth accentColor alignSelf alignmentBaseline animationTimeline aspectRatio backgroundSize baselineSource blockSize
    bottom breakAfter breakBefore breakInside bufferedRendering caretAnimation caretShape clip colorRendering
    columnCount columnHeight columnWidth columnWrap cursor dominantBaseline flexBasis fontKerning fontOpticalSizing
    fontSynthesisSmallCaps fontSynthesisStyle fontSynthesisWeight forcedColorAdjust frameSizing gridAutoColumns
    gridAutoRows gridColumnEnd gridColumnStart gridRowEnd gridRowStart height hyphenateCharacter hyphenateLimitChars
    imageRendering inlineSize insetBlockEnd insetBlockStart insetInlineEnd insetInlineStart interactivity isolation
    justifySelf left lineBreak maskSize offsetAnchor overflowAnchor overscrollBehaviorBlock overscrollBehaviorInline
    overscrollBehaviorX overscrollBehaviorY pointerEvents quotes right rubyOverhang rx ry scrollAxisLock
    scrollBehavior scrollPaddingBlockEnd scrollPaddingBlockStart scrollPaddingBottom scrollPaddingInlineEnd
    scrollPaddingInlineStart scrollPaddingLeft scrollPaddingRight scrollPaddingTop scrollbarColor scrollbarGutter
    scrollbarWidth shapeRendering tableLayout textAlignLast textBoxEdge textDecorationSkipInk
    textDecorationThickness textJustify textRendering textSizeAdjust textUnderlineOffset textUnderlinePosition
    textWrapStyle timelineTriggerActiveRangeEnd timelineTriggerActiveRangeStart timelineTriggerSource top
    touchAction userSelect viewTimelineInset width willChange zIndex webkitFontSmoothing webkitLineBreak
    webkitLocale webkitMaskBoxImageWidth webkitUserDrag columns gridArea gridColumn gridRow inset insetBlock
    insetInline overscrollBehavior page pageBreakAfter pageBreakBefore pageBreakInside placeSelf scrollPadding
    scrollPaddingBlock scrollPaddingInline timelineTriggerActiveRange`],
  ["0px currentcolor", `
    webkitTextStroke`],
  ["none", `
    anchorName anchorScope animationFillMode animationName animationTrigger appRegion appearance backdropFilter
    backgroundImage borderBlockEndStyle borderBlockStartStyle borderBottomStyle borderImageSource
    borderInlineEndStyle borderInlineStartStyle borderLeftStyle borderRightStyle borderShape borderTopStyle
    boxShadow clear clipPath columnRuleStyle columnSpan contain containIntrinsicBlockSize containIntrinsicHeight
    containIntrinsicInlineSize containIntrinsicSize containIntrinsicWidth containerName counterIncrement
    counterReset counterSet d filter float fontSizeAdjust gridTemplateAreas gridTemplateColumns gridTemplateRows
    listStyleImage marginTrim markerEnd markerMid markerStart maskImage maxBlockSize maxHeight maxInlineSize
    maxWidth objectViewBox offsetPath outlineStyle overlay perspective positionArea positionTryFallbacks resize
    rotate rowRuleStyle scale scrollInitialTarget scrollMarkerGroup scrollSnapAlign scrollSnapType scrollTargetGroup
    scrollTimelineName shapeOutside stroke strokeDasharray textBoxTrim textCombineUpright textDecoration
    textDecorationLine textEmphasisStyle textFit textShadow textTransform timelineScope timelineTriggerName
    transform translate triggerScope vectorEffect viewTimelineName viewTransitionClass viewTransitionName
    viewTransitionScope windowDrag webkitBorderImage webkitBoxReflect webkitLineClamp webkitMaskBoxImage
    webkitMaskBoxImageSource webkitTextCombine webkitTextDecorationsInEffect webkitTextSecurity animation
    borderBlockStyle borderImage borderInlineStyle borderStyle container gridTemplate marker mask positionTry
    ruleStyle scrollTimeline timelineTrigger viewTimeline`],
  ["0px", `
    baselineShift borderBlockEndWidth borderBlockStartWidth borderBottomLeftRadius borderBottomRightRadius
    borderBottomWidth borderEndEndRadius borderEndStartRadius borderInlineEndWidth borderInlineStartWidth
    borderLeftWidth borderRightWidth borderStartEndRadius borderStartStartRadius borderTopLeftRadius
    borderTopRightRadius borderTopWidth columnRuleInsetCapEnd columnRuleInsetCapStart columnRuleInsetJunctionEnd
    columnRuleInsetJunctionStart cx cy marginBlockEnd marginBlockStart marginBottom marginInlineEnd
    marginInlineStart marginLeft marginRight marginTop minBlockSize minInlineSize offsetDistance
    outlineOffset overflowClipMargin paddingBlockEnd paddingBlockStart paddingBottom paddingInlineEnd
    paddingInlineStart paddingLeft paddingRight paddingTop r rowRuleInsetCapEnd rowRuleInsetCapStart
    rowRuleInsetJunctionEnd rowRuleInsetJunctionStart scrollMarginBlockEnd scrollMarginBlockStart scrollMarginBottom
    scrollMarginInlineEnd scrollMarginInlineStart scrollMarginLeft scrollMarginRight scrollMarginTop shapeMargin
    strokeDashoffset textIndent wordSpacing x y webkitBorderHorizontalSpacing webkitBorderVerticalSpacing
    webkitTextStrokeWidth borderBlockWidth borderInlineWidth borderRadius borderSpacing borderWidth columnRuleInset
    columnRuleInsetCap columnRuleInsetEnd columnRuleInsetJunction columnRuleInsetStart margin marginBlock
    marginInline padding paddingBlock paddingInline rowRuleInset rowRuleInsetCap rowRuleInsetEnd
    rowRuleInsetJunction rowRuleInsetStart ruleInset ruleInsetCap ruleInsetEnd ruleInsetJunction ruleInsetStart
    scrollMargin scrollMarginBlock scrollMarginInline`],
  ["normal", `
    alignContent alignItems animationDirection animationRangeEnd animationRangeStart backgroundBlendMode colorScheme
    columnGap columnRuleBreak columnRuleVisibilityItems containerType content fontFeatureSettings
    fontLanguageOverride fontPalette fontStyle fontVariant fontVariantAlternates fontVariantCaps
    fontVariantEastAsian fontVariantEmoji fontVariantLigatures fontVariantNumeric fontVariantPosition
    fontVariationSettings initialLetter interestDelayEnd interestDelayStart justifyContent justifyItems
    letterSpacing lineHeight mathShift mathStyle mixBlendMode offsetPosition overflowWrap paintOrder positionAnchor
    positionTryOrder readingFlow rowGap rowRuleBreak rowRuleVisibilityItems scrollSnapStop speak textSpacingTrim
    timelineTriggerActivationRangeEnd timelineTriggerActivationRangeStart transitionBehavior viewTransitionGroup
    wordBreak webkitBoxDirection animationRange gap gridColumnGap gridGap gridRowGap interestDelay placeContent
    placeItems ruleBreak ruleVisibilityItems textBox timelineTriggerActivationRange whiteSpace wordWrap`],
  ["superellipse(1)", `
    cornerBottomLeftShape cornerBottomRightShape cornerEndEndShape cornerEndStartShape cornerStartEndShape
    cornerStartStartShape cornerTopLeftShape cornerTopRightShape cornerBlockEndShape cornerBlockStartShape
    cornerBottomShape cornerInlineEndShape cornerInlineStartShape cornerLeftShape cornerRightShape cornerShape
    cornerTopShape`],
  ["currentcolor", `
    borderBlockEndColor borderBlockStartColor borderBottomColor borderInlineEndColor borderInlineStartColor
    borderLeftColor borderRightColor borderTopColor caretColor columnRuleColor outlineColor rowRuleColor
    textDecorationColor textEmphasisColor webkitTextFillColor webkitTextStrokeColor`],
  ["1", `
    animationIterationCount borderImageWidth fillOpacity flexLineCount flexShrink floodOpacity opacity stopOpacity
    strokeOpacity zoom webkitBoxOrdinalGroup`],
  ["0px none rgb(0, 0, 0)", `
    border borderBlock borderBlockEnd borderBlockStart borderBottom borderInline borderInlineEnd borderInlineStart
    borderLeft borderRight borderTop`],
  ["visible", `
    backfaceVisibility contentVisibility overflowBlock overflowInline overflowX overflowY visibility overflow`],
  ["0", `
    borderImageOutset flexGrow mathDepth order readingOrder shapeImageThreshold webkitBoxFlex
    webkitMaskBoxImageOutset`],
  ["rgb(0, 0, 0)", `
    color fill floodColor stopColor borderBlockColor borderColor borderInlineColor ruleColor`],
  ["0s", `
    animationDelay animationDuration transitionDelay transitionDuration`],
  ["3px", `
    columnRuleWidth outlineWidth rowRuleWidth ruleWidth`],
  ["0%", `
    webkitMaskPositionX webkitMaskPositionY backgroundPositionX backgroundPositionY`],
  ["border-box", `
    backgroundClip maskClip maskOrigin`],
  ["stretch", `
    borderImageRepeat webkitBoxAlign webkitMaskBoxImageRepeat`],
  ["block", `
    display scrollTimelineAxis viewTimelineAxis`],
  ["50% 50%", `
    objectPosition perspectiveOrigin transformOrigin`],
  ["start", `
    textAlign textAnchor webkitBoxPack`],
  ["3px rgb(0, 0, 0)", `
    columnRule rowRule rule`],
  ["ease", `
    animationTimingFunction transitionTimingFunction`],
  ["0% 0%", `
    backgroundPosition maskPosition`],
  ["repeat", `
    backgroundRepeat maskRepeat`],
  ["100%", `
    borderImageSlice fontStretch`],
  ["slice", `
    boxDecorationBreak webkitBoxDecorationBreak`],
  ["nonzero", `
    clipRule fillRule`],
  ["row", `
    flexDirection gridAutoFlow`],
  ["2", `
    orphans widows`],
  ["over", `
    rubyPosition textEmphasisPosition`],
  ["wrap", `
    textWrapMode textWrap`],
  ["all", `
    transitionProperty transition`],
  ["horizontal-tb", `
    writingMode webkitWritingMode`],
  ["replace", `
    animationComposition`],
  ["running", `
    animationPlayState`],
  ["scroll", `
    backgroundAttachment`],
  ["rgba(0, 0, 0, 0)", `
    backgroundColor`],
  ["padding-box", `
    backgroundOrigin`],
  ["separate", `
    borderCollapse`],
  ["content-box", `
    boxSizing`],
  ["top", `
    captionSide`],
  ["srgb", `
    colorInterpolation`],
  ["linearrgb", `
    colorInterpolationFilters`],
  ["balance", `
    columnFill`],
  ["ltr", `
    direction`],
  ["no-limit", `
    dynamicRangeLimit`],
  ["show", `
    emptyCells`],
  ["fixed", `
    fieldSizing`],
  ["nowrap", `
    flexWrap`],
  ["\"Times New Roman\"", `
    fontFamily`],
  ["16px", `
    fontSize`],
  ["400", `
    fontWeight`],
  ["manual", `
    hyphens`],
  ["from-image", `
    imageOrientation`],
  ["numeric-only", `
    interpolateSize`],
  ["rgb(255, 255, 255)", `
    lightingColor`],
  ["outside", `
    listStylePosition`],
  ["disc", `
    listStyleType`],
  ["add", `
    maskComposite`],
  ["match-source", `
    maskMode`],
  ["luminance", `
    maskType`],
  ["fill", `
    objectFit`],
  ["auto 0deg", `
    offsetRotate`],
  ["static", `
    position`],
  ["anchors-visible", `
    positionVisibility`],
  ["economy", `
    printColorAdjust`],
  ["space-around", `
    rubyAlign`],
  ["row-over-column", `
    ruleOverlap`],
  ["butt", `
    strokeLinecap`],
  ["miter", `
    strokeLinejoin`],
  ["4", `
    strokeMiterlimit`],
  ["1px", `
    strokeWidth`],
  ["8", `
    tabSize`],
  ["no-autospace", `
    textAutospace`],
  ["start end", `
    textDecorationSkipSpaces`],
  ["solid", `
    textDecorationStyle`],
  ["mixed", `
    textOrientation`],
  ["clip", `
    textOverflow`],
  ["view-box", `
    transformBox`],
  ["flat", `
    transformStyle`],
  ["isolate", `
    unicodeBidi`],
  ["baseline", `
    verticalAlign`],
  ["collapse", `
    whiteSpaceCollapse`],
  ["horizontal", `
    webkitBoxOrient`],
  ["0 fill", `
    webkitMaskBoxImageSlice`],
  ["logical", `
    webkitRtlOrdering`],
  ["before", `
    webkitRubyPosition`],
  ["rgba(0, 0, 0, 0.18)", `
    webkitTapHighlightColor`],
  ["vertical-right", `
    webkitTextOrientation`],
  ["read-only", `
    webkitUserModify`],
  ["rgba(0, 0, 0, 0) none repeat scroll 0% 0% / auto padding-box border-box", `
    background`],
  ["0 1 auto", `
    flex`],
  ["row nowrap", `
    flexFlow`],
  ["16px \"Times New Roman\"", `
    font`],
  ["weight style small-caps", `
    fontSynthesis`],
  ["none / none / none / row / auto / auto", `
    grid`],
  ["outside none disc", `
    listStyle`],
  ["none 0px auto 0deg", `
    offset`],
  ["rgb(0, 0, 0) none 3px", `
    outline`],
  ["none rgb(0, 0, 0)", `
    textEmphasis`],
];
const words = (text) => text.trim().split(/\s+/);

/// Each property's initial value, computed, by the name a style keeps it under.
export const INITIAL_VALUES = new Map(LISTS.flatMap(([value, names]) => words(names).map((name) => [name, value])));

/// Those a style has besides the ones it lists: the shorthands and other names of theirs.
const SHORTHANDS = new Set(words(`
    webkitTextStroke animation animationRange background backgroundPositionX backgroundPositionY border borderBlock borderBlockColor
    borderBlockEnd borderBlockStart borderBlockStyle borderBlockWidth borderBottom borderColor borderImage
    borderInline borderInlineColor borderInlineEnd borderInlineStart borderInlineStyle borderInlineWidth borderLeft
    borderRadius borderRight borderSpacing borderStyle borderTop borderWidth columnRule columnRuleInset
    columnRuleInsetCap columnRuleInsetEnd columnRuleInsetJunction columnRuleInsetStart columns container
    cornerBlockEndShape cornerBlockStartShape cornerBottomShape cornerInlineEndShape cornerInlineStartShape
    cornerLeftShape cornerRightShape cornerShape cornerTopShape flex flexFlow font fontSynthesis gap grid gridArea
    gridColumn gridColumnGap gridGap gridRow gridRowGap gridTemplate inset insetBlock insetInline interestDelay
    listStyle margin marginBlock marginInline marker mask offset outline overflow overscrollBehavior padding
    paddingBlock paddingInline page pageBreakAfter pageBreakBefore pageBreakInside placeContent placeItems placeSelf
    positionTry rowRule rowRuleInset rowRuleInsetCap rowRuleInsetEnd rowRuleInsetJunction rowRuleInsetStart rule
    ruleBreak ruleColor ruleInset ruleInsetCap ruleInsetEnd ruleInsetJunction ruleInsetStart ruleStyle
    ruleVisibilityItems ruleWidth scrollMargin scrollMarginBlock scrollMarginInline scrollPadding scrollPaddingBlock
    scrollPaddingInline scrollTimeline textBox textEmphasis textWrap timelineTrigger timelineTriggerActivationRange
    timelineTriggerActiveRange transition viewTimeline whiteSpace wordWrap`));

/// The longhands, in the order a computed style lists them.
export const LONGHANDS = [...INITIAL_VALUES.keys()].filter((name) => !SHORTHANDS.has(name))
  .sort((a, b) => a.startsWith("webkit") - b.startsWith("webkit") || (a < b ? -1 : 1));

/// Those an element that says nothing of takes from its parent.
export const INHERITED = new Set(words(`
    accentColor appRegion borderCollapse captionSide caretAnimation caretColor caretShape clipRule color
    colorInterpolation colorInterpolationFilters colorRendering colorScheme cursor direction dominantBaseline
    dynamicRangeLimit emptyCells fill fillOpacity fillRule fontFamily fontFeatureSettings fontKerning
    fontLanguageOverride fontOpticalSizing fontPalette fontSize fontSizeAdjust fontStretch fontStyle
    fontSynthesisSmallCaps fontSynthesisStyle fontSynthesisWeight fontVariant fontVariantAlternates fontVariantCaps
    fontVariantEastAsian fontVariantEmoji fontVariantLigatures fontVariantNumeric fontVariantPosition
    fontVariationSettings fontWeight forcedColorAdjust hyphenateCharacter hyphenateLimitChars hyphens
    imageOrientation imageRendering interactivity interpolateSize letterSpacing lineBreak lineHeight listStyleImage
    listStylePosition listStyleType markerEnd markerMid markerStart mathDepth mathShift mathStyle orphans
    overflowWrap paintOrder pointerEvents printColorAdjust quotes rubyAlign rubyOverhang rubyPosition scrollbarColor
    shapeRendering speak stroke strokeDasharray strokeDashoffset strokeLinecap strokeLinejoin strokeMiterlimit
    strokeOpacity strokeWidth tabSize textAlign textAlignLast textAnchor textAutospace textBoxEdge
    textCombineUpright textDecorationSkipInk textDecorationSkipSpaces textEmphasisColor textEmphasisPosition
    textEmphasisStyle textIndent textJustify textOrientation textRendering textShadow textSizeAdjust textSpacingTrim
    textTransform textUnderlineOffset textUnderlinePosition textWrapMode textWrapStyle userSelect visibility
    webkitBorderHorizontalSpacing webkitBorderVerticalSpacing webkitFontSmoothing webkitLineBreak webkitLocale
    webkitRtlOrdering webkitRubyPosition webkitTapHighlightColor webkitTextCombine webkitTextFillColor
    webkitTextOrientation webkitTextSecurity webkitTextStrokeColor webkitTextStrokeWidth webkitUserModify
    webkitWritingMode whiteSpaceCollapse widows wordBreak wordSpacing writingMode font listStyle marker textEmphasis
    textWrap whiteSpace wordWrap fontSynthesis borderSpacing webkitTextStroke`));

/// Those it answers for with a `webkit` before their name, too.
export const PREFIXED = words(`
    alignContent alignItems alignSelf animation animationDelay animationDirection animationDuration
    animationFillMode animationIterationCount animationName animationPlayState animationTimingFunction appRegion
    appearance backfaceVisibility backgroundClip backgroundOrigin backgroundSize borderBottomLeftRadius
    borderBottomRightRadius borderRadius borderTopLeftRadius borderTopRightRadius boxShadow boxSizing clipPath
    columnCount columnGap columnRule columnRuleColor columnRuleStyle columnRuleWidth columnSpan columnWidth columns
    filter flex flexBasis flexDirection flexFlow flexGrow flexShrink flexWrap fontFeatureSettings hyphenateCharacter
    justifyContent mask maskClip maskComposite maskImage maskOrigin maskPosition maskRepeat maskSize opacity order
    perspective perspectiveOrigin printColorAdjust shapeImageThreshold shapeMargin shapeOutside textEmphasis
    textEmphasisColor textEmphasisPosition textEmphasisStyle textSizeAdjust transform transformOrigin transformStyle
    transition transitionDelay transitionDuration transitionProperty transitionTimingFunction userSelect`);
