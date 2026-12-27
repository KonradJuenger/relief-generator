import { decode, hasPngSignature, convertIndexedToRgb } from 'fast-png';
import { sample } from './relief.js';
import { segmentMask } from './mask.js';

function bitmapCanvas(bitmap, width, height, kind) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // Blending adjacent mask colors can create a third, spurious object.
  ctx.imageSmoothingEnabled = kind !== 'object';
  ctx.drawImage(bitmap, 0, 0, width, height);
  return { canvas, ctx };
}

export async function decodeMap(blob, name, kind) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const png = hasPngSignature(bytes);
  if (png) {
    const header = new DataView(bytes.buffer);
    if (header.getUint32(16) * header.getUint32(20) > 40000000)
      throw new Error('Use an image under 40 megapixels.');
  }
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  try {
    const sourceWidth = bitmap.width,
      sourceHeight = bitmap.height;
    const scale = Math.min(1, 2048 / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale)),
      height = Math.max(1, Math.round(sourceHeight * scale));
    const { canvas, ctx } = bitmapCanvas(bitmap, width, height, kind);
    let pixels, channels, max, iw, ih;
    if (png) {
      const decoded = decode(bytes);
      if (decoded.palette) {
        pixels = convertIndexedToRgb(decoded);
        channels = pixels.length / (decoded.width * decoded.height);
        max = 255;
      } else if (decoded.depth >= 8) {
        pixels = decoded.data;
        channels = decoded.channels;
        max = 2 ** decoded.depth - 1;
      }
      iw = decoded.width;
      ih = decoded.height;
    }
    if (!pixels) {
      pixels = ctx.getImageData(0, 0, width, height).data;
      channels = 4;
      max = 255;
      iw = width;
      ih = height;
    }
    if (kind === 'normal' && channels < 3) throw new Error('Choose an RGB tangent-space normal map.');
    const outputChannels = kind === 'depth' ? 1 : 3;
    const data = new Float32Array(width * height * outputChannels);
    for (let y = 0, i = 0; y < height; y++)
      for (let x = 0; x < width; x++, i++) {
        const read = (c) =>
          sample(
            pixels,
            iw,
            ih,
            (x * (iw - 1)) / Math.max(1, width - 1),
            (y * (ih - 1)) / Math.max(1, height - 1),
            channels,
            c,
          ) / max;
        if (kind === 'object') {
          const sx = Math.round((x * (iw - 1)) / Math.max(1, width - 1));
          const sy = Math.round((y * (ih - 1)) / Math.max(1, height - 1));
          const offset = (sy * iw + sx) * channels;
          const transparent =
            (channels === 2 || channels === 4) && pixels[offset + channels - 1] < max / 2;
          if (!transparent)
            for (let c = 0; c < 3; c++) data[3 * i + c] = pixels[offset + (channels < 3 ? 0 : c)] / max;
        } else if (kind === 'normal') {
          for (let c = 0; c < 3; c++) data[3 * i + c] = read(c);
        } else
          data[i] = channels < 3 ? read(0) : 0.2126 * read(0) + 0.7152 * read(1) + 0.0722 * read(2);
      }
    return {
      name,
      width,
      height,
      sourceWidth,
      sourceHeight,
      channels: kind === 'object' ? 1 : outputChannels,
      data: kind === 'object' ? segmentMask(data, width, height, !png) : data,
      preview: canvas.toDataURL('image/png'),
    };
  } finally {
    bitmap.close();
  }
}
