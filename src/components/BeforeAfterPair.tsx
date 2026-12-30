import type { PhotoPair } from "../data/services";
import { photoText, sizedPhoto } from "../data/photos";

/** A before and after pair, side by side, each with a caption saying what it shows. */
export default function BeforeAfterPair({ pair, className = "" }: { pair: PhotoPair; className?: string }) {
  const sides = [
    { src: pair.before, tag: "Before", color: "text-portal-mid" },
    { src: pair.after, tag: "After", color: "text-portal-accent" },
  ];
  return (
    <div className={`grid grid-cols-2 gap-3 ${className}`}>
      {sides.map(({ src, tag, color }) => {
        const text = photoText(src, tag);
        return (
          <figure key={src} className="m-0">
            <div className="aspect-[4/3] rounded-xl overflow-hidden mb-2">
              <img
                src={sizedPhoto(src, 1280)}
                srcSet={`${sizedPhoto(src, 640)} 640w, ${sizedPhoto(src, 1280)} 1280w`}
                sizes="(min-width: 768px) 420px, 50vw"
                alt={`${tag}: ${text}`}
                className="w-full h-full object-cover"
                loading="lazy"
              />
            </div>
            <figcaption className="text-center">
              <span className={`block text-sm font-semibold uppercase tracking-wide ${color}`}>{tag}</span>
              <span className="block text-sm text-portal-mid text-balance">{text}</span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
