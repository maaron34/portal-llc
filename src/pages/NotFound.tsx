import { useEffect } from "react";
import { Link } from "react-router-dom";

/**
 * Shown for an address that matches no page. The host answers every path with
 * the app and a 200 status, so without this a mistyped or retired address
 * rendered an empty page that search engines could index. The noindex tag
 * tells them to drop it, and the links give a visitor somewhere to go.
 */
export default function NotFound() {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    const title = document.title;
    document.title = "Page not found | Portal";
    return () => {
      meta.remove();
      document.title = title;
    };
  }, []);

  return (
    <section className="min-h-[60vh] flex items-center pt-28 pb-16">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-portal-dark mb-4">Page not found</h1>
        <p className="text-portal-gray text-lg mb-8">That address does not match a page on our site.</p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to="/contact"
            className="inline-flex items-center justify-center px-6 py-3 bg-portal-accent text-white font-bold rounded-lg no-underline hover:bg-portal-accent-dark transition-colors"
          >
            Get a free estimate
          </Link>
          <Link
            to="/services"
            className="inline-flex items-center justify-center px-6 py-3 border border-portal-warm text-portal-dark font-bold rounded-lg no-underline hover:border-portal-dark transition-colors"
          >
            See our services
          </Link>
        </div>
      </div>
    </section>
  );
}
