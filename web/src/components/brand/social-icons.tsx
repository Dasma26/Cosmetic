import { useId } from 'react';
import { Facebook, Instagram, Linkedin, MessageCircle, Youtube } from 'lucide-react';
import type { SocialKey } from '@/lib/socials';

/** Couleurs officielles des marques */
export const BRAND_COLORS: Record<SocialKey, string> = {
  instagram: '#E1306C',
  facebook: '#1877F2',
  linkedin: '#0A66C2',
  youtube: '#FF0000',
  tiktok: '#010101',
  whatsapp: '#25D366',
};

const TIKTOK_PATH = 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z';

/** Logo TikTok : noir avec le décalage cyan et rose du logo officiel (le noir devient blanc sur fond sombre) */
function TikTok({ className, mono }: { className?: string; mono?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {!mono && <path d={TIKTOK_PATH} fill="#25F4EE" transform="translate(-0.7 -0.5)" />}
      {!mono && <path d={TIKTOK_PATH} fill="#FE2C55" transform="translate(0.7 0.5)" />}
      <path d={TIKTOK_PATH} className={mono ? 'fill-current' : 'fill-[#010101] dark:fill-white'} />
    </svg>
  );
}

/** Instagram : dégradé jaune → rose → violet comme le logo officiel */
function InstagramColor({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <>
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FEDA77" />
            <stop offset="35%" stopColor="#F58529" />
            <stop offset="60%" stopColor="#DD2A7B" />
            <stop offset="100%" stopColor="#8134AF" />
          </linearGradient>
        </defs>
      </svg>
      <Instagram className={className} stroke={`url(#${id})`} aria-hidden />
    </>
  );
}

/** `mono` : l'icône prend la couleur du texte (utile sur une pastille déjà colorée) */
export function SocialIcon({ name, className, mono }: { name: SocialKey; className?: string; mono?: boolean }) {
  const color = mono ? undefined : { color: BRAND_COLORS[name] };
  switch (name) {
    case 'instagram': return mono ? <Instagram className={className} aria-hidden /> : <InstagramColor className={className} />;
    case 'facebook': return <Facebook className={className} style={color} aria-hidden />;
    case 'linkedin': return <Linkedin className={className} style={color} aria-hidden />;
    case 'youtube': return <Youtube className={className} style={color} aria-hidden />;
    case 'tiktok': return <TikTok className={className} mono={mono} />;
    case 'whatsapp': return <MessageCircle className={className} style={color} aria-hidden />;
  }
}
