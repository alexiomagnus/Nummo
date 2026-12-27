import type { ReactNode } from 'react';
import { useTheme } from 'react-native-paper';
import { minesAround, reveal, type Minefield } from '../../domain/minesweeper';
import { glassOf } from '../../theme/theme';
import { numberColors } from './gameParts';
import type { Egg } from './EasterEggs';

// The drawings of the easter egg's choice, still and in the colours of the theme. Decoration only.
export function EggArt({ egg, wide }: { egg: Egg; wide: boolean }) {
  return egg === 'minesweeper' ? <Mines wide={wide} /> : egg === 'snake' ? <SnakeArt wide={wide} /> : <Sounds wide={wide} />;
}

// A game under way by the real rules: always the same mines, with a flag on those the numbers already tell.
function played(cols: number, rows: number, mines: number, first: number, seed: number): Minefield {
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const none = Array<boolean>(cols * rows).fill(false);
  const field = reveal({ cols, rows, mines, status: 'ready', mined: [], open: none, flags: none, exploded: null }, first, random);
  return { ...field, flags: field.mined.map((mined, index) => mined && index % 3 !== 0) };
}
const fields = { wide: played(24, 6, 24, 2 * 24 + 13, 11), compact: played(6, 9, 9, 4 * 6 + 3, 5) };

function Mines({ wide }: { wide: boolean }) {
  const { colors, dark, fonts } = useTheme();
  const field = wide ? fields.wide : fields.compact;
  const numbers = numberColors(dark);
  return (
    <svg viewBox={`0 0 ${field.cols * 10} ${field.rows * 10}`} preserveAspectRatio="xMidYMid slice" style={{ display: 'block', width: '100%', height: '100%', fontFamily: fonts.titleMedium.fontFamily }}>
      {field.open.map((open, index) => {
        const count = open ? minesAround(field, index) : 0;
        return <g key={index} transform={`translate(${index % field.cols * 10 + 0.5} ${Math.floor(index / field.cols) * 10 + 0.5})`}>
          <rect width={9} height={9} rx={2} fill={open ? 'none' : colors.primaryContainer} stroke={open ? glassOf(colors).glassBorder : 'none'} strokeWidth={0.4} />
          {!open && <path d="M.3 7.4v-.1h8.4v.1a1.6 1.6 0 0 1-1.6 1.6H1.9A1.6 1.6 0 0 1 .3 7.4Z" fill="rgba(0, 0, 0, 0.18)" />}
          {count > 0 && <text x={4.5} y={6.7} textAnchor="middle" fontSize={6.2} fontWeight={700} fill={numbers[count - 1]}>{count}</text>}
          {field.flags[index] && <path transform="translate(1.7 1.3) scale(.235)" d="M6 21V4M6 4.5c4-2.5 7.5 2 12 0v9c-4.5 2-8-2.5-12 0" fill="none" stroke={colors.onPrimaryContainer} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />}
        </g>;
      })}
    </svg>
  );
}

// At one size, from the right: on the narrowest phones the tail is what goes.
function SnakeArt({ wide }: { wide: boolean }) {
  const { colors } = useTheme();
  const scale = wide ? 2.1 : 1;
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden',
      backgroundImage: `radial-gradient(${glassOf(colors).glassBorder} 1.2px, transparent 1.6px)`, backgroundSize: '24px 24px' }}>
      <svg viewBox="0 0 120 60" width={120 * scale} height={60 * scale} style={{ flex: 'none', marginRight: wide ? '16%' : 8 }}>
        <path d="M8 45h30V15h30v20h20" fill="none" stroke={colors.primary} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={89} cy={33.2} r={1} fill={colors.onPrimary} /><circle cx={89} cy={36.8} r={1} fill={colors.onPrimary} />
        <circle cx={108} cy={35} r={3.8} fill={colors.tertiaryContainer} stroke={colors.tertiary} strokeWidth={1.3} />
        <circle cx={108} cy={35} r={1.3} fill="none" stroke={colors.tertiary} strokeWidth={0.9} />
      </svg>
    </div>
  );
}

const hill = (at: number, center: number, width: number) => Math.exp(-(((at - center) / width) ** 2));
function Sounds({ wide }: { wide: boolean }) {
  const { colors } = useTheme();
  const count = wide ? 44 : 14;
  const bars: ReactNode[] = Array.from({ length: count }, (_, index) => {
    const at = index / count;
    const level = 14 + 50 * hill(at, 0.32, 0.14) + 32 * hill(at, 0.74, 0.13) + 5 * Math.sin(index * 2.3);
    return <div key={index} style={{ flex: '1 1 0', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 5 }}>
      <div style={{ height: 2, backgroundColor: colors.tertiary, marginBottom: 2 + index * 7 % 5 }} />
      <div style={{ height: `${level}%`, borderRadius: '99px 99px 0 0', backgroundColor: colors.primary }} />
    </div>;
  });
  return <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', paddingRight: wide ? 28 : 16, display: 'flex', gap: wide ? 5 : 3 }}>{bars}</div>;
}
