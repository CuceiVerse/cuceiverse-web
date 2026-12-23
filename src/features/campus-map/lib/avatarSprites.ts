import { resolveAvatarImage } from '../../../lib/avatarImage';

type ViewMode = 'isometric' | '2d';

type AvatarPose = {
  direction: number;
  mirror: boolean;
  action: 'std' | 'wlk';
  frame: number;
};

/** La caminata tiene 4 cuadros: de pie, paso, de pie, paso contrario. */
export const WALK_FRAMES = [0, 1, 2, 3] as const;
export const WALK_FRAME_MS = 140;

/** De pie el avatar mira hacia la camara. */
const IDLE_DIRECTION: Record<ViewMode, number> = { isometric: 3, '2d': 3 };

/**
 * Convierte el rumbo en pantalla (0 = arriba y sigue el reloj de 45 en 45) a la
 * direccion de los sprites, que va un paso atras: 1 = derecha, 2 = abajo-derecha,
 * 3 = de frente, 7 = de espaldas.
 */
export function getAvatarPose(
  viewMode: ViewMode,
  screenHeading: number | undefined,
  isMoving: boolean,
  frame: number,
): AvatarPose {
  if (!isMoving || screenHeading === undefined) {
    return {
      direction: IDLE_DIRECTION[viewMode],
      mirror: false,
      action: 'std',
      frame: 0,
    };
  }

  const direction = (screenHeading + 7) % 8;
  // Los generadores sin actualizar confunden la 0 con la 2; es la 6 en espejo.
  return direction === 0
    ? { direction: 6, mirror: true, action: 'wlk', frame }
    : { direction, mirror: false, action: 'wlk', frame };
}

export function getAvatarSpriteUrl(
  figure: string,
  pose: Pick<AvatarPose, 'direction' | 'action' | 'frame'>,
): string | null {
  return resolveAvatarImage(figure, {
    size: 'n',
    direction: pose.direction,
    headDirection: pose.direction,
    action: pose.action,
    gesture: 'std',
    // PNG por cuadro: el GIF deja agujeros transparentes en colores oscuros.
    format: 'png',
    frame: pose.frame,
  });
}

function listSpriteUrls(figure: string, viewMode: ViewMode): string[] {
  const headings = viewMode === 'isometric' ? [3, 5, 7, 1] : [2, 4, 6, 0];
  const poses = [
    getAvatarPose(viewMode, undefined, false, 0),
    ...headings.flatMap((heading) =>
      WALK_FRAMES.map((frame) => getAvatarPose(viewMode, heading, true, frame)),
    ),
  ];
  const urls = poses.map((pose) => getAvatarSpriteUrl(figure, pose));
  return [...new Set(urls.filter((url): url is string => url !== null))];
}

const MAX_ATTEMPTS = 4;

/**
 * Precarga los sprites y avisa cuando cada uno esta listo. Se conservan las
 * imagenes para que el cambio de cuadro sea inmediato y, si el generador esta
 * despertando, se reintenta en vez de dejar el angulo roto.
 */
export function preloadAvatarSprites(
  figure: string,
  viewMode: ViewMode,
  onReady: () => void,
): { isReady: (url: string) => boolean; dispose: () => void } {
  const ready = new Map<string, HTMLImageElement>();
  const timers = new Set<number>();
  let disposed = false;

  const load = (url: string, attempt: number) => {
    const image = new Image();
    image.onload = () => {
      if (disposed) return;
      ready.set(url, image);
      onReady();
    };
    image.onerror = () => {
      if (disposed || attempt >= MAX_ATTEMPTS) return;
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        load(url, attempt + 1);
      }, 1000 * 2 ** attempt);
      timers.add(timer);
    };
    image.src = url;
  };

  listSpriteUrls(figure, viewMode).forEach((url) => load(url, 0));

  return {
    isReady: (url) => ready.has(url),
    dispose: () => {
      disposed = true;
      timers.forEach((timer) => window.clearTimeout(timer));
    },
  };
}
