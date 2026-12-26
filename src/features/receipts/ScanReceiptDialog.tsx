import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Portal, ProgressBar, Text, useTheme } from 'react-native-paper';
import { AppDialog as Dialog } from '../../components/AppDialog';
import { Button, compactIconPadding, CancelButton, ConfirmButton, dialogActionPair, dialogActionsRow } from '../../components/Button';
import { SwitchRow } from '../../components/SwitchRow';
import { SvgIcon, iconShapes } from '../../components/SvgIcon';
import { StateLayerPressable } from '../../components/StateLayerPressable';
import type { Category } from '../../domain/category';
import type { RankedMerchant } from '../../domain/merchant';
import { parseAmountMinor } from '../../domain/expense';
import { todayInRome } from '../../domain/policy';
import {
  amountText, emptyProposal, receiptNotes, parseAiReceipt, receiptFields, scanConflicts, scanPatch,
  type ReceiptField, type ReceiptProposal, type ReceiptValues,
} from '../../domain/receipt';
import { receiptFromScan, type ScannedReceiptData } from '../../domain/scannedReceipt';
import { aiProviderLabels, aiSetupProblem, pdfPermission, receiptPrompt } from '../../domain/receiptAi';
import { useI18n } from '../../i18n/I18nProvider';
import { analyzeReceipt, isAbort } from '../../services/receiptAi';
import { glassSurface } from '../../theme/theme';
import { dashedOutline, layout, radius, spacing } from '../../theme/tokens';
import { useShortWindow, useSizeClass, useWindowWidth } from '../../theme/useSizeClass';
import { ExpenseFields } from '../expenses/ExpenseFields';
import { useReceiptAi } from './aiSettings';
import { CameraViewfinder } from './CameraViewfinder';
import { frameToJpeg, prepareImage, toBase64 } from './image';

type Props = {
  categories: readonly Category[];
  // Saved merchants ranked by use: the suggestions of "Esercente" in the review.
  merchants: readonly RankedMerchant[];
  // What the form holds now, as typed by the user (an untouched field is '').
  draft: ReceiptValues;
  // The reviewed values the user accepted. The form only fills its fields: saving stays on its own Save button. `scanned`:
  // what the receipt says (shop, total and date as reviewed, products and discount as read), kept by the form and saved
  // with the expense as its receipt ("AI & Lista scansioni", 26 November) only when "Salva" is pressed.
  onApply: (patch: Partial<Record<ReceiptField, string>>, scanned: ScannedReceiptData | null) => void;
  onClose: () => void;
};

// Width of the column of the fields under which the three review buttons no longer fit one row (natural widths ≈ 466 + gaps).
const inlineRowMinimum = 500;
// Windows lower than this get a tighter first step, so both sources stay in view without scrolling.
const pickRoomyHeight = 700;
// Half of a phone narrower than this cannot hold "Usa questi dati" (measured: truncated from 384 px down, whole at 390).
const shortUseLabelBelow = 390;
type Stage = 'pick' | 'camera' | 'ready' | 'consent' | 'working' | 'review';

const fieldLabels: Readonly<Record<ReceiptField, string>> = { amount: 'Importo', date: 'Data', description: 'Descrizione', merchant: 'Esercente', categoryId: 'Categoria' };
const unreadable = 'Acquisto non riconosciuto. Prova con una foto nitida o uno screenshot della conferma di acquisto.';

// Scan of a receipt for the new-expense form, in one dialog: choose or take a picture, preview it, read it with the
// user's AI provider (the only kind of scan since 21 November: the local OCR was removed on request), then review. The picture exists only in this component's
// memory and is released when the dialog closes. Nothing is ever saved from here: what was read reaches the form, which saves
// it with the expense (never the photo).
export function ScanReceiptDialog({ categories, merchants, draft, onApply, onClose }: Props) {
  const { t, locale } = useI18n();
  const { colors } = useTheme();
  const size = useSizeClass();
  const wide = size !== 'compact';
  const desktop = size === 'expanded';
  const windowWidth = useWindowWidth();
  const short = useShortWindow(pickRoomyHeight);
  const ai = useReceiptAi();
  // The API key is written only in Settings (user's request, 21 November: no key field in this dialog); a missing key is
  // said here like a missing service or model, and the scan waits for it.
  const setupProblem = aiSetupProblem(ai.settings) ?? (ai.apiKey.trim() ? null : 'Inserisci la chiave API in AI & Lista scansioni.');
  const aiReady = setupProblem === null;
  const provider = ai.settings.provider === 'none' ? '' : aiProviderLabels[ai.settings.provider];

  const [stage, setStage] = useState<Stage>('pick');
  const [image, setImage] = useState<Blob | null>(null);
  const pdf = image?.type === 'application/pdf';
  const supportsPdf = ai.settings.provider !== 'groq';
  const [preview, setPreview] = useState('');
  const [actionsWidth, setActionsWidth] = useState(0);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [proposal, setProposal] = useState<ReceiptProposal | null>(null);
  const [values, setValues] = useState<ReceiptValues>({ amount: '', date: '', description: '', merchant: '', categoryId: '' });
  const [replace, setReplace] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  // Width / height of the picture and of its box before enlarging: they tell how tall the enlarged picture is, and whether enlarging helps.
  const [ratio, setRatio] = useState<number | null>(null);
  const [boxRatio, setBoxRatio] = useState<number | null>(null);
  useEffect(() => {
    setRatio(null);
    if (preview) Image.getSize(preview, (width, height) => { if (width > 0 && height > 0) setRatio(width / height); }, () => {});
  }, [preview]);
  const running = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  // Any file accepted (the drop area, "Cambia file"), only pictures, only PDFs.
  const gallery = useRef<HTMLInputElement>(null);
  const pictures = useRef<HTMLInputElement>(null);
  const documents = useRef<HTMLInputElement>(null);

  // Closing in any way stops the work in progress and releases the picture.
  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // Live camera in the dialog on every device, phones included (17 November): the system camera behind the file picker
  // left the status bar of the installed app black until it was reopened (Chrome on Android, not fixable from the page).
  // The stream is stopped as soon as a picture is taken, the step is left or the dialog closes.
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  // Torch of the back camera, where the browser reports one (Chrome on Android): null = no button.
  const [torch, setTorch] = useState<boolean | null>(null);
  const stopCamera = () => { stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null; setCameraReady(false); setTorch(null); };
  useEffect(() => stopCamera, []);
  const openCamera = async () => {
    // Only a browser without getUserMedia (or a page outside a secure context) falls back to the system camera.
    if (!navigator.mediaDevices?.getUserMedia) { camera.current?.click(); return; }
    setError(null); setFailed(false);
    const back = stage === 'camera' ? 'pick' : stage;
    setStage('camera');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      stream.current = media;
      if (video.current) { video.current.srcObject = media; await video.current.play().catch(() => {}); }
      const track = media.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      setTorch(capabilities?.torch === true ? false : null);
      setCameraReady(true);
    } catch (problem) {
      stopCamera();
      const name = problem instanceof DOMException ? problem.name : '';
      setError(name === 'NotAllowedError' || name === 'SecurityError' ? 'Fotocamera non autorizzata: consenti l’accesso nel browser oppure scegli un’immagine.'
        : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'Nessuna fotocamera trovata: scegli un’immagine.' : 'Non è stato possibile usare la fotocamera: scegli un’immagine.');
      setStage(back === 'ready' && image ? 'ready' : 'pick');
    }
  };
  // The preview lives in the camera layer, mounted with the step: a stream that arrived before it is attached here.
  useEffect(() => {
    const element = video.current;
    if (stage !== 'camera' || !element || !stream.current || element.srcObject === stream.current) return;
    element.srcObject = stream.current;
    void element.play().catch(() => {});
  }, [stage, cameraReady]);
  const closeCamera = () => { stopCamera(); setStage(image ? 'ready' : 'pick'); };
  const toggleTorch = () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    const next = !torch;
    // `torch` is not in the DOM typings yet; a refusal leaves the state as it was.
    track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).then(() => setTorch(next), () => {});
  };
  const shoot = async () => {
    const source = video.current;
    if (!source || !source.videoWidth || preparing) return;
    // The camera layer stays up with the frame frozen until the picture is ready: encoding and preparing it take seconds on a phone,
    // and closing the layer at once showed the empty dialog, as if nothing had been taken (user's report, 4 December).
    setPreparing(true);
    source.pause();
    const shot = await frameToJpeg(source);
    if (!shot) { setPreparing(false); stopCamera(); setError('Non è stato possibile usare la fotocamera: scegli un’immagine.'); setStage(image ? 'ready' : 'pick'); return; }
    const done = await choose(shot, true);
    stopCamera();
    if (!done) setStage(image ? 'ready' : 'pick');
  };

  // `prepared`: the blob is already the upright, scaled JPEG (a camera shot), so it is not decoded and encoded again.
  const choose = async (file: Blob | undefined, prepared = false): Promise<boolean> => {
    if (!file) return false;
    setPreparing(true); setError(null); setFailed(false);
    try {
      const document = file.type === 'application/pdf' || (file instanceof File && /\.pdf$/i.test(file.name));
      if (document) {
        if (!supportsPdf) throw new Error('Con Groq usa uno screenshot del PDF.');
        if (file.size > 8 * 1024 * 1024 || await file.slice(0, 5).text() !== '%PDF-') throw new Error('Scegli un PDF valido fino a 8 MB.');
      }
      const ready = document ? new File([file], file instanceof File ? file.name : 'PDF', { type: 'application/pdf' })
        : prepared ? file : await prepareImage(file);
      setImage(ready); setPreview(document ? '' : URL.createObjectURL(ready)); setProposal(null); setZoomed(false); setStage('ready');
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Formato non supportato: usa una foto JPEG, PNG o WebP.');
      return false;
    } finally { setPreparing(false); }
  };

  const run = async () => {
    if (!image || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setStage('working'); setError(null); setFailed(false);
    const today = todayInRome();
    try {
      const base64 = await toBase64(image);
      const raw = await analyzeReceipt(ai.settings, ai.apiKey, { mime: image.type || 'image/jpeg', base64 },
        receiptPrompt(ai.settings.shareCategories ? categories : [], today, locale === 'it-IT' ? 'Italian' : 'English'), controller.signal);
      const result: ReceiptProposal = parseAiReceipt(raw, ai.settings.shareCategories ? categories : [], today);
      if (controller.signal.aborted) return;
      if (emptyProposal(result)) { setError(unreadable); setFailed(true); setStage('ready'); return; }
      setProposal(result);
      // The model already answers in the user's language.
      setValues({ amount: result.foreignTotal ? '' : amountText(result.amountMinor, locale === 'it-IT' ? ',' : '.'), date: result.date,
        description: result.description, merchant: result.merchant, categoryId: result.categoryId });
      setReplace(false);
      setStage('review');
    } catch (problem) {
      if (controller.signal.aborted || isAbort(problem)) return;
      setError(problem instanceof Error ? problem.message : unreadable); setFailed(true); setStage('ready');
    } finally { if (running.current === controller) running.current = null; }
  };
  const start = () => {
    setZoomed(false);
    if (pdf ? ai.settings.pdfConsent !== pdfPermission(ai.settings) : !ai.consented) { setStage('consent'); return; }
    void run();
  };
  const cancelWork = () => { running.current?.abort(); running.current = null; setStage('ready'); };

  const conflicts = stage === 'review' ? scanConflicts(draft, values) : [];
  const patch = scanPatch(draft, values, replace);
  const apply = () => {
    const service = ai.settings.provider;
    onApply(patch, proposal && service !== 'none' ? receiptFromScan(values, proposal, service) : null);
    onClose();
  };
  const flagged = (status: 'uncertain' | 'missing') => (proposal ? receiptFields.filter((field) => proposal.status[field] === status).map((field) => t(fieldLabels[field])).join(', ') : '');
  // Before the scan and while it runs the photo takes all the free space (24 December, on request: it was a 240 dp strip over an empty
  // page), and enlarged it is as wide as its column, at its own proportions, in the page's scroll. On phones a picture already as wide
  // as its box has nothing to enlarge.
  const canZoom = zoomed || stage === 'review' || desktop || (ratio !== null && boxRatio !== null && ratio < boxRatio * 0.9);
  const pictureSize = stage === 'review' ? (zoomed ? { height: 640 } : wide ? styles.pictureFill : { height: 240 })
    : [styles.pictureGrow, short && styles.pictureGrowShort, zoomed && ratio !== null && { aspectRatio: ratio }];
  const picture = pdf ? <View style={[styles.block, glassSurface(colors), { padding: spacing.lg, borderRadius: radius.group }]}>
    <Text variant="titleMedium">{image instanceof File ? image.name : 'PDF'}</Text>
    {stage !== 'review' && <Text>{t("Viene inviato il PDF intero. Controlla tutte le pagine prima di continuare.")}</Text>}
  </View> : preview ? (
    // Review on a wide window: the photo takes the height of the form beside it (no fixed height, no empty space under the fields).
    <View style={[styles.picture, glassSurface(colors), pictureSize]}
      onLayout={zoomed ? undefined : ({ nativeEvent: { layout: box } }) => { if (box.height > 0) setBoxRatio(box.width / box.height); }}>
      <Image source={{ uri: preview }} resizeMode="contain" style={StyleSheet.absoluteFill} accessibilityLabel={t("Immagine dell’acquisto")} />
      {/* Enlarge/reduce as an icon on the photo's corner, before the scan and in the review, never a loose line of text
          between photo and buttons (user's requests, 22 November). */}
      {(stage === 'ready' || stage === 'review') && canZoom && <StateLayerPressable layerColor={colors.onSecondaryContainer} radius={radius.pill} onPress={() => setZoomed((value) => !value)}
        accessibilityRole="button" accessibilityLabel={zoomed ? t("Riduci la foto") : t("Ingrandisci la foto")}
        style={[styles.zoomIcon, { backgroundColor: colors.secondaryContainer }]}>
        <SvgIcon shape={zoomed ? iconShapes.shrink : iconShapes.expand} size={22} color={colors.onSecondaryContainer} />
      </StateLayerPressable>}
      {stage === 'ready' && dragging && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dropCover, { backgroundColor: `${colors.surface}E6`, borderColor: colors.primary }]}>
        <Text variant="titleLarge" style={styles.centred}>{t("Rilascia il file qui")}</Text>
      </View>}
    </View>
  ) : null;

  // A screenshot pasted (Ctrl+V / ⌘V) or an image dropped on the page while the dialog waits for one is the same as choosing it
  // (19 December, on request: on a computer the purchase is almost always a screenshot). Text pastes are left alone; during the
  // dragging the area of the page shows where to drop.
  const acceptsFile = stage === 'pick' || stage === 'ready';
  useEffect(() => {
    if (!acceptsFile || preparing || typeof document === 'undefined') return undefined;
    const imageOf = (files: FileList | undefined) => (files ? [...files].find((file) => file.type.startsWith('image/') || file.type === 'application/pdf') : undefined);
    const withFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes('Files'));
    let depth = 0;
    const paste = (event: ClipboardEvent) => {
      const file = imageOf(event.clipboardData?.files);
      if (!file) return;
      event.preventDefault();
      void choose(file);
    };
    const enter = (event: DragEvent) => { if (withFiles(event)) { depth += 1; setDragging(true); } };
    const over = (event: DragEvent) => { if (!withFiles(event)) return; event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; };
    const leave = (event: DragEvent) => { if (withFiles(event) && --depth <= 0) { depth = 0; setDragging(false); } };
    const drop = (event: DragEvent) => {
      if (!withFiles(event)) return;
      event.preventDefault();
      depth = 0; setDragging(false);
      // Any dropped file: one that is not an image gets the usual "Formato non supportato".
      void choose(imageOf(event.dataTransfer?.files) ?? event.dataTransfer?.files[0]);
    };
    document.addEventListener('paste', paste);
    document.addEventListener('dragenter', enter);
    document.addEventListener('dragover', over);
    document.addEventListener('dragleave', leave);
    document.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('paste', paste);
      document.removeEventListener('dragenter', enter);
      document.removeEventListener('dragover', over);
      document.removeEventListener('dragleave', leave);
      document.removeEventListener('drop', drop);
      setDragging(false);
    };
  // `choose` only uses state setters and refs: a new one at every render is the same function.
  }, [acceptsFile, preparing, supportsPdf]);
  // Drag and paste hints only where they work: not on a touch-first screen (phones, tablets without a mouse).
  const pointerFine = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches !== true;
  const pasteKeys = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘V' : 'Ctrl+V';

  const inputs = <>
    <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ''; }} />
    {/* Also opened from the live camera: a picture chosen there closes the camera first. */}
    {([[gallery, supportsPdf ? 'image/*,application/pdf,.pdf' : 'image/*'], [pictures, 'image/*'], [documents, 'application/pdf,.pdf']] as const).map(([ref, accept], index) =>
      <input key={index} ref={ref} type="file" accept={accept} hidden onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file && stream.current) closeCamera();
        void choose(file);
      }} />)}
  </>;
  // In the preview: two tonal pills in equal halves, under the photo or, on desktop, under "Scansiona".
  const sourceButtons = <View style={[styles.sources, desktop && styles.sourcesWrap]}>
    <Button mode="contained-tonal" disabled={preparing} icon={({ size, color }) => <SvgIcon shape={iconShapes.camera} size={size} color={color} />}
      compact={!wide} style={[styles.source, desktop && styles.sourceWrap]} contentStyle={!wide && compactIconPadding.snug.content} labelStyle={!wide && compactIconPadding.snug.label}
      accessibilityLabel={t("Scatta una foto")} onPress={() => void openCamera()}>{wide ? t("Scatta una foto") : t("Scatta foto")}</Button>
    <Button mode="contained-tonal" disabled={preparing} loading={preparing} icon={({ size, color }) => <SvgIcon shape={iconShapes.image} size={size} color={color} />}
      compact={!wide} style={[styles.source, desktop && styles.sourceWrap]} contentStyle={!wide && compactIconPadding.snug.content} labelStyle={!wide && compactIconPadding.snug.label}
      accessibilityLabel={t("Cambia file")}
      onPress={() => gallery.current?.click()}>{t("Cambia file")}</Button>
  </View>;
  const notice = (message: string, kind: 'setup' | 'error') => {
    const ink = kind === 'error' ? colors.onErrorContainer : colors.onTertiaryContainer;
    return <View style={[styles.notice, { backgroundColor: kind === 'error' ? colors.errorContainer : colors.tertiaryContainer }]} role={kind === 'error' ? 'alert' : 'status'}>
      <SvgIcon shape={iconShapes.alert} size={20} color={ink} />
      <Text variant="bodyMedium" style={[styles.noticeText, { color: ink }]}>{t(message)}</Text>
    </View>;
  };
  // Desktop, before and during the scan: the photo in one column and what to do beside it, as in the review that follows.
  const beside = (content: ReactNode) => <View style={[styles.columns, styles.columnsGrow]}>
    <View style={zoomed ? styles.sideZoomed : styles.half}>{picture}</View>
    <View style={[styles.half, styles.besideColumn, zoomed && styles.besideTop]}><View style={styles.besideContent}>{content}</View></View>
  </View>;
  const headingCircle = short ? 48 : 72;
  const heading = (icon: string, title: string, text?: string) => <View style={[styles.pickIntro, short && styles.pickIntroShort]}>
    <View style={[styles.pickIcon, { width: headingCircle, height: headingCircle, backgroundColor: colors.secondaryContainer }]}>
      <SvgIcon shape={icon} size={headingCircle / 2} color={colors.onSecondaryContainer} />
    </View>
    <View style={styles.pickLines}>
      <Text variant="headlineSmall" style={styles.centred}>{title}</Text>
      {text !== undefined && <Text variant="bodyLarge" style={[styles.centred, balanced, { color: colors.onSurfaceVariant }]}>{text}</Text>}
    </View>
  </View>;

  let body;
  let actions;
  // The live camera is a layer of its own over everything (CameraViewfinder); under it the dialog keeps the step it
  // came from, so closing the camera shows it unchanged.
  const shown: Stage = stage === 'camera' ? (image ? 'ready' : 'pick') : stage;
  if (shown === 'pick') {
    // One surface in the glass language of the app instead of two filled blocks (23 December, on request). With a mouse it is the
    // drop area, pressable as a whole, with the two sources inside; on touch it introduces the page and the two sources are the
    // full-width pills at its foot, the camera first.
    const circle = short ? 48 : desktop ? 88 : 72;
    const dropping = pointerFine && dragging;
    const takePhoto = <Button key="camera" mode={pointerFine ? 'contained-tonal' : 'contained'} disabled={preparing} onPress={() => void openCamera()}
      icon={({ size: side, color }) => <SvgIcon shape={iconShapes.camera} size={side} color={color} />}
      style={[styles.pickButton, wide && styles.pickButtonWide]} contentStyle={styles.pickButtonContent} labelStyle={styles.pickButtonLabel}>{t("Scatta una foto")}</Button>;
    // With a mouse one button for both, like the area around it: the system's file window already shows pictures and PDFs together.
    const chooseFile = <Button key="file" mode="contained" disabled={preparing} onPress={() => gallery.current?.click()}
      icon={({ size: side, color }) => <SvgIcon shape={supportsPdf ? iconShapes.file : iconShapes.image} size={side} color={color} />}
      style={[styles.pickButton, wide && styles.pickButtonWide]} contentStyle={styles.pickButtonContent} labelStyle={styles.pickButtonLabel}>{supportsPdf ? t("Scegli un file") : t("Scegli un’immagine")}</Button>;
    const chooseImage = <Button key="image" mode="contained-tonal" disabled={preparing} onPress={() => pictures.current?.click()}
      icon={({ size: side, color }) => <SvgIcon shape={iconShapes.image} size={side} color={color} />}
      style={[styles.pickButton, (wide || supportsPdf) && styles.pickButtonWide]} contentStyle={styles.pickButtonContent} labelStyle={styles.pickButtonLabel}>{supportsPdf ? t("Immagine") : t("Scegli un’immagine")}</Button>;
    const choosePdf = supportsPdf && <Button key="pdf" mode="contained-tonal" disabled={preparing} onPress={() => documents.current?.click()}
      icon={({ size: side, color }) => <SvgIcon shape={iconShapes.file} size={side} color={color} />}
      style={[styles.pickButton, styles.pickButtonWide]} contentStyle={styles.pickButtonContent} labelStyle={styles.pickButtonLabel}>{t("PDF")}</Button>;
    // On touch pictures and PDFs apart (26 December, on request): on phones side by side under the camera, from medium one row of three.
    const sources = <View style={[styles.pickButtons, wide && styles.pickButtonsWide]}>
      {pointerFine ? [chooseFile, takePhoto] : wide ? [takePhoto, chooseImage, choosePdf]
        : [takePhoto, <View key="files" style={styles.pickFiles}>{chooseImage}{choosePdf}</View>]}
    </View>;
    body = <>
      {setupProblem && notice(setupProblem, 'setup')}
      <View style={[styles.pickCard, short && styles.pickCardShort, glassSurface(colors), styles.dropArea, { borderColor: colors.outline },
        dropping && { borderColor: colors.primary, backgroundColor: `${colors.primary}1F` }]}>
        {/* The mouse can press anywhere in the area; keyboard and screen readers use the button inside, which does the same. */}
        {pointerFine && <StateLayerPressable aria-hidden focusable={false} tabIndex={-1} disabled={preparing} layerColor={colors.onSurface} radius={radius.group}
          onPress={() => gallery.current?.click()} style={StyleSheet.absoluteFill} />}
        <View pointerEvents="none" style={[styles.pickIntro, short && styles.pickIntroShort]} accessibilityLiveRegion="polite">
          <View style={[styles.pickIcon, { width: circle, height: circle, backgroundColor: dropping ? colors.primary : colors.secondaryContainer }]}>
            {preparing ? <ActivityIndicator size={circle / 2} color={colors.onSecondaryContainer} />
              : <SvgIcon shape={pointerFine ? iconShapes.image : iconShapes.receipt} size={circle / 2} color={dropping ? colors.onPrimary : colors.onSecondaryContainer} />}
          </View>
          <View style={styles.pickLines}>
            <Text variant={desktop ? 'headlineSmall' : 'titleLarge'} style={styles.centred}>
              {dropping ? t("Rilascia il file qui") : pointerFine ? t("Trascina qui il file") : t("Fotografa lo scontrino")}</Text>
            <Text variant={short ? 'bodyMedium' : 'bodyLarge'} style={[styles.centred, balanced, { color: colors.onSurfaceVariant }]}>
              {pointerFine ? t("Scontrino, ricevuta o conferma d’acquisto. Puoi anche incollarla con {p0}.", { p0: pasteKeys })
                : t("Va bene anche lo screenshot di una ricevuta o di una conferma d’acquisto.")}</Text>
          </View>
        </View>
        {pointerFine && sources}
        {pointerFine && !short && <Text pointerEvents="none" variant="bodySmall" style={[styles.centred, { color: colors.onSurfaceVariant }]}>{supportsPdf ? t("JPEG, PNG, WebP o PDF.") : t("JPEG, PNG o WebP.")}</Text>}
      </View>
      {error && notice(error, 'error')}
      {!pointerFine && sources}
    </>;
    actions = <CancelButton onPress={onClose}>{t("Annulla")}</CancelButton>;
  } else if (shown === 'ready') {
    const label = failed ? t("Riprova") : t("Scansiona");
    const legible = t("Controlla che importo, data e negozio si leggano bene.");
    // Service, model or key still missing: said here, the scan waits for Settings.
    const notices = <>{setupProblem && notice(setupProblem, 'setup')}{error && notice(error, 'error')}</>;
    if (desktop) {
      body = beside(<>
        {!setupProblem && !error && heading(iconShapes.receipt, t("Pronta per la scansione"), legible)}
        {notices}
        <View style={styles.besideActions}>
          <ConfirmButton disabled={preparing || !aiReady} onPress={start} contentStyle={styles.pickButtonContent} labelStyle={styles.pickButtonLabel}>{label}</ConfirmButton>
          {sourceButtons}
        </View>
      </>);
      actions = null;
    } else {
      body = <>
        {picture}
        {notices}
        {!short && !setupProblem && !error && <Text variant="bodyMedium" style={[styles.centred, balanced, { color: colors.onSurfaceVariant }]}>{legible}</Text>}
        {sourceButtons}
      </>;
      actions = <ConfirmButton disabled={preparing || !aiReady} onPress={start}>{label}</ConfirmButton>;
    }
  } else if (shown === 'consent') {
    // The same layout as the steps around it (24 December, on request): the photo about to be sent stays in view. The choices are in
    // the body, not in the dialog's actions, which leave "Annulla" out: here it goes back to the photo instead of closing the page.
    const title = pdf ? t("Inviare il PDF a {p0}?", { p0: provider }) : t("Inviare l’immagine a {p0}?", { p0: provider });
    const terms = <View style={styles.block}>
      <Text variant="bodyMedium">{t("Nummo invia il file a {p0} ({p1}). Il servizio applica le proprie condizioni. Nummo conserva i dati letti quando salvi la spesa.", { p0: provider, p1: ai.destination })}</Text>
      {ai.settings.shareCategories && <Text>{t("Sono inclusi i nomi delle categorie.")}</Text>}
      <View style={styles.sensitive}>
        <SvgIcon shape={iconShapes.shieldAlert} size={20} color={colors.onSurfaceVariant} />
        <Text variant="bodyMedium" style={[styles.noticeText, { color: colors.onSurfaceVariant }]}>{t("Il file può contenere dati personali, come le ultime cifre della carta o il codice fiscale.")}</Text>
      </View>
    </View>;
    const choices = <View style={styles.besideActions}>
      <ConfirmButton onPress={() => { if (pdf) ai.change({ pdfConsent: pdfPermission(ai.settings) }); else ai.giveConsent(); void run(); }} contentStyle={styles.pickButtonContent} labelStyle={styles.pickButtonLabel}>{t("Acconsento e invio")}</ConfirmButton>
      <CancelButton onPress={() => setStage('ready')}>{t("Annulla")}</CancelButton>
    </View>;
    body = desktop ? beside(<>{heading(iconShapes.shield, title)}{terms}{choices}</>) : <>
      {!short && picture}
      <Text variant="titleLarge" accessibilityRole="header" aria-level={2}>{title}</Text>
      {terms}
      {choices}
    </>;
    actions = null;
  } else if (shown === 'working') {
    const running = t("Analisi con {p0} in corso…", { p0: provider });
    // Paper's web wrapper is as tall as its parent: without a box of its own it pushed "Annulla" out of view.
    const progress = <View style={styles.progress}><ProgressBar indeterminate style={styles.progress} accessibilityLabel={t("Scansione in corso")} /></View>;
    const cancel = <CancelButton onPress={cancelWork}>{t("Annulla")}</CancelButton>;
    body = desktop ? beside(<View style={styles.working} accessibilityLiveRegion="polite">
      {heading(iconShapes.sparkles, running)}
      {progress}
      {cancel}
    </View>) : <>
      {picture}
      <View style={styles.block} accessibilityLiveRegion="polite">
        <Text variant="bodyLarge" style={styles.centred}>{running}</Text>
        {progress}
      </View>
    </>;
    actions = desktop ? null : cancel;
  } else {
    const uncertain = flagged('uncertain');
    const missing = flagged('missing');
    // Wide window, photo not enlarged: the buttons move into the column of the fields (the dialog then has no action row).
    const inline = wide && !zoomed;
    const review = <View style={styles.block}>
      {(uncertain || missing || proposal!.notes.length > 0) && (
        <View style={[styles.notice, { backgroundColor: colors.tertiaryContainer }]} accessibilityRole="alert">
          <SvgIcon shape={iconShapes.alert} size={20} color={colors.onTertiaryContainer} />
          <View style={styles.noticeText}>
            {uncertain !== '' && <Text variant="bodyMedium" style={{ color: colors.onTertiaryContainer }}>{t("Da controllare: {p0}", { p0: uncertain })}</Text>}
            {missing !== '' && <Text variant="bodyMedium" style={{ color: colors.onTertiaryContainer }}>{t("Non trovato: {p0}", { p0: missing })}</Text>}
            {proposal!.foreignTotal && <Text>{t("Totale originale: {p0}. Inserisci il valore addebitato in euro.", { p0: locale === 'it-IT' ? proposal!.foreignTotal : proposal!.foreignTotal.replace(',', '.') })}</Text>}
            {proposal!.notes.filter(note => !proposal!.foreignTotal || note !== receiptNotes.notEuro).map((note) => <Text key={note} variant="bodySmall" style={{ color: colors.onTertiaryContainer }}>{t(note)}</Text>)}
          </View>
        </View>
      )}
      <ExpenseFields dense values={values} errors={{}} categories={categories}
        merchant={{ value: values.merchant, merchants, onChange: (merchant) => setValues((current) => ({ ...current, merchant })) }}
        onChange={(field, value) => setValues((current) => ({ ...current, [field]: value }))} onBlur={() => {}} />
      {/* Products and discounts read are not shown (removed on request, 17 November): only the expense fields are reviewed. */}
      {conflicts.length > 0 && <SwitchRow label={t("Sostituisci i dati già inseriti")} value={replace} onChange={setReplace}
        supporting={t("Hai già compilato: {p0}. Senza questa scelta restano come sono.", { p0: conflicts.map((field) => t(fieldLabels[field])).join(', ') })} />}
    </View>;
    // Phone: "Scansiona di nuovo" on its own full-width row, then "Annulla" and "Usa questi dati" sharing the next one, so all three
    // line up with the fields (user's request, 21 November).
    // Wide window with a narrow column of fields (the three do not fit one row, ≈500): stacked like on a phone, never two rows of
    // unequal buttons.
    const stacked = inline && actionsWidth > 0 && actionsWidth < inlineRowMinimum;
    const grow = stacked || !wide ? styles.equal : inline ? styles.inlineAction : undefined;
    const again = <CancelButton key="again" onPress={() => setStage('ready')} style={[grow, (stacked || !wide) && styles.fullRow]}>{t("Scansiona di nuovo")}</CancelButton>;
    const cancel = <CancelButton onPress={onClose} style={grow}>{t("Annulla")}</CancelButton>;
    // Narrow phones: short label, full name for screen readers (like "Scansiona acquisto" in the form).
    const use = <ConfirmButton disabled={Object.keys(patch).length === 0 || (!!proposal?.foreignTotal && parseAmountMinor(values.amount) === null)} onPress={apply} style={grow} accessibilityLabel={t("Usa questi dati")}>
      {!wide && windowWidth < shortUseLabelBelow ? t("Usa i dati") : t("Usa questi dati")}</ConfirmButton>;
    body = inline
      ? <>
        <View style={styles.columns}><View style={styles.side}>{picture}</View><View style={styles.main}>{review}</View></View>
        {/* The three buttons sit under the column of the fields, as wide as the inputs, well below the last one. They are a row of their own, so the
            photo (as tall as the fields) never ends on the same line as the buttons (user's request, 21 November). */}
        <View style={styles.actionsRow}><View style={styles.sideActions} /><View style={styles.main}><View style={styles.inlineActions} onLayout={(event) => setActionsWidth(event.nativeEvent.layout.width)}>{again}{cancel}{use}</View></View></View>
      </>
      : <>{picture}{review}</>;
    // "Scansiona di nuovo" outlined like "Annulla" (a way back, to the photo), never a bare text action among the buttons.
    // "Annulla" and "Usa questi dati" stay together: on a phone the row wraps with "Scansiona di nuovo" above the pair,
    // instead of leaving the confirmation alone on the second line. All right-aligned (no auto margin, unlike Elimina).
    actions = inline ? null : [
      again,
      <View key="pair" style={[dialogActionPair, styles.pairEnd, !wide && styles.fullRow]}>{cancel}{use}</View>,
    ];
  }

  return <Portal><Dialog visible dismissable={stage !== 'working' && stage !== 'camera'} onDismiss={onClose} style={wide && stage === 'review' ? styles.wideDialog : undefined}>
    <Dialog.Title>{stage === 'review' ? t("Controlla i dati") : t("Scansiona acquisto")}</Dialog.Title>
    <View style={[styles.area, styles.content, shown !== 'review' && styles.pickContent, shown !== 'pick' && actions != null && styles.aboveActions]}>
      {inputs}
      {body}
    </View>
    {/* `actions` is a button or an array of keyed buttons (or a keyed View holding a pair), never a Fragment: Dialog.Actions clones each child to add
        `compact` and its margin, and a Fragment cannot take them ("Invalid prop `compact` supplied to React.Fragment"). */}
    {actions && <Dialog.Actions style={dialogActionsRow}>{actions}</Dialog.Actions>}
    {stage === 'camera' && <CameraViewfinder videoRef={video} ready={cameraReady} galleryDisabled={preparing} busy={preparing}
      torch={torch === null ? null : { on: torch, toggle: toggleTorch }}
      onShoot={() => void shoot()} onGallery={() => pictures.current?.click()} onClose={closeCamera} />}
  </Dialog></Portal>;
}

// Lines of similar length instead of a last word alone (web property, missing from the RN types).
const balanced = { textWrap: 'balance' } as object;

const styles = StyleSheet.create({
  wideDialog: { maxWidth: 920 },
  area: { minHeight: 0, paddingHorizontal: spacing.xl },
  content: { paddingVertical: spacing.sm, gap: spacing.lg },
  pairEnd: { marginLeft: 0 },
  block: { gap: spacing.md },
  // The two photo buttons in equal halves; in the desktop column they wrap to a row each when it is narrow.
  sources: { flexDirection: 'row', flexWrap: 'nowrap', gap: spacing.md },
  sourcesWrap: { flexWrap: 'wrap' },
  source: { flex: 1, minWidth: 0, borderRadius: radius.pill },
  sourceWrap: { flexBasis: 200 },
  columnsGrow: { flexGrow: 1 },
  half: { flex: 1, minWidth: 0 },
  sideZoomed: { flex: 2, minWidth: 0 },
  besideColumn: { justifyContent: 'center', alignItems: 'center' },
  // Beside an enlarged photo, taller than the window, the actions stay at the top.
  besideTop: { justifyContent: 'flex-start' },
  besideContent: { width: '100%', maxWidth: 440, gap: spacing.xl },
  besideActions: { gap: spacing.md },
  working: { gap: spacing.xl },
  sensitive: { flexDirection: 'row', gap: spacing.md },
  pickContent: { flexGrow: 1, paddingBottom: spacing.xl },
  aboveActions: { paddingBottom: spacing.sm },
  pickCard: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl, paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl, borderRadius: radius.group },
  dropArea: { ...dashedOutline },
  pickIntro: { alignItems: 'center', gap: spacing.xl, maxWidth: '100%' },
  pickCardShort: { gap: spacing.lg, paddingVertical: spacing.lg, paddingHorizontal: spacing.lg },
  pickIntroShort: { gap: spacing.md },
  pickIcon: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pickLines: { alignItems: 'center', gap: spacing.sm, maxWidth: 480 },
  centred: { textAlign: 'center' },
  // Full-width pills on phones, like "Salva spesa"; from medium side by side, in equal parts.
  pickButtons: { alignSelf: 'stretch', gap: spacing.md },
  pickButtonsWide: { flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 600 },
  pickFiles: { flexDirection: 'row', gap: spacing.md },
  pickButton: { flexGrow: 1, flexBasis: 'auto', borderRadius: radius.pill },
  pickButtonWide: { flexBasis: 0, minWidth: 0 },
  pickButtonContent: { minHeight: layout.controlHeight },
  pickButtonLabel: { fontWeight: '600' },
  picture: { width: '100%', borderRadius: radius.group, overflow: 'hidden' },
  pictureGrow: { flexGrow: 1, minHeight: 240 },
  pictureGrowShort: { minHeight: 160 },
  dropCover: { alignItems: 'center', justifyContent: 'center', padding: spacing.lg, ...dashedOutline, borderRadius: radius.group },
  zoomIcon: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' },
  pictureFill: { flex: 1, minHeight: 240 },
  progress: { height: 6, borderRadius: radius.pill },
  columns: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.xl },
  side: { flex: 2, minWidth: 0, gap: spacing.lg },
  main: { flex: 3, minWidth: 0 },
  actionsRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.xl, marginTop: spacing.xxxl + spacing.xl - spacing.lg, marginBottom: spacing.lg },
  // Empty space under the photo, so the buttons line up with the column of the fields.
  sideActions: { flex: 2, minWidth: 0, justifyContent: 'flex-start', alignItems: 'flex-start' },
  inlineActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  inlineAction: { flexGrow: 1 },
  fullRow: { flexBasis: '100%', flexGrow: 1 },
  // Phone: "Annulla" and "Usa questi dati" exactly as wide as each other.
  equal: { flex: 1 },
  notice: { flexDirection: 'row', gap: spacing.md, padding: spacing.md, borderRadius: radius.card },
  noticeText: { flex: 1, minWidth: 0, gap: spacing.xs },
});
