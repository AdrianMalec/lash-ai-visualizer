// Zachowanie pełnego kadru i proporcji zdjęcia przy wizualizacji AI.
// Model obrazowy Gemini zwraca obraz w jednej z kilku obsługiwanych proporcji. Zdjęcie o innych
// proporcjach (np. 9:19,5 z telefonu) jest więc dopełniane tłem do najbliższej obsługiwanej
// proporcji, a z wyniku wycinany jest dokładnie obszar oryginału – nic nie jest obcinane.

export const AI_ASPECT_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;
export type AiAspectRatio = (typeof AI_ASPECT_RATIOS)[number];

/** Obszar oryginalnego zdjęcia w dopełnionym obrazie, jako ułamki szerokości/wysokości. */
export type FrameRect = { x: number; y: number; w: number; h: number };

export type PaddedFrame = {
  aspectRatio: AiAspectRatio;
  width: number;
  height: number;
  /** Położenie oryginału w pikselach dopełnionego obrazu. */
  offsetX: number;
  offsetY: number;
  /** To samo jako ułamki – niezależne od rozdzielczości, w jakiej model odda wynik. */
  rect: FrameRect;
};

const ratioValue = (r: AiAspectRatio) => {
  const [a, b] = r.split(":").map(Number);
  return a / b;
};

/** Obsługiwana proporcja najbliższa proporcji zdjęcia (porównanie w skali logarytmicznej). */
export function nearestAspectRatio(width: number, height: number): AiAspectRatio {
  const target = Math.log(width / height);
  let best: AiAspectRatio = "1:1";
  let bestDiff = Infinity;
  for (const r of AI_ASPECT_RATIOS) {
    const diff = Math.abs(Math.log(ratioValue(r)) - target);
    if (diff < bestDiff) {
      best = r;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Najmniejsze płótno o obsługiwanej proporcji, które mieści całe zdjęcie bez skalowania.
 * Zdjęcie leży na środku; dopełnienie jest tylko po dwóch przeciwległych stronach.
 */
export function padToAspectRatio(width: number, height: number): PaddedFrame {
  const aspectRatio = nearestAspectRatio(width, height);
  const r = ratioValue(aspectRatio);
  let padW = width;
  let padH = height;
  if (width / height > r) padH = Math.round(width / r);
  else padW = Math.round(height * r);
  padW = Math.max(padW, width);
  padH = Math.max(padH, height);
  const offsetX = Math.floor((padW - width) / 2);
  const offsetY = Math.floor((padH - height) / 2);
  return {
    aspectRatio,
    width: padW,
    height: padH,
    offsetX,
    offsetY,
    rect: { x: offsetX / padW, y: offsetY / padH, w: width / padW, h: height / padH },
  };
}

/** Prostokąt (w pikselach wyniku) odpowiadający oryginalnemu zdjęciu. */
export function cropRectFor(rect: FrameRect, resultWidth: number, resultHeight: number) {
  const sx = Math.round(rect.x * resultWidth);
  const sy = Math.round(rect.y * resultHeight);
  const sw = Math.min(resultWidth - sx, Math.round(rect.w * resultWidth));
  const sh = Math.min(resultHeight - sy, Math.round(rect.h * resultHeight));
  return { sx, sy, sw, sh };
}

/** Czy wynik ma (w granicach tolerancji) proporcje dopełnionego płótna, czyli czy można z niego wyciąć oryginał. */
export function matchesAspect(width: number, height: number, expectedWidth: number, expectedHeight: number, tolerance = 0.03) {
  return Math.abs(Math.log((width / height) / (expectedWidth / expectedHeight))) <= tolerance;
}

/** Wymiary po zmniejszeniu do maxSide (bez powiększania). */
export function fitWithin(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/* ---------------- Operacje w przeglądarce (canvas) ---------------- */

export const MAX_SIDE = 2048;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Nie udało się odczytać zdjęcia"));
    img.src = src;
  });
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Przeglądarka nie obsługuje canvas");
  return { c, ctx };
};

/**
 * Wczytuje zdjęcie z uwzględnieniem orientacji EXIF i zmniejsza je do MAX_SIDE.
 * Proporcje i kadr pozostają bez zmian.
 */
export async function normalizePhoto(dataUrl: string): Promise<{ image: string; width: number; height: number }> {
  const img = await loadImage(dataUrl);
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, MAX_SIDE);
  const { c, ctx } = canvasOf(width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return { image: c.toDataURL("image/jpeg", 0.92), width, height };
}

/**
 * Dopełnia zdjęcie do najbliższej proporcji obsługiwanej przez model. Tło to rozmyta,
 * powiększona kopia zdjęcia, więc model nie widzi ostrych pasów i nie próbuje „domalować” kadru.
 */
export async function padForAi(dataUrl: string): Promise<{ image: string; frame: PaddedFrame }> {
  const img = await loadImage(dataUrl);
  const frame = padToAspectRatio(img.naturalWidth, img.naturalHeight);
  const { c, ctx } = canvasOf(frame.width, frame.height);
  if (frame.width !== img.naturalWidth || frame.height !== img.naturalHeight) {
    const cover = Math.max(frame.width / img.naturalWidth, frame.height / img.naturalHeight);
    const bw = img.naturalWidth * cover;
    const bh = img.naturalHeight * cover;
    ctx.filter = "blur(24px) brightness(0.85)";
    ctx.drawImage(img, (frame.width - bw) / 2, (frame.height - bh) / 2, bw, bh);
    ctx.filter = "none";
  }
  ctx.drawImage(img, frame.offsetX, frame.offsetY);
  return { image: c.toDataURL("image/jpeg", 0.92), frame };
}

/**
 * Wycina z wyniku AI obszar oryginalnego zdjęcia i skaluje go do wymiarów oryginału.
 * Jeśli model zwrócił obraz o innych proporcjach niż wysłane płótno, wynik zostaje bez zmian
 * (podgląd i tak pokazuje cały obraz, bez przycinania).
 */
export async function restoreFrame(resultDataUrl: string, frame: PaddedFrame, width: number, height: number): Promise<string> {
  const img = await loadImage(resultDataUrl);
  if (!matchesAspect(img.naturalWidth, img.naturalHeight, frame.width, frame.height)) return resultDataUrl;
  const { sx, sy, sw, sh } = cropRectFor(frame.rect, img.naturalWidth, img.naturalHeight);
  const { c, ctx } = canvasOf(width, height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
  return c.toDataURL("image/jpeg", 0.92);
}
