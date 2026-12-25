import { useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'react-native-paper';
import { allCategoryIconLabels, selectableCategoryIcons, type CategoryIcon } from '../../domain/category';
import { CategoryGlyph } from '../../components/CategoryGlyph';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import { radius } from '../../theme/tokens';
import { iconCells, iconCellsMinHeight, largestIconCell } from './iconCells';

type Props = { value: CategoryIcon | null; onChange: (icon: CategoryIcon | null) => void; disabled?: boolean;
  // Takes the room its container leaves and shrinks the icons to stay inside it (Modifica categoria, which does not scroll).
  fit?: boolean };

// Tapping the selected icon removes it: icons are optional. A retired icon appears only on the category that has it.
export function IconPicker({ value, onChange, disabled, fit = false }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const icons = value && !selectableCategoryIcons.includes(value) ? [...selectableCategoryIcons, value] : selectableCategoryIcons;
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const cell = fit && room ? iconCells(icons.length, room.width, room.height) : largestIconCell;
  const grid = (
    <View style={[styles.grid, { gap: cell.gap }]} role="group" aria-label={t("Icona della categoria (facoltativa)")}>
      {icons.map((icon) => {
        const selected = icon === value;
        return (
          <StateLayerPressable key={icon} bleed={cell.gap / 2} layerColor={colors.onSurface} radius={radius.control} disabled={disabled} aria-disabled={disabled} onPress={() => onChange(selected ? null : icon)}
            accessibilityRole="button" aria-pressed={selected}
            accessibilityLabel={t("Icona {p0}{p1}", { p0: t(allCategoryIconLabels[icon]), p1: selected ? t(", selezionata") : '' })}
            style={[styles.cell, { width: cell.size, height: cell.size,
              backgroundColor: selected ? colors.primaryContainer : 'transparent',
            }]}>
            <CategoryGlyph icon={icon} size={Math.min(26, cell.size - 10)} color={selected ? colors.onPrimaryContainer : colors.onSurfaceVariant} />
          </StateLayerPressable>
        );
      })}
    </View>
  );
  if (!fit) return grid;
  return <View style={[styles.room, { minHeight: room ? iconCellsMinHeight(icons.length, room.width) : 0 }]}
    onLayout={({ nativeEvent: { layout: { width, height } } }) => setRoom((last) => last?.width === width && last.height === height ? last : { width, height })}>{grid}</View>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  // Its height never depends on the icons inside: they follow it.
  room: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  cell: { alignItems: 'center', justifyContent: 'center' },
});
