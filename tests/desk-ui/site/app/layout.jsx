import '../../../../src/app/globals.css';
export default function Layout({children}) {
  return <html lang="en"><body><main className="mx-auto max-w-6xl p-4">{children}</main></body></html>;
}
