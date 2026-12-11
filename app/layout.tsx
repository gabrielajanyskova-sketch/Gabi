import type { Metadata } from "next";
export const metadata: Metadata = {title:"GABI – Get Ahead, Be Informed",description:"Rodinná asistentka pro každodenní život."};
export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="cs"><body>{children}</body></html>;
}
