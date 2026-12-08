/** Telegram Desktop–style photo album tile layout (width ~338px in TDesktop; we use Flexhubs gallery width). */

export const TELEGRAM_ALBUM_WIDTH = 268;
const GUTTER = 2;

export type AlbumTile = {
  key: string;
  uri: string;
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
  radiusTopLeft: number;
  radiusTopRight: number;
  radiusBottomLeft: number;
  radiusBottomRight: number;
  showOverflow?: number;
};

const OUTER_RADIUS = 12;
const INNER_RADIUS = 0;

function radiiForCell(
  row: number,
  col: number,
  rowCount: number,
  colCount: number,
): Pick<
  AlbumTile,
  'radiusTopLeft' | 'radiusTopRight' | 'radiusBottomLeft' | 'radiusBottomRight'
> {
  const r = OUTER_RADIUS;
  const z = INNER_RADIUS;
  return {
    radiusTopLeft: row === 0 && col === 0 ? r : z,
    radiusTopRight: row === 0 && col === colCount - 1 ? r : z,
    radiusBottomLeft: row === rowCount - 1 && col === 0 ? r : z,
    radiusBottomRight: row === rowCount - 1 && col === colCount - 1 ? r : z,
  };
}

function pushGrid(
  images: string[],
  cols: number,
  visibleCount: number,
  tileWidth: number,
  tileHeight: number,
  overflow?: number,
): AlbumTile[] {
  const rows = Math.ceil(visibleCount / cols);
  const tiles: AlbumTile[] = [];

  for (let index = 0; index < visibleCount; index += 1) {
    const row = Math.floor(index / cols);
    const col = index % cols;
    const isLast = index === visibleCount - 1 && overflow != null && overflow > 0;

    tiles.push({
      key: String(index),
      uri: images[index],
      index,
      left: col * (tileWidth + GUTTER),
      top: row * (tileHeight + GUTTER),
      width: tileWidth,
      height: tileHeight,
      showOverflow: isLast ? overflow : undefined,
      ...radiiForCell(row, col, rows, cols),
    });
  }

  return tiles;
}

export function buildTelegramAlbumLayout(images: string[]): { tiles: AlbumTile[]; width: number; height: number } {
  const count = images.length;
  const w = TELEGRAM_ALBUM_WIDTH;

  if (count <= 0) {
    return { tiles: [], width: w, height: 0 };
  }

  if (count === 1) {
    const height = Math.round(w * 0.72);
    return {
      width: w,
      height,
      tiles: [
        {
          key: '0',
          uri: images[0],
          index: 0,
          left: 0,
          top: 0,
          width: w,
          height,
          radiusTopLeft: OUTER_RADIUS,
          radiusTopRight: OUTER_RADIUS,
          radiusBottomLeft: OUTER_RADIUS,
          radiusBottomRight: OUTER_RADIUS,
        },
      ],
    };
  }

  if (count === 2) {
    const tile = (w - GUTTER) / 2;
    return {
      width: w,
      height: tile,
      tiles: pushGrid(images, 2, 2, tile, tile),
    };
  }

  if (count === 3) {
    const tile = (w - GUTTER) / 2;
    const rowH = tile;
    return {
      width: w,
      height: rowH * 2 + GUTTER,
      tiles: [
        {
          key: '0',
          uri: images[0],
          index: 0,
          left: 0,
          top: 0,
          width: tile,
          height: tile,
          ...radiiForCell(0, 0, 2, 2),
        },
        {
          key: '1',
          uri: images[1],
          index: 1,
          left: tile + GUTTER,
          top: 0,
          width: tile,
          height: tile,
          ...radiiForCell(0, 1, 2, 2),
        },
        {
          key: '2',
          uri: images[2],
          index: 2,
          left: 0,
          top: tile + GUTTER,
          width: w,
          height: tile,
          radiusTopLeft: INNER_RADIUS,
          radiusTopRight: INNER_RADIUS,
          radiusBottomLeft: OUTER_RADIUS,
          radiusBottomRight: OUTER_RADIUS,
        },
      ],
    };
  }

  if (count === 4) {
    const tile = (w - GUTTER) / 2;
    return {
      width: w,
      height: tile * 2 + GUTTER,
      tiles: pushGrid(images, 2, 4, tile, tile),
    };
  }

  if (count === 5) {
    const topH = Math.round((w - GUTTER) * 0.42);
    const bottomTile = (w - GUTTER * 2) / 3;
    const bottomH = bottomTile;
    return {
      width: w,
      height: topH + GUTTER + bottomH,
      tiles: [
        {
          key: '0',
          uri: images[0],
          index: 0,
          left: 0,
          top: 0,
          width: (w - GUTTER) / 2,
          height: topH,
          radiusTopLeft: OUTER_RADIUS,
          radiusTopRight: INNER_RADIUS,
          radiusBottomLeft: INNER_RADIUS,
          radiusBottomRight: INNER_RADIUS,
        },
        {
          key: '1',
          uri: images[1],
          index: 1,
          left: (w - GUTTER) / 2 + GUTTER,
          top: 0,
          width: (w - GUTTER) / 2,
          height: topH,
          radiusTopLeft: INNER_RADIUS,
          radiusTopRight: OUTER_RADIUS,
          radiusBottomLeft: INNER_RADIUS,
          radiusBottomRight: INNER_RADIUS,
        },
        ...images.slice(2, 5).map((uri, i) => ({
          key: String(i + 2),
          uri,
          index: i + 2,
          left: i * (bottomTile + GUTTER),
          top: topH + GUTTER,
          width: bottomTile,
          height: bottomH,
          radiusTopLeft: INNER_RADIUS,
          radiusTopRight: INNER_RADIUS,
          radiusBottomLeft: i === 0 ? OUTER_RADIUS : INNER_RADIUS,
          radiusBottomRight: i === 2 ? OUTER_RADIUS : INNER_RADIUS,
        })),
      ],
    };
  }

  if (count === 6) {
    const cols = 3;
    const tileW = (w - GUTTER * (cols - 1)) / cols;
    const rows = 2;
    return {
      width: w,
      height: tileW * rows + GUTTER,
      tiles: pushGrid(images, cols, 6, tileW, tileW),
    };
  }

  const cols = 3;
  const tileW = (w - GUTTER * (cols - 1)) / cols;
  const maxVisible = cols * 3;
  const visible = Math.min(count, maxVisible);
  const overflow = count > visible ? count - (visible - 1) : undefined;
  const displayCount = overflow != null ? visible - 1 : visible;
  const rows = Math.ceil(displayCount / cols);
  const height = tileW * rows + GUTTER * (rows - 1);

  return {
    width: w,
    height,
    tiles: pushGrid(images, cols, displayCount, tileW, tileW, overflow),
  };
}