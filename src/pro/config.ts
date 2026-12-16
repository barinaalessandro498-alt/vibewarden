import { tr } from '../core/i18n.ts';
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
  buyUrl: `${HOMEPAGE}/#pricing`,
};

/** Finché il negozio non è configurato Pro non si può comprare: i messaggi rimandano alla lista d'attesa. */
export function proCallToAction(product: ProductConfig = LEMON_SQUEEZY): string {
  return product.storeId > 0 && product.productIds.length > 0
    ? tr(`Buy a licence: ${product.buyUrl}`, `Acquista una licenza: ${product.buyUrl}`)
    : tr(`VibeWarden Pro is coming soon: leave your email at ${product.buyUrl}`, `VibeWarden Pro è in arrivo: lascia la tua email su ${product.buyUrl}`);
}
