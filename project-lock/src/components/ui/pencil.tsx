import { useId, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { boxPath, linePath, roundPath, seedFrom } from '@/lib/pencil';

/** Room around the drawing for the line's wobble and the shadow, so neither gets cut off. */
const PAD = 8;
/** The flat paper shadow: down and to the right. */
const SHADOW = { x: 2, y: 4, opacity: 0.14 };

function useSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (s.w === width && s.h === height ? s : { w: width, h: height }));
  };
  return [size, onLayout] as const;
}

/** A stable seed: the one given, or one made from this spot in the screen. */
function useSeed(seed: number | string | undefined): number {
  const id = useId();
  if (typeof seed === 'number') return seed;
  return seedFrom(seed ?? id);
}

type PencilProps = {
  /** The ink color of the outline. Leave out for no outline (a sticky note). */
  stroke?: string;
  /** The paper inside the outline. */
  fill?: string;
  /** Draw the flat paper shadow in this color. */
  shadow?: string;
  /** box: a hand-drawn rectangle. round: a hand-drawn circle (for faces). */
  shape?: 'box' | 'round';
  radius?: number;
  strokeWidth?: number;
  /** A second, fainter pass of the pencil beside the first. Nice on big boxes; busy on tiny ones. */
  double?: boolean;
  /** Same seed, same drawing. Defaults to one picked from where it sits on the screen. */
  seed?: number | string;
};

/**
 * The pencil drawing behind a box: put it first inside any container and it fills the container, drawing
 * a shaky outline, the paper inside it and a flat shadow. The container itself should have no border or
 * background. Decorative only: hidden from screen readers and from taps.
 */
export function Pencil({ stroke, fill, shadow, shape = 'box', radius = 14, strokeWidth = 2, double = false, seed }: PencilProps) {
  const [{ w, h }, onLayout] = useSize();
  const s = useSeed(seed);
  let outline = '';
  let second = '';
  if (w > 0 && h > 0) {
    if (shape === 'round') {
      const size = Math.min(w, h);
      outline = roundPath(size, { seed: s });
      second = roundPath(size, { seed: s + 1, wobble: 0.05 });
    } else {
      outline = boxPath(w, h, { seed: s, radius });
      second = boxPath(w, h, { seed: s + 1, radius, wobble: 2.2 });
    }
  }
  return (
    <View
      testID="pencil"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
      onLayout={onLayout}
    >
      {outline ? (
        <Svg width={w + PAD * 2} height={h + PAD * 2} style={styles.canvas}>
          <G transform={`translate(${PAD} ${PAD})`}>
            {shadow ? (
              <Path
                testID="pencil-shadow"
                d={outline}
                fill={shadow}
                opacity={SHADOW.opacity}
                transform={`translate(${SHADOW.x} ${SHADOW.y})`}
              />
            ) : null}
            {fill ? <Path testID="pencil-fill" d={outline} fill={fill} /> : null}
            {stroke ? (
              <Path
                testID="pencil-line"
                d={outline}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {stroke && double ? (
              <Path
                testID="pencil-second-line"
                d={second}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeWidth * 0.5}
                strokeLinecap="round"
                opacity={0.45}
              />
            ) : null}
          </G>
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * A hand-drawn line across its container: an underline or a divider. Give the container a height; the line
 * runs through its middle.
 */
export function PencilLine({
  color,
  strokeWidth = 2,
  dashed = false,
  seed,
}: {
  color: string;
  strokeWidth?: number;
  dashed?: boolean;
  seed?: number | string;
}) {
  const [{ w, h }, onLayout] = useSize();
  const s = useSeed(seed);
  return (
    <View
      testID="pencil-line-across"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
      onLayout={onLayout}
    >
      {w > 0 ? (
        <Svg width={w} height={Math.max(h, 4)}>
          <Path
            testID="pencil-stroke"
            d={linePath(w, Math.max(h, 4) / 2, { seed: s })}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={dashed ? '7 6' : undefined}
          />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { position: 'absolute', left: -PAD, top: -PAD },
});
