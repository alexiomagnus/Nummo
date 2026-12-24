import { coverBehind } from '../../components/modalCover';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Text } from 'react-native-paper';
import { useEscape, useOverlayMotion } from '../../components/Overlay';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { useI18n } from '../../i18n/I18nProvider';
import { overrideDocumentChrome } from '../../theme/bootTheme';
import { useInsets } from '../../theme/insets';
import { viewfinderColors as c } from '../../theme/palette';
import { motion, radius } from '../../theme/tokens';

type Props = {
  // The live stream is attached by the scan dialog (ScanReceiptDialog), which owns it and stops its tracks.
  videoRef: RefObject<HTMLVideoElement | null>;
  ready: boolean;
  // Only when the camera reports a torch (`getCapabilities().torch`): otherwise no button.
  torch: { on: boolean; toggle: () => void } | null;
  galleryDisabled: boolean;
  // A shot is being prepared: the frame is frozen, the shutter and the gallery wait.
  busy?: boolean;
  onShoot: () => void;
  onGallery: () => void;
  onClose: () => void;
};

// Live camera of the receipt scan as an immersive layer (24 November, on request): a dark band at the top with the title
// (and the torch, where there is one), then the picture in a sheet anchored to the bottom edge, rounded at the top, filled
// edge to edge (`object-fit: cover`, no grey bands), with the controls floating over it: back, shutter, gallery. The
// preview is cropped only on screen: the shot keeps the whole native frame (`shoot` in ScanReceiptDialog draws
// `videoWidth × videoHeight`). Mounted in `#root`, which is the visible area (iOS keyboard and safe areas included) and
// which the lock screen makes inert; Escape and Back close it (overlay level), the status bar turns dark meanwhile.
export function CameraViewfinder({ videoRef, ready, torch, galleryDisabled, busy = false, onShoot, onGallery, onClose }: Props) {
  const { t } = useI18n();
  // The status bar's height: in the Android app the page draws under it and `env(safe-area-inset-top)` is 0 (28 November, on report:
  // the title sat under the clock).
  const { top } = useInsets();
  const back = useRef<HTMLButtonElement>(null);
  const [playing, setPlaying] = useState(false);
  useEscape(true, onClose);
  const animate = useOverlayMotion();
  const layer = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const shutter = useRef<HTMLButtonElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  // Opening (on "Scatta foto"; softer, then a little faster, since 24 December, on request): the layer fades in while the sheet rises the whole way from the
  // bottom edge, then title and controls appear. Opacity and transform only, so the camera starting on the main thread cannot
  // make it stutter; the blurred controls stay out while the sheet moves. Nothing with reduced motion.
  useLayoutEffect(() => {
    if (!animate || !layer.current?.animate) return;
    const easing = `cubic-bezier(${motion.enter.join(', ')})`;
    layer.current.animate({ opacity: [0, 1] }, { duration: motion.medium, easing: 'ease-out', fill: 'backwards' });
    sheet.current?.animate({ transform: ['translateY(100%)', 'none'] }, { duration: openingMs, easing, fill: 'backwards' });
    const late = { duration: motion.long, delay: openingMs / 2, easing, fill: 'backwards' } as const;
    band.current?.animate({ opacity: [0, 1], transform: ['translateY(-8px)', 'none'] }, late);
    hint.current?.animate({ opacity: [0, 1] }, late);
    controls.current?.animate({ opacity: [0, 1], transform: ['translateY(16px)', 'none'] }, late);
  }, [animate]);
  // The shot: the shutter presses in and the picture flashes white for a moment, then the photo is taken.
  const shoot = () => {
    if (animate && flash.current?.animate) {
      flash.current.animate({ opacity: [0, 0.85, 0] }, { duration: 220, easing: 'ease-out' });
      shutter.current?.animate({ transform: ['scale(1)', 'scale(0.88)', 'scale(1)'] }, { duration: 220, easing: `cubic-bezier(${motion.easing.join(', ')})` });
    }
    onShoot();
  };

  useLayoutEffect(() => (typeof document === 'undefined' ? undefined : overrideDocumentChrome(document, c.background, true)), []);
  // Focus inside the layer (the controls under it are covered), and back where it was when the layer closes.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    back.current?.focus({ preventScroll: true });
    const uncover = layer.current ? coverBehind(layer.current) : undefined;
    return () => { uncover?.(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);

  const host = typeof document === 'undefined' ? null : document.getElementById('root');
  if (!host) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t("Scansiona acquisto")} style={styles.layer} ref={layer}>
      <div ref={band} style={{ ...styles.band, minHeight: 64 + top, paddingTop: 16 + top }}>
        <Text variant="titleMedium" style={{ color: c.onMediaMuted }} numberOfLines={1}>{t("Scansiona acquisto")}</Text>
        {torch && <RoundButton label={torch.on ? t("Spegni la torcia") : t("Accendi la torcia")} pressed={torch.on} onPress={torch.toggle}
          style={torch.on ? styles.active : styles.control}>
          <SvgIcon shape={iconShapes.flash} size={22} color={torch.on ? c.onControlActive : c.onMedia} />
        </RoundButton>}
      </div>
      <div ref={sheet} style={styles.sheet}>
        {/* Hidden until the first frame plays, with an empty poster: before that the Android WebView paints its default poster
            (a grey play button) over the sheet (user's report, 24 November). */}
        <video ref={videoRef} autoPlay playsInline muted poster={blankPoster} onPlaying={() => setPlaying(true)}
          aria-label={t("Anteprima della fotocamera")} style={{ ...styles.video, opacity: playing ? 1 : 0, transform: playing || !animate ? 'none' : 'scale(1.04)' }} />
        <div ref={hint} style={styles.hintRow} aria-live="polite">
          <div style={styles.hint}>
            <Text variant="bodySmall" style={{ color: c.onMedia, textAlign: 'center' }}>
              {busy ? t("Sto preparando la foto…") : ready ? t("Inquadra tutto il documento e assicurati che sia leggibile.") : t("Avvio della fotocamera…")}</Text>
          </div>
        </div>
        <div ref={flash} aria-hidden="true" style={styles.flash} />
        <div ref={controls} style={styles.controls}>
          <RoundButton ref={back} label={t("Torna indietro")} onPress={onClose} style={styles.control}>
            <SvgIcon shape={iconShapes.chevronLeft} size={26} color={c.onMedia} />
          </RoundButton>
          <RoundButton ref={shutter} label={t("Scatta")} disabled={!ready || busy} onPress={shoot} style={styles.shutter}>
            <span aria-hidden="true" style={styles.shutterFill} />
          </RoundButton>
          <RoundButton label={t("Scegli un’immagine")} disabled={galleryDisabled} onPress={onGallery} style={styles.control}>
            <SvgIcon shape={iconShapes.image} size={22} color={c.onMedia} />
          </RoundButton>
        </div>
      </div>
    </div>,
    host,
  );
}

// The rise of the sheet over the whole height.
const openingMs = 420;

// A 1×1 transparent GIF: replaces the WebView's default video poster.
const blankPoster = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function RoundButton({ ref, label, pressed, disabled = false, onPress, style, children }: {
  ref?: RefObject<HTMLButtonElement | null>; label: string; pressed?: boolean; disabled?: boolean; onPress: () => void; style: CSSProperties; children: ReactNode;
}) {
  return <button ref={ref} type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onPress}
    style={{ ...styles.round, ...style, ...(disabled ? styles.disabled : null) }}>{children}</button>;
}

const blur = (px: number): CSSProperties => ({ backdropFilter: `blur(${px}px)`, WebkitBackdropFilter: `blur(${px}px)` });
const styles = {
  layer: { position: 'absolute', inset: 0, zIndex: 1100, display: 'flex', flexDirection: 'column', backgroundColor: c.background, overflow: 'hidden' },
  // About a quarter of the visible height, under the status bar.
  band: { flex: '0 0 24%', boxSizing: 'border-box', display: 'flex',
    alignItems: 'flex-start', justifyContent: 'space-between', gap: 16,
    padding: '16px calc(20px + env(safe-area-inset-right, 0px)) 16px calc(20px + env(safe-area-inset-left, 0px))' },
  sheet: { position: 'relative', flex: '1 1 auto', minHeight: 0, backgroundColor: c.sheet, overflow: 'hidden',
    borderTopLeftRadius: radius.dialog, borderTopRightRadius: radius.dialog },
  video: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block',
    // The first frame fades in over the dark sheet instead of popping up.
    transition: `opacity ${motion.long + 100}ms ease-out, transform ${motion.long + 200}ms cubic-bezier(${motion.enter.join(', ')})` },
  // Centred in a full-width row (not `left: 50%`, which would leave the badge half the width and wrap it on three lines).
  hintRow: { position: 'absolute', top: 24, left: 16, right: 16, display: 'flex', justifyContent: 'center', pointerEvents: 'none' },
  hint: { maxWidth: 480, boxSizing: 'border-box', padding: '8px 14px', borderRadius: radius.pill, backgroundColor: c.badge, ...blur(10) },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '48px calc(32px + env(safe-area-inset-right, 0px)) calc(24px + env(safe-area-inset-bottom, 0px)) calc(32px + env(safe-area-inset-left, 0px))',
    background: `linear-gradient(to top, ${c.shade}, transparent)` },
  round: { display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0, margin: 0, border: 'none',
    borderRadius: '50%', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' },
  control: { width: 48, height: 48, backgroundColor: c.control, ...blur(12) },
  active: { width: 48, height: 48, backgroundColor: c.controlActive },
  // White disc inside a translucent ring, like a camera's shutter.
  shutter: { width: 72, height: 72, backgroundColor: 'transparent', boxShadow: `inset 0 0 0 4px ${c.ring}` },
  shutterFill: { display: 'block', width: 56, height: 56, borderRadius: '50%', backgroundColor: c.onMedia },
  flash: { position: 'absolute', inset: 0, backgroundColor: c.onMedia, opacity: 0, pointerEvents: 'none' },
  disabled: { opacity: 0.4, cursor: 'default' },
} satisfies Record<string, CSSProperties>;
