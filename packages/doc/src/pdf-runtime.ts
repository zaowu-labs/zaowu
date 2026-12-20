// Both text and vector extraction need temporary DOM shims on some
// Node versions. Serialize their lifetimes so callers cannot snapshot a
// neighboring job's temporary globals as originals. See packages/doc/README.md.
type PdfRuntimeGlobal = {
  DOMMatrix?: new (init?: unknown) => unknown;
  ImageData?: new (
    dataOrWidth: Uint8ClampedArray | number,
    width?: number,
    height?: number
  ) => unknown;
  Path2D?: new (path?: unknown) => unknown;
};

const PDF_SHIM_KEYS = ['DOMMatrix', 'ImageData', 'Path2D'] as const;

const ensurePdfTextRuntime = (): void => {
  const runtime = globalThis as unknown as PdfRuntimeGlobal;

  // Minimal DOMMatrix shim sufficient for pdf-parse text extraction.
  runtime.DOMMatrix ??= class ZaoWuPdfDomMatrix {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;

    constructor(init?: unknown) {
      if (Array.isArray(init) && init.length >= 6) {
        [this.a, this.b, this.c, this.d, this.e, this.f] = init.map(Number).slice(0, 6);
      }
    }

    multiplySelf(): this {
      return this;
    }
    preMultiplySelf(): this {
      return this;
    }
    translateSelf(): this {
      return this;
    }
    scaleSelf(): this {
      return this;
    }
    rotateSelf(): this {
      return this;
    }
    invertSelf(): this {
      return this;
    }

    transformPoint(point: { x?: number; y?: number; z?: number; w?: number } = {}) {
      return {
        x: point.x ?? 0,
        y: point.y ?? 0,
        z: point.z ?? 0,
        w: point.w ?? 1,
      };
    }
  };

  // Minimal ImageData shim.
  runtime.ImageData ??= class ZaoWuPdfImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;

    constructor(dataOrWidth: Uint8ClampedArray | number, width = 0, height = 0) {
      this.width = typeof dataOrWidth === 'number' ? dataOrWidth : width;
      this.height = height;
      this.data =
        dataOrWidth instanceof Uint8ClampedArray
          ? dataOrWidth
          : new Uint8ClampedArray(dataOrWidth * width * 4);
    }
  };

  // Path2D is referenced but never actually used in our text-only path.
  runtime.Path2D ??= class ZaoWuPdfPath2D {};
};

async function loadPdfModule<M>(load: () => Promise<M>): Promise<M> {
  const warn = console.warn;
  console.warn = (...values: unknown[]) => {
    if (!values.map(String).join(' ').includes('Cannot load "@napi-rs/canvas" package'))
      warn(...values);
  };
  try {
    return await load();
  } finally {
    console.warn = warn;
  }
}

let extractionQueue = Promise.resolve();
export async function withPdfRuntime<M, T>(
  load: () => Promise<M>,
  read: (module: M) => Promise<T>
): Promise<T> {
  const previous = extractionQueue;
  let release!: () => void;
  extractionQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    const runtime = globalThis as unknown as PdfRuntimeGlobal;
    const saved = PDF_SHIM_KEYS.map((key) => ({ key, had: key in runtime, old: runtime[key] }));
    try {
      ensurePdfTextRuntime();
      return await read(await loadPdfModule(load));
    } finally {
      for (const { key, had, old } of saved) {
        if (!had) delete runtime[key];
        else (runtime[key] as unknown) = old;
      }
    }
  } finally {
    release();
  }
}
