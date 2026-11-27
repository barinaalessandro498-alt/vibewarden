import { HOMEPAGE } from '../core/util.ts';

export interface ProductConfig {
  /** Dashboard Lemon Squeezy → Settings → Stores. */
  storeId: number;
  /** Dashboard Lemon Squeezy → Products (uno o più prodotti che danno diritto a Pro). */
  productIds: number[];
  buyUrl: string;
}

/**
 * Identificativi pubblici del prodotto su Lemon Squeezy. NON sono segreti: servono a rifiutare
 * le chiavi di licenza emesse da altri negozi. Si compilano nella Fase 8; con storeId 0 l'attivazione
 * è disabilitata.
 */
export const LEMON_SQUEEZY: ProductConfig = {
  storeId: 0,
  productIds: [],
  buyUrl: `${HOMEPAGE}/#prezzi`,
};
