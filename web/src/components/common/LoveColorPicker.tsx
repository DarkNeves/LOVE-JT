import { Check, ChevronDown, Palette } from 'lucide-react';
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { handleRadioGroupKeyDown } from '../../utils/radioKeyboard';

import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Modal } from './Modal';

export interface LoveColorOption<T extends string = string> {
  value: T | null;
  label: string;
  color: string;
}

export const LOVE_COLOR_PRESETS: readonly LoveColorOption[] = [
  { value: '#7A3148', label: 'Vinho', color: '#7A3148' },
  { value: '#B8326A', label: 'Rosa', color: '#B8326A' },
  { value: '#6741A5', label: 'Roxo', color: '#6741A5' },
  { value: '#2F5F91', label: 'Azul', color: '#2F5F91' },
  { value: '#376B5A', label: 'Verde', color: '#376B5A' },
  { value: '#B94F49', label: 'Coral', color: '#B94F49' }
] as const;

interface LoveColorPickerProps<T extends string> {
  label: string;
  value: T | null;
  previewColor: string;
  options: readonly LoveColorOption<T>[];
  customColor: string;
  customSelected: boolean;
  onSelect: (value: T | null) => void;
  onCustomColorChange: (color: string) => void;
  disabled?: boolean;
  compact?: boolean;
  allowCustom?: boolean;
  panelPresentation?: 'inline' | 'bottom-sheet';
}

interface RgbColor {
  red: number;
  green: number;
  blue: number;
}

interface HsvColor {
  hue: number;
  saturation: number;
  value: number;
}

interface ColorPickerStyle extends CSSProperties {
  '--love-color-preview': string;
  '--love-color-hue'?: string;
  '--love-color-saturation'?: string;
  '--love-color-brightness'?: string;
  '--love-color-hue-position'?: string;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizeHex(value: string) {
  const compact = value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(compact)) {
    return `#${compact.split('').map((character) => `${character}${character}`).join('')}`.toUpperCase();
  }
  return /^[0-9a-f]{6}$/i.test(compact) ? `#${compact.toUpperCase()}` : null;
}

function rgbToHex({ red, green, blue }: RgbColor) {
  const channel = (value: number) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0');
  return `#${channel(red)}${channel(green)}${channel(blue)}`.toUpperCase();
}

function hexToRgb(value: string): RgbColor {
  const hex = normalizeHex(value) ?? '#20242B';
  return {
    red: Number.parseInt(hex.slice(1, 3), 16),
    green: Number.parseInt(hex.slice(3, 5), 16),
    blue: Number.parseInt(hex.slice(5, 7), 16)
  };
}

function rgbToHsv({ red, green, blue }: RgbColor): HsvColor {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * (((b - r) / delta) + 2);
    else hue = 60 * (((r - g) / delta) + 4);
  }
  if (hue < 0) hue += 360;
  return { hue, saturation: max === 0 ? 0 : delta / max, value: max };
}

function hsvToRgb({ hue, saturation, value }: HsvColor): RgbColor {
  const chroma = value * saturation;
  const sector = hue / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  const offset = value - chroma;
  let channels: [number, number, number];
  if (sector < 1) channels = [chroma, x, 0];
  else if (sector < 2) channels = [x, chroma, 0];
  else if (sector < 3) channels = [0, chroma, x];
  else if (sector < 4) channels = [0, x, chroma];
  else if (sector < 5) channels = [x, 0, chroma];
  else channels = [chroma, 0, x];
  return {
    red: Math.round((channels[0] + offset) * 255),
    green: Math.round((channels[1] + offset) * 255),
    blue: Math.round((channels[2] + offset) * 255)
  };
}

function optionStyle(color: string): ColorPickerStyle {
  return { '--love-color-preview': color };
}

function editorStyle(color: string, hsv: HsvColor): ColorPickerStyle {
  return {
    '--love-color-preview': color,
    '--love-color-hue': `${hsv.hue}deg`,
    '--love-color-saturation': `${hsv.saturation * 100}%`,
    '--love-color-brightness': `${(1 - hsv.value) * 100}%`,
    '--love-color-hue-position': `${(hsv.hue / 360) * 100}%`
  };
}

function sameValue(left: string | null, right: string | null) {
  if (left?.startsWith('#') && right?.startsWith('#')) return left.toUpperCase() === right.toUpperCase();
  return left === right;
}

export function LoveColorPicker<T extends string>({
  label,
  value,
  previewColor,
  options,
  customColor,
  customSelected,
  onSelect,
  onCustomColorChange,
  disabled = false,
  compact = false,
  allowCustom = true,
  panelPresentation = 'inline'
}: LoveColorPickerProps<T>) {
  const initialHex = normalizeHex(customColor) ?? normalizeHex(previewColor) ?? '#20242B';
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [hsv, setHsv] = useState<HsvColor>(() => rgbToHsv(hexToRgb(initialHex)));
  const [hexInput, setHexInput] = useState(initialHex);
  const selectedOption = customSelected ? null : options.find((option) => sameValue(option.value, value));
  const selectedLabel = customSelected ? 'Personalizada' : selectedOption?.label ?? 'Cor atual';
  const editorColor = rgbToHex(hsvToRgb(hsv));
  const rgb = hsvToRgb(hsv);

  useEffect(() => {
    if (isEditorOpen) return;
    const nextHex = normalizeHex(customColor) ?? normalizeHex(previewColor) ?? '#20242B';
    setHexInput(nextHex);
    setHsv(rgbToHsv(hexToRgb(nextHex)));
  }, [customColor, previewColor, isEditorOpen]);

  const applyHsv = (next: HsvColor) => {
    const normalized = {
      hue: ((next.hue % 360) + 360) % 360,
      saturation: clamp(next.saturation, 0, 1),
      value: clamp(next.value, 0, 1)
    };
    const hex = rgbToHex(hsvToRgb(normalized));
    setHsv(normalized);
    setHexInput(hex);
    onCustomColorChange(hex);
  };

  const applyRgb = (next: RgbColor) => {
    const normalized = {
      red: clamp(next.red, 0, 255),
      green: clamp(next.green, 0, 255),
      blue: clamp(next.blue, 0, 255)
    };
    const hex = rgbToHex(normalized);
    setHsv(rgbToHsv(normalized));
    setHexInput(hex);
    onCustomColorChange(hex);
  };

  const updateSaturationValue = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    applyHsv({
      ...hsv,
      saturation: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      value: 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1)
    });
  };

  const updateHue = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    applyHsv({ ...hsv, hue: clamp((event.clientX - rect.left) / rect.width, 0, 1) * 359.999 });
  };

  const openEditor = () => {
    const nextHex = normalizeHex(customColor) ?? normalizeHex(previewColor) ?? '#20242B';
    setHexInput(nextHex);
    setHsv(rgbToHsv(hexToRgb(nextHex)));
    setIsOpen(false);
    setIsEditorOpen(true);
  };

  const closeOverlay = () => {
    setIsOpen(false);
    setIsEditorOpen(false);
  };

  const pickerPanel = (
    <div className="love-color-picker__panel">
      <div className={`love-color-picker__options${allowCustom ? '' : ' is-complete'}`} role="radiogroup" onKeyDown={handleRadioGroupKeyDown} aria-label={label}>
        {options.map((option) => {
          const selected = !customSelected && sameValue(option.value, value);
          return (
            <button
              key={option.value ?? 'default'}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected || (!selectedOption && option === options[0]) ? 0 : -1}
              className={selected ? 'is-selected' : ''}
              onClick={() => {
                onSelect(option.value);
                setIsOpen(false);
                triggerRef.current?.focus({ preventScroll: true });
              }}
            >
              <span style={optionStyle(option.color)}>{selected ? <Check size={13} /> : null}</span>
              <small>{option.label}</small>
            </button>
          );
        })}
      </div>

      {allowCustom ? (
        <button className={`love-color-picker__custom${customSelected ? ' is-selected' : ''}`} type="button" onClick={openEditor}>
          <span className="love-color-picker__custom-preview" style={optionStyle(customColor)} aria-hidden="true"><Palette size={15} /></span>
          <span><strong>Personalizada</strong><small>{customColor.toUpperCase()}</small></span>
          <span className="love-color-picker__custom-action">Editar</span>
        </button>
      ) : null}
    </div>
  );

  const editorPanel = (
    <div className="love-color-editor" style={editorStyle(editorColor, hsv)}>
      <div
        className="love-color-editor__saturation"
        role="group"
        aria-label="Saturação e brilho. Use os campos RGB abaixo para ajustar a cor pelo teclado."
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          updateSaturationValue(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) updateSaturationValue(event);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
      >
        <span aria-hidden="true" />
      </div>

      <div
        className="love-color-editor__hue"
        role="slider"
        tabIndex={0}
        aria-label="Matiz"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(hsv.hue)}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          updateHue(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) updateHue(event);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.preventDefault();
          if (event.key === 'ArrowLeft') applyHsv({ ...hsv, hue: hsv.hue - 1 });
          if (event.key === 'ArrowRight') applyHsv({ ...hsv, hue: hsv.hue + 1 });
        }}
      ><span aria-hidden="true" /></div>

      <div className="love-color-editor__values">
        <span className="love-color-editor__selected" aria-label={`Prévia ${editorColor}`} />
        {([
          ['R', 'red'],
          ['G', 'green'],
          ['B', 'blue']
        ] as const).map(([labelText, channel]) => (
          <label key={channel}><span>{labelText}</span><input type="number" min="0" max="255" value={rgb[channel]} onChange={(event) => applyRgb({ ...rgb, [channel]: Number(event.target.value) })} /></label>
        ))}
      </div>

      <label className="love-color-editor__hex">
        <span>HEX</span>
        <input
          type="text"
          inputMode="text"
          maxLength={7}
          value={hexInput}
          onChange={(event) => {
            const nextInput = event.target.value.toUpperCase();
            setHexInput(nextInput);
            const normalized = normalizeHex(nextInput);
            if (normalized) {
              setHsv(rgbToHsv(hexToRgb(normalized)));
              onCustomColorChange(normalized);
            }
          }}
          onBlur={() => setHexInput(editorColor)}
          aria-label="Valor hexadecimal"
        />
      </label>
    </div>
  );

  return (
    <>
      <div className={`love-color-picker${isOpen ? ' is-open' : ''}${compact ? ' is-compact' : ''}`}>
        <button
          ref={triggerRef}
          className="love-color-picker__trigger"
          type="button"
          aria-expanded={isOpen}
          aria-haspopup={panelPresentation === 'bottom-sheet' ? 'dialog' : undefined}
          aria-label={`${label}: ${selectedLabel}`}
          disabled={disabled}
          onClick={() => setIsOpen((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setIsOpen(false);
          }}
        >
          <span className="love-color-picker__preview" style={optionStyle(previewColor)} aria-hidden="true"><Check size={14} /></span>
          <span><strong>{label}</strong><small>{selectedLabel}{customSelected ? ` · ${customColor.toUpperCase()}` : ''}</small></span>
          <ChevronDown size={17} aria-hidden="true" />
        </button>

        {panelPresentation === 'inline' ? (
          <div className="love-color-picker__panel-shell" aria-hidden={!isOpen} inert={!isOpen}>
            {pickerPanel}
          </div>
        ) : null}
      </div>

      <BottomSheet
        isOpen={panelPresentation === 'bottom-sheet' && (isOpen || isEditorOpen)}
        onClose={closeOverlay}
        ariaLabel={isEditorOpen ? 'Escolher cor' : label}
        className="memory-options-sheet love-color-sheet"
      >
        <span className="memory-options-sheet__handle" aria-hidden="true" />
        <header>
          <span className="eyebrow">PERSONALIZAÇÃO</span>
          <h2>{isEditorOpen ? 'Escolher cor' : label}</h2>
          <p>{isEditorOpen
            ? `Personalize ${label.toLocaleLowerCase('pt-BR')} com precisão.`
            : 'Selecione uma das opções disponíveis.'}</p>
        </header>
        <div className="love-color-sheet__body">
          {isEditorOpen ? editorPanel : pickerPanel}
        </div>
        <footer className="love-color-sheet__footer">
          <Button
            type="button"
            variant={isEditorOpen ? 'primary' : 'ghost'}
            onClick={() => {
              if (isEditorOpen) setIsEditorOpen(false);
              else setIsOpen(false);
            }}
          >
            {isEditorOpen ? 'Concluir' : 'Fechar'}
          </Button>
        </footer>
      </BottomSheet>

      <Modal
        isOpen={panelPresentation === 'inline' && isEditorOpen}
        onClose={closeOverlay}
        title="Escolher cor"
        description={`Personalize ${label.toLocaleLowerCase('pt-BR')} com precisão.`}
        size="sm"
        backdropVariant="light-blur"
        backdropClassName="love-color-editor-backdrop"
        className="love-color-editor-modal"
        footer={<Button type="button" onClick={() => setIsEditorOpen(false)}>Concluir</Button>}
      >
        {editorPanel}
      </Modal>
    </>
  );
}
