/** Données structurées (JSON-LD) écrites dans le HTML serveur : Google les lit sans exécuter de JavaScript. */
export function JsonLd({ data }: { data: object | object[] | null | undefined }) {
  if (!data || (Array.isArray(data) && !data.length)) return null;
  // « < » échappé : impossible de fermer la balise <script> depuis un texte saisi dans l'administration
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
