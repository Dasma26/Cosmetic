/** Liens cartographiques sans clé d'API : ouvrent l'application Plans / Google Maps sur téléphone */
export const mapsUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
export const directionsUrl = (address: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
/** Carte intégrable (iframe), chargée seulement quand elle devient visible */
export const mapsEmbedUrl = (address: string, locale = 'fr') => `https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=15&hl=${locale}&output=embed`;
