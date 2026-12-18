/** The Sketchbook look: decorations stay out of screen readers, and the big number still reads as one sentence. */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { LockedFor } from '@/components/home/locked-home';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Colors } from '@/constants/theme';

const flat = (node: { props: { style: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe('Card', () => {
  it('a sticky note is taped on; a plain sheet has a pencil outline and no tape', async () => {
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
    const tapes = screen.getAllByTestId('tape', { includeHiddenElements: true });
    expect(tapes).toHaveLength(1);
    expect(screen.queryByTestId('tape')).toBeNull(); // hidden from screen readers
    const sheet = screen.getByText('sheet').parent!;
    expect(flat(sheet as never)).toMatchObject({ borderWidth: 2, borderColor: Colors.light.border });
  });
});

describe('Screen', () => {
  it('draws ruled paper behind the content, hidden from screen readers', async () => {
    await render(
      <Screen>
        <Text>hello</Text>
      </Screen>,
    );
    expect(screen.getByText('hello')).toBeOnTheScreen();
    expect(screen.getByTestId('ruled-paper', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('ruled-paper')).toBeNull();
  });
});

describe('Button', () => {
  it('the main action is highlighter yellow with an ink outline', async () => {
    await render(<Button title="Go" onPress={() => {}} />);
    const style = flat(screen.getByRole('button', { name: 'Go' }) as never);
    expect(style).toMatchObject({ backgroundColor: Colors.light.accent, borderColor: Colors.light.border, borderWidth: 2 });
  });

  it('a ghost button is underlined words, no box', async () => {
    await render(<Button title="Skip" variant="ghost" onPress={() => {}} />);
    expect(flat(screen.getByRole('button', { name: 'Skip' }) as never).borderWidth).toBeUndefined();
    expect(flat(screen.getByText('Skip') as never).textDecorationLine).toBe('underline');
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
