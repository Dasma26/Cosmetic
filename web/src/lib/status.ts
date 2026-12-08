import type { Tone } from '@/components/ui/feedback';
import type { AppointmentStatus, OrderStatus } from './types';

type T = (fr: string, en: string) => string;

export function orderStatusMeta(status: OrderStatus | string, t: T): { label: string; tone: Tone } {
  switch (status) {
    case 'PENDING_PAYMENT':
      return { label: t('Paiement en attente', 'Awaiting payment'), tone: 'warning' };
    case 'PAID':
      return { label: t('Payée', 'Paid'), tone: 'info' };
    case 'PREPARING':
      return { label: t('En préparation', 'Preparing'), tone: 'primary' };
    case 'SHIPPED':
      return { label: t('Expédiée', 'Shipped'), tone: 'primary' };
    case 'DELIVERED':
      return { label: t('Livrée', 'Delivered'), tone: 'success' };
    case 'CANCELLED':
      return { label: t('Annulée', 'Cancelled'), tone: 'danger' };
    case 'REFUNDED':
      return { label: t('Remboursée', 'Refunded'), tone: 'neutral' };
    case 'RETURNED':
      return { label: t('Retournée', 'Returned'), tone: 'neutral' };
    default:
      return { label: String(status), tone: 'neutral' };
  }
}

export function paymentStatusMeta(status: string, t: T): { label: string; tone: Tone } {
  switch (status) {
    case 'PAID':
      return { label: t('Payé', 'Paid'), tone: 'success' };
    case 'PENDING':
      return { label: t('En attente', 'Pending'), tone: 'warning' };
    case 'FAILED':
      return { label: t('Échec', 'Failed'), tone: 'danger' };
    case 'REFUNDED':
      return { label: t('Remboursé', 'Refunded'), tone: 'neutral' };
    case 'PARTIALLY_REFUNDED':
      return { label: t('Remb. partiel', 'Partly refunded'), tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function appointmentStatusMeta(status: AppointmentStatus | string, t: T): { label: string; tone: Tone } {
  switch (status) {
    case 'PENDING_PAYMENT':
      return { label: t('Acompte à régler', 'Deposit due'), tone: 'warning' };
    case 'PENDING':
      return { label: t('À valider', 'Awaiting approval'), tone: 'warning' };
    case 'CONFIRMED':
      return { label: t('Confirmé', 'Confirmed'), tone: 'success' };
    case 'COMPLETED':
      return { label: t('Terminé', 'Completed'), tone: 'neutral' };
    case 'CANCELLED':
      return { label: t('Annulé', 'Cancelled'), tone: 'danger' };
    case 'NO_SHOW':
      return { label: t('Absence', 'No-show'), tone: 'danger' };
    default:
      return { label: String(status), tone: 'neutral' };
  }
}

export const ORDER_STEPS_LABELS = (t: T): Record<string, string> => ({
  PENDING_PAYMENT: t('Commande passée', 'Order placed'),
  PAID: t('Paiement reçu', 'Payment received'),
  PREPARING: t('En préparation', 'Preparing'),
  SHIPPED: t('Expédiée', 'Shipped'),
  DELIVERED: t('Livrée', 'Delivered'),
});

export const PERMISSION_LABELS = (t: T): Record<string, string> => ({
  catalog: t('Catalogue & photos', 'Catalogue & photos'),
  orders: t('Commandes', 'Orders'),
  shipping: t('Expéditions', 'Shipping'),
  agenda: t('Agenda & prestations', 'Agenda & services'),
  customers: t('Clientes & messages', 'Customers & messages'),
  content: t('Contenu du site', 'Site content'),
  marketing: t('Marketing & promotions', 'Marketing & promotions'),
  settings: t('Réglages', 'Settings'),
  reports: t('Tableau de bord', 'Dashboard'),
});

/** Moyen d'encaissement au salon */
export const onSiteMethodLabel = (m: string | null | undefined, t: T): string =>
  m === 'CASH' ? t('Espèces', 'Cash') : m === 'CARD' ? t('Carte', 'Card') : m === 'TRANSFER' ? t('Virement', 'Transfer') : t('Autre', 'Other');
