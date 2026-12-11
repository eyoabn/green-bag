import './fixture.css';
import { LanguageProvider } from '@/context/LanguageContext';
export default function Layout({children}) {
  return <html lang="en"><body><LanguageProvider><main className="mx-auto max-w-6xl p-4">{children}</main></LanguageProvider></body></html>;
}
