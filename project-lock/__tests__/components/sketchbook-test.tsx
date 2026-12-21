/**
 * The Sketchbook look: pencil drawings behind boxes, decorations kept out of screen readers, and the big
 * number still read as one sentence.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { Platform, processColor, StyleSheet, Text, View } from 'react-native';

import { LockedFor } from '@/components/home/locked-home';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Pencil, PencilLine } from '@/components/ui/pencil';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Colors } from '@/constants/theme';

const hidden = { includeHiddenElements: true };

/** Pretend the phone measured a view, the way it does after drawing it. */
async function measure(node: unknown, width = 200, height = 56) {
  await fireEvent(node as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } });
}

/** Measure every pencil layer on screen, then read the drawn paths' props. */
async function drawAll(width = 200, height = 56) {
  for (const layer of screen.queryAllByTestId('pencil', hidden)) await measure(layer, width, height);
  for (const layer of screen.queryAllByTestId('pencil-line-across', hidden)) await measure(layer, width, 6);
}
/** A color the way the drawing library stores it once drawn. */
const ink = (color: string) => ({ type: 0, payload: processColor(color) });
const props = (id: string) => screen.queryAllByTestId(id, hidden).map((n) => n.props as Record<string, unknown>);

describe('Pencil', () => {
  it('draws nothing until it knows its size, then the shadow, the paper and the shaky line', async () => {
    await render(
      <View>
        <Pencil stroke="#111" fill="#eee" shadow="#000" seed={1} />
      </View>,
    );
    expect(props('pencil-line')).toHaveLength(0);
    await drawAll();
    const [line] = props('pencil-line');
    expect(line).toMatchObject({ stroke: ink('#111'), fill: null });
    expect(String(line.d)).toMatch(/^M.*Q/);
    expect(props('pencil-fill')[0]).toMatchObject({ fill: ink('#eee'), d: line.d });
    expect(props('pencil-shadow')[0]).toMatchObject({ fill: ink('#000'), d: line.d });
    expect(props('pencil-second-line')).toHaveLength(0);
  });

  it('leaves out what it is not given, and adds a fainter second pass when asked', async () => {
    await render(
      <View>
        <Pencil fill="#eee" seed={1} />
        <Pencil stroke="#111" seed={2} double />
      </View>,
    );
    await drawAll();
    expect(props('pencil-fill')).toHaveLength(1);
    expect(props('pencil-shadow')).toHaveLength(0);
    expect(props('pencil-line')).toHaveLength(1);
    const [second] = props('pencil-second-line');
    expect(second.d).not.toBe(props('pencil-line')[0].d);
    expect(second.opacity).toBeLessThan(1);
  });

  it('is hidden from screen readers', async () => {
    await render(
      <View>
        <Pencil stroke="#111" />
        <PencilLine color="#111" />
      </View>,
    );
    expect(screen.queryByTestId('pencil')).toBeNull();
    expect(screen.queryByTestId('pencil-line-across')).toBeNull();
    // Hidden on both phones: iPhone reads the first setting, Android the second.
    for (const id of ['pencil', 'pencil-line-across']) {
      expect(screen.getByTestId(id, hidden).props).toMatchObject({
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
      });
    }
  });

  it('a round one is drawn as a circle the size of the shorter side', async () => {
    await render(
      <View>
        <Pencil shape="round" stroke="#111" seed={3} />
      </View>,
    );
    await drawAll(80, 80);
    const d = String(props('pencil-line')[0].d);
    const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    expect(Math.max(...nums)).toBeLessThan(84);
    expect(Math.min(...nums)).toBeGreaterThan(-4);
  });
});

describe('Card', () => {
  it('a sticky note is taped on with no outline; a plain sheet is drawn in pencil, no tape', async () => {
    await render(
      <>
        <Card tone="yellow">
          <Text>note</Text>
        </Card>
        <Card>
          <Text>sheet</Text>
        </Card>
      </>,
    );
    expect(screen.getAllByTestId('tape', hidden)).toHaveLength(1);
    expect(screen.queryByTestId('tape')).toBeNull(); // hidden from screen readers
    await drawAll();
    expect(props('pencil-line')).toHaveLength(1);
    expect(props('pencil-line')[0].stroke).toEqual(ink(Colors.light.border));
    expect(props('pencil-fill')[0].fill).toEqual(ink(Colors.light.surface));
    expect(props('pencil-second-line')).toHaveLength(1);
  });
});

describe('Screen', () => {
  it('draws hand-ruled lines behind the content, hidden from screen readers', async () => {
    await render(
      <Screen>
        <Text>hello</Text>
      </Screen>,
    );
    expect(screen.getByText('hello')).toBeOnTheScreen();
    const paper = screen.getByTestId('ruled-paper', hidden);
    expect(screen.queryByTestId('ruled-paper')).toBeNull();
    await measure(paper, 390, 844);
    const lines = props('ruled-line');
    expect(lines).toHaveLength(60);
    expect(lines[0].stroke).toEqual(ink(Colors.light.rule));
    // Each line is drawn on its own, not a copy moved down: compare their wiggles, not their heights.
    const wiggle = (d: unknown, y: number) =>
      (String(d).match(/-?\d+(\.\d+)?/g) ?? []).map(Number).filter((_, i) => i % 2 === 1).map((v) => Math.round((v - y) * 10));
    expect(wiggle(lines[0].d, 32)).not.toEqual(wiggle(lines[1].d, 64));
  });
});

describe('Screen on a tab', () => {
  const bottomEdge = () => (screen.toJSON() as unknown as { props: { edges: Record<string, string> } }).props.edges.bottom;

  it("keeps clear of the phone's bottom edge on its own", async () => {
    await render(
      <Screen>
        <Text>x</Text>
      </Screen>,
    );
    expect(bottomEdge()).toBe('additive');
  });

  it('leaves that to the tab bar when there is one', async () => {
    await render(
      <BottomTabBarHeightContext.Provider value={80}>
        <Screen>
          <Text>x</Text>
        </Screen>
      </BottomTabBarHeightContext.Provider>,
    );
    expect(bottomEdge()).toBe('off');
  });

  it('but not when the tab bar is hidden (height 0)', async () => {
    await render(
      <BottomTabBarHeightContext.Provider value={0}>
        <Screen>
          <Text>x</Text>
        </Screen>
      </BottomTabBarHeightContext.Provider>,
    );
    expect(bottomEdge()).toBe('additive');
  });
});

describe('Button', () => {
  it('the main action is highlighter yellow in a pencil outline, with a paper shadow', async () => {
    await render(<Button title="Go" onPress={() => {}} />);
    await drawAll();
    expect(props('pencil-fill')[0].fill).toEqual(ink(Colors.light.accent));
    expect(props('pencil-line')[0].stroke).toEqual(ink(Colors.light.border));
    expect(props('pencil-shadow')).toHaveLength(1);
  });

  it('a disabled button has no shadow; a danger one is drawn in red', async () => {
    await render(
      <>
        <Button title="Go" disabled onPress={() => {}} />
        <Button title="Delete" variant="danger" onPress={() => {}} />
      </>,
    );
    await drawAll();
    expect(props('pencil-shadow')).toHaveLength(1); // only the danger one
    expect(props('pencil-line').map((p) => p.stroke)).toEqual([ink(Colors.light.border), ink(Colors.light.danger)]);
  });

  it('the same title is always drawn the same way', async () => {
    await render(
      <>
        <Button title="Save" onPress={() => {}} />
        <Button title="Save" onPress={() => {}} />
        <Button title="Cancel" onPress={() => {}} />
      </>,
    );
    await drawAll();
    const [a, b, c] = props('pencil-line').map((p) => p.d);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('a ghost button is words with a hand-drawn underline, no box', async () => {
    await render(<Button title="Skip" variant="ghost" onPress={() => {}} />);
    expect(screen.queryAllByTestId('pencil', hidden)).toHaveLength(0);
    await drawAll();
    expect(props('pencil-stroke')[0].stroke).toEqual(ink(Colors.light.tint));
  });
});

describe('TextField', () => {
  afterEach(() => jest.restoreAllMocks()); // undoes the Platform.OS swap below

  it('the typed text sits above its paper, with no browser focus box over the pencil', async () => {
    // On the web the pencil layer is positioned, and a positioned layer paints over anything that isn't:
    // without position relative the paper hid what you typed.
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<TextField label="Name" />);
    const style = StyleSheet.flatten(screen.getByLabelText('Name').props.style);
    expect(style).toMatchObject({ position: 'relative', outlineStyle: 'none' });
  });

  it('phones get no outlineStyle (they have no focus box to hide)', async () => {
    await render(<TextField label="Name" />);
    const style = StyleSheet.flatten(screen.getByLabelText('Name').props.style);
    expect(style).toMatchObject({ position: 'relative' });
    expect(style.outlineStyle).toBeUndefined();
  });

  it('the pencil box turns pink while typing and red on an error', async () => {
    const { rerender } = await render(<TextField label="Name" />);
    await drawAll();
    expect(props('pencil-line')[0].stroke).toEqual(ink(Colors.light.border));
    await fireEvent(screen.getByLabelText('Name'), 'focus');
    expect(props('pencil-line')[0].stroke).toEqual(ink(Colors.light.tint));
    await rerender(<TextField label="Name" error="Too short" />);
    expect(props('pencil-line')[0].stroke).toEqual(ink(Colors.light.danger));
  });
});

describe('LockedFor', () => {
  it('"locked for" small, "47 days" big, read out as one sentence', async () => {
    await render(<LockedFor label="Locked for 47 days" />);
    expect(screen.getByLabelText('Locked for 47 days')).toBeOnTheScreen();
    expect(screen.getByText('locked for')).toBeOnTheScreen();
    expect(screen.getByText('47 days')).toBeOnTheScreen();
  });

  it('"Locked today" stays whole', async () => {
    await render(<LockedFor label="Locked today" />);
    expect(screen.getByText('Locked today')).toBeOnTheScreen();
    expect(screen.queryByText('locked for')).toBeNull();
  });
});
