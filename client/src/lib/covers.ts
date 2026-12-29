const COVERS = new Set([
  'biet-thu-dem-mua',
  'chuyen-tau-nua-dem',
  'phong-thi-nghiem-khoa-kin',
  'hau-truong-nha-hat-lon',
]);

/** In-game render of the case; unknown cases fall back to the villa study */
export function caseCover(slug?: string) {
  return `/covers/${slug && COVERS.has(slug) ? slug : 'hero'}.webp`;
}
