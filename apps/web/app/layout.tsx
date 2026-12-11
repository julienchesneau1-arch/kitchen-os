import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
// Polices OFL-1.1 auto-hébergées (sous-ensemble latin, aucune requête tierce) : titres et interface Maison vivante.
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/source-sans-3/latin-400.css';
import '@fontsource/source-sans-3/latin-600.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'KitchenOS — bac à sable',
  description: 'Prototype local : découverte, relevé de pièce, sources et dossier de préparation partageable. Serveur local uniquement.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-screen">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-ko-surface focus:p-2">
          Aller au contenu
        </a>
        <div role="note" className="border-b border-ko-sand bg-ko-warning-soft px-4 py-1 text-center text-xs text-ko-warning">
          <span className="sm:hidden">Bac à sable : données fictives, aucun envoi réel, aucun prix.</span>
          <span className="hidden sm:inline">Bac à sable — serveur local uniquement, aucun e-mail réellement envoyé, aucun compte, aucun prix, aucun modèle de langage. Données de démonstration fictives.</span>
        </div>
        {children}
      </body>
    </html>
  );
}
