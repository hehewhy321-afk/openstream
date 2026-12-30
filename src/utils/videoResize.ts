import type { CSSProperties } from 'react';
import type { ResizeMode } from '../types/cloudstream';

export interface ResizeModeOption {
  id: ResizeMode;
  label: string;
  shortLabel: string;
  description: string;
  group: 'fit' | 'zoom' | 'aspect';
}

export const RESIZE_MODE_OPTIONS: ResizeModeOption[] = [
  {
    id: 'contain',
    label: 'Fit (Original)',
    shortLabel: 'Fit',
    description: 'Full picture with no cropping',
    group: 'fit',
  },
  {
    id: 'cover',
    label: 'Fill Screen (Crop)',
    shortLabel: 'Crop',
    description: 'Fills entire screen, crops edges',
    group: 'fit',
  },
  {
    id: 'fit_width',
    label: 'Fit Width',
    shortLabel: 'Width',
    description: 'Match screen width',
    group: 'fit',
  },
  {
    id: 'fit_height',
    label: 'Fit Height',
    shortLabel: 'Height',
    description: 'Match screen height',
    group: 'fit',
  },
  {
    id: 'fill',
    label: 'Stretch to Fill',
    shortLabel: 'Stretch',
    description: 'Stretches video to edges',
    group: 'fit',
  },
  {
    id: 'zoom_115',
    label: '115% Zoom',
    shortLabel: '115%',
    description: 'Slight zoom for ultrawide screens',
    group: 'zoom',
  },
  {
    id: 'zoom_125',
    label: '125% Zoom',
    shortLabel: '125%',
    description: 'Balanced zoom, minimal edge crop',
    group: 'zoom',
  },
  {
    id: 'zoom_135',
    label: '135% Zoom',
    shortLabel: '135%',
    description: 'Wider zoom for 19.5:9 / 20:9 phones',
    group: 'zoom',
  },
  {
    id: 'zoom_150',
    label: '150% Zoom',
    shortLabel: '150%',
    description: 'Deep zoom for letterboxed 21:9 films',
    group: 'zoom',
  },
  {
    id: '18:9',
    label: '18:9 Full',
    shortLabel: '18:9',
    description: 'Tall smartphone aspect frame',
    group: 'aspect',
  },
  {
    id: '21:9',
    label: '21:9 Cinema',
    shortLabel: '21:9',
    description: 'Ultrawide theatrical frame',
    group: 'aspect',
  },
  {
    id: '16:9',
    label: '16:9 Widescreen',
    shortLabel: '16:9',
    description: 'Standard HD/4K TV aspect',
    group: 'aspect',
  },
  {
    id: '4:3',
    label: '4:3 Classic',
    shortLabel: '4:3',
    description: 'Classic academy ratio',
    group: 'aspect',
  },
];

export const RESIZE_MODES: ResizeMode[] = RESIZE_MODE_OPTIONS.map((o) => o.id);

export function getResizeModeOption(mode: ResizeMode): ResizeModeOption {
  return (
    RESIZE_MODE_OPTIONS.find((o) => o.id === mode) ?? RESIZE_MODE_OPTIONS[0]
  );
}

export function getResizeModeLabel(mode: ResizeMode): string {
  return getResizeModeOption(mode).label;
}

export function getHtmlVideoResizePresentation(mode: ResizeMode): {
  className: string;
  style?: CSSProperties;
} {
  switch (mode) {
    case 'cover':
      return { className: 'object-cover' };
    case 'fill':
      return { className: 'object-fill' };
    case 'fit_width':
      return { className: 'object-cover' };
    case 'fit_height':
      return { className: 'object-contain' };
    case 'zoom_115':
      return {
        className: 'object-contain',
        style: { transform: 'scale(1.15)' },
      };
    case 'zoom_125':
      return {
        className: 'object-contain',
        style: { transform: 'scale(1.25)' },
      };
    case 'zoom_135':
      return {
        className: 'object-contain',
        style: { transform: 'scale(1.35)' },
      };
    case 'zoom_150':
      return {
        className: 'object-contain',
        style: { transform: 'scale(1.5)' },
      };
    case '16:9':
      return {
        className: 'object-fill',
        style: { aspectRatio: '16 / 9', maxHeight: '100%', maxWidth: '100%' },
      };
    case '18:9':
      return {
        className: 'object-fill',
        style: { aspectRatio: '18 / 9', maxHeight: '100%', maxWidth: '100%' },
      };
    case '21:9':
      return {
        className: 'object-fill',
        style: { aspectRatio: '21 / 9', maxHeight: '100%', maxWidth: '100%' },
      };
    case '4:3':
      return {
        className: 'object-fill',
        style: { aspectRatio: '4 / 3', maxHeight: '100%', maxWidth: '100%' },
      };
    case 'contain':
    default:
      return { className: 'object-contain' };
  }
}
