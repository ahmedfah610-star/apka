import type { Metadata } from "next";
import Script from "next/script";
import { Manrope } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/AuthContext";
import { KoszykProvider } from "@/components/KoszykContext";
import { UlubioneProvider } from "@/components/UlubioneContext";
import { BannerCookies } from "@/components/BannerCookies";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { PasekPromocji } from "@/components/PasekPromocji";
import { ZGODY_DOMYSLNE } from "@/lib/zgody";
import { BAZA_URL, NAZWA_SKLEPU, OPIS_SKLEPU, jsonLd } from "@/lib/seo";
import { TrybAdminaProvider } from "@/components/TrybAdmina";
import { DoradcaProvider } from "@/components/asystent/Doradca";

// Self-hosting fontu przez next/font — bez blokującego zapytania do Google
// i bez przesunięć układu (CLS). latin-ext obejmuje polskie znaki.
const fontSans = Manrope({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  metadataBase: new URL(BAZA_URL),
  title: {
    default: "bobas-shopping — ubrania dziecięce 0-12 lat | dziewczynki, chłopcy, niemowlęta",
    template: "%s — bobas-shopping",
  },
  description: OPIS_SKLEPU,
  keywords: [
    "ubrania dziecięce",
    "ubranka dla dzieci",
    "odzież dziecięca",
    "ubrania dla niemowląt",
    "ubranka dla dziewczynek",
    "ubranka dla chłopców",
    "sklep z odzieżą dziecięcą",
    "legginsy dziecięce",
    "dres dziecięcy",
    "body niemowlęce",
  ],
  applicationName: NAZWA_SKLEPU,
  authors: [{ name: NAZWA_SKLEPU }],
  // Bez canonical i og:url w layoucie — dziedziczyły je strony bez własnych (FAQ, Kontakt, Regulamin…),
  // które przez to mówiły Google, że są kopią strony głównej. Każda strona ustawia własny canonical.
  openGraph: {
    type: "website",
    locale: "pl_PL",
    siteName: NAZWA_SKLEPU,
    title: "bobas-shopping — ubrania dziecięce 0-12 lat",
    description: OPIS_SKLEPU,
  },
  twitter: {
    card: "summary_large_image",
    title: "bobas-shopping — ubrania dziecięce 0-12 lat",
    description: OPIS_SKLEPU,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  verification: {
    // Weryfikacja Google Search Console (metoda „znacznik HTML" / usługa typu „Prefiks URL").
    // Kolejne tokeny (np. Google Merchant Center) — dopisz tutaj albo w zmiennej
    // NEXT_PUBLIC_GOOGLE_VERIFICATION (kilka rozdzielonych przecinkami).
    google: [
      "O6bHjQAk8ppz3H1qghd6jf-h039XwR-aRImryDw8lk4",
      ...(process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    ],
  },
  category: "shopping",
};

const daneStrukturalne = [
  {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    name: NAZWA_SKLEPU,
    legalName: "AMIN.KIDS Sp. z o.o.",
    vatID: "PL7123438950",
    taxID: "7123438950",
    identifier: [
      { "@type": "PropertyValue", propertyID: "KRS", value: "0000984936" },
      { "@type": "PropertyValue", propertyID: "REGON", value: "522694079" },
    ],
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "PL",
      returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 14,
      returnMethod: "https://schema.org/ReturnByMail",
      returnFees: "https://schema.org/ReturnShippingFees",
      merchantReturnLink: `${BAZA_URL}/dostawa-i-zwroty`,
    },
    url: BAZA_URL,
    description: OPIS_SKLEPU,
    logo: `${BAZA_URL}/opengraph-image`,
    image: `${BAZA_URL}/opengraph-image`,
    email: "amin.kids1@hotmail.com",
    currenciesAccepted: "PLN",
    paymentAccepted: "BLIK, Przelewy24, karta płatnicza",
    areaServed: { "@type": "Country", name: "Polska" },
    address: {
      "@type": "PostalAddress",
      streetAddress: "ul. Tomasza Zana 43/2.1",
      postalCode: "20-601",
      addressLocality: "Lublin",
      addressCountry: "PL",
    },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      telephone: "+48793878222",
      email: "amin.kids1@hotmail.com",
      availableLanguage: ["Polish"],
    },
    telephone: "+48793878222",
    sameAs: [
      "https://www.facebook.com/BobasShopping/",
      "https://allegro.pl/uzytkownik/bobas-shopping",
    ],
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: NAZWA_SKLEPU,
    url: BAZA_URL,
    inLanguage: "pl-PL",
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${BAZA_URL}/produkty?szukaj={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl" className={fontSans.variable}>
      <head>
        {/* Consent Mode v2: domyślnie brak zgody — przed jakimkolwiek tagiem Google. */}
        <script dangerouslySetInnerHTML={{ __html: ZGODY_DOMYSLNE }} />
      </head>
      <body className="min-h-screen bg-strona font-sans text-ink antialiased">
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(daneStrukturalne)} />
        <PasekPromocji />
        <AuthProvider>
          <UlubioneProvider>
            <KoszykProvider>
              <TrybAdminaProvider>
                <DoradcaProvider>{children}</DoradcaProvider>
              </TrybAdminaProvider>
            </KoszykProvider>
          </UlubioneProvider>
        </AuthProvider>
        <BannerCookies />
        <GoogleAnalytics />
        {/* Vercel Web Analytics — bez cookies i danych osobowych, liczy wszystkie odwiedziny
            (także osoby bez zgody na cookies Google). Działa po włączeniu Analytics w panelu Vercel. */}
        <Script id="va-init" strategy="afterInteractive">{`window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };`}</Script>
        <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
