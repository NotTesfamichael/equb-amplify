// Each member gets a bright colour for their avatar, tuned to read on the black
// "Amplify" canvas. Six hues times two motifs gives twelve combinations before
// anything repeats.
export const THREAD_COLORS = ['#36D6C3', '#9B6DFF', '#F45D9E', '#E7C14B', '#FB7A3C', '#58C7FF'];
export type Motif = 'diamond' | 'cross' | 'zigzag';
const MOTIFS: Motif[] = ['diamond', 'cross', 'zigzag'];

export function threadFor(position: number) {
  return { color: THREAD_COLORS[position % THREAD_COLORS.length], motif: MOTIFS[Math.floor(position / THREAD_COLORS.length) % 3] ?? MOTIFS[position % 3] };
}
