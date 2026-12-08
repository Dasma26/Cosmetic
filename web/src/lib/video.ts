/** Analyse d'un lien vidéo saisi dans l'administration : YouTube, Vimeo ou fichier vidéo direct (MP4/WebM). */
export type VideoSource =
  | { kind: 'youtube'; id: string; embedUrl: string; thumb: string }
  | { kind: 'vimeo'; id: string; embedUrl: string; thumb: null }
  | { kind: 'file'; src: string; thumb: null };

const YT = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i;
const VIMEO = /^(?:https?:\/\/)?(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)/i;
const FILE = /\.(mp4|webm|mov|m4v)(?:\?.*)?$/i;

export function parseVideo(raw: unknown): VideoSource | null {
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  if (!url) return null;
  const yt = YT.exec(url);
  if (yt) return { kind: 'youtube', id: yt[1], embedUrl: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0&playsinline=1&modestbranding=1`, thumb: `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` };
  const vm = VIMEO.exec(url);
  if (vm) return { kind: 'vimeo', id: vm[1], embedUrl: `https://player.vimeo.com/video/${vm[1]}?autoplay=1&dnt=1`, thumb: null };
  // Fichier direct : uniquement en https, chemin relatif de l'API, ou http://localhost (stockage local en développement)
  if (FILE.test(url) && (/^https:\/\//i.test(url) || url.startsWith('/') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url))) return { kind: 'file', src: url, thumb: null };
  return null;
}
