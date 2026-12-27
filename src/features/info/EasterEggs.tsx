import { View } from 'react-native';
import { ActionRow, ListGroup } from '../../components/ActionList';
import { DoneButton } from '../../components/DoneButton';
import { PageHeader } from '../../components/PageHeader';
import { iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { gameStyles } from './gameParts';

export type Egg = 'minesweeper' | 'snake' | 'spectrum';

// What the held Nummo card opens (27 December, on request; until then Campo minato at once): a choice of three.
export function EasterEggs({ onOpen, onBack }: { onOpen: (egg: Egg) => void; onBack: () => void }) {
  const { t } = useI18n();
  return (
    <View role="article" aria-label={t("Easter egg")} style={gameStyles.root}>
      <PageHeader title={t("Easter egg")} action={<DoneButton onPress={onBack} />} />
      <ListGroup>
        <ActionRow icon={iconShapes.mine} title={t("Campo minato")} subtitle={t("Scopri le caselle ed evita le mine")} onPress={() => onOpen('minesweeper')} />
        <ActionRow icon={iconShapes.snake} tone="secondary" title={t("Snake")} subtitle={t("Raccogli le monete, evita i bordi")} onPress={() => onOpen('snake')} />
        <ActionRow icon={iconShapes.spectrum} tone="tertiary" title={t("Visualizzatore di frequenze")} subtitle={t("I suoni intorno a te, dal microfono")} onPress={() => onOpen('spectrum')} />
      </ListGroup>
    </View>
  );
}
